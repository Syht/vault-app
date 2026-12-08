const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { randomBytes, randomUUID } = require('node:crypto');
const { existsSync } = require('node:fs');
const { readFile, mkdir, mkdtemp, writeFile } = require('node:fs/promises');
const { join, resolve } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const root = resolve(__dirname, '../..');
const output = resolve(process.env.VAULT_E2E_OUTPUT ?? join(root, 'target', 'vault-local-e2e'));
const launcher = resolve(process.env.VAULT_LAUNCHER_JAR ?? join(root, 'launcher', 'target', 'vault-launcher-0.0.1-SNAPSHOT.jar'));
const edge = process.env.VAULT_EDGE_BIN ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const image = process.env.VAULT_E2E_IMAGE;
const literal = JSON.stringify;

async function eventually(operation, label, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const result = await operation();
      if (result) return result;
    } catch (error) {
      if (!(error instanceof TypeError) && error.code !== 'ENOENT' && error.message !== 'Execution context was destroyed.') throw error;
    }
    await delay(150);
  }
  throw new Error('Timed out waiting for ' + label);
}

function docker(...args) {
  return execFileSync('docker', args, { encoding: 'utf8' }).trim();
}

function composeRuntime(project, compose) {
  const env = {
    ...process.env,
    COMPOSE_DISABLE_ENV_FILE: '1',
    VAULT_POSTGRES_DB: 'vault',
    VAULT_POSTGRES_USER: 'vault',
    VAULT_POSTGRES_PASSWORD: randomBytes(32).toString('base64url'),
    VAULT_JWT_SECRET: randomBytes(64).toString('base64'),
  };
  const command = (...args) =>
    execFileSync('docker', ['compose', '--project-name', project, '--file', compose, ...args], { encoding: 'utf8', env, timeout: 330000 });
  function port(service, containerPort) {
    const binding = command('port', service, containerPort).trim();
    assert.match(binding, /^127\.0\.0\.1:\d+$/, 'Loopback binding for ' + service);
    return 'http://' + binding;
  }
  return {
    async start() {
      command('up', '--no-build', '--pull', 'never', '--wait', '--wait-timeout', '300');
      return { app: port('app', '8080'), mail: port('mailpit', '8025') };
    },
    stop: () => command('down', '--timeout', '20'),
  };
}

async function makeCompose(directory) {
  assert.match(image ?? '', /^vaultapp:[a-z0-9][a-z0-9.-]+$/);
  assert.notEqual(image, 'vaultapp:latest', 'Use a uniquely tagged validation image');
  docker('image', 'inspect', '--format', '{{.Id}}', image);
  const template = await readFile(join(root, 'src', 'main', 'docker', 'vault-local.yml'), 'utf8');
  assert.ok(template.includes('image: vaultapp:latest') && template.includes('\nvolumes:'));
  const mailpit = `
  mailpit:
    image: axllent/mailpit:latest
    pull_policy: never
    ports:
      - '127.0.0.1::8025'
`;
  const path = join(directory, 'compose.yml');
  await writeFile(
    path,
    template
      .replace('image: vaultapp:latest', 'image: ' + image)
      .replace(
        '      SPRING_PROFILES_ACTIVE: local',
        '      SPRING_PROFILES_ACTIVE: local\n      SPRING_MAIL_HOST: mailpit\n      SPRING_MAIL_PORT: "1025"',
      )
      .replace('\nvolumes:', mailpit + '\nvolumes:'),
  );
  return path;
}

function launch(installation, compose) {
  const args = ['-Djava.awt.headless=true', '-jar', launcher, 'run', '--installation-dir', installation];
  if (compose) args.push('--init', '--compose-file', compose);
  const child = spawn('java', args, { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  let outputText = '';
  let launchError;
  let stopTask;
  const done = new Promise(resolveExit => {
    child.once('error', error => {
      launchError = error;
      resolveExit(null);
    });
    child.once('exit', resolveExit);
  });
  child.stdout.on('data', data => {
    outputText += data.toString();
    process.stdout.write(data);
  });
  child.stdin.on('error', () => {});
  return {
    async ready() {
      return eventually(
        () => {
          if (launchError) throw launchError;
          if (child.exitCode !== null) throw new Error('Launcher exited before readiness with status ' + child.exitCode);
          return outputText.match(/Vault is ready at (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
        },
        'launcher readiness',
        350000,
      );
    },
    stop() {
      if (!stopTask) {
        if (child.exitCode === null) child.stdin.end('\n');
        stopTask = done.then(code => {
          if (launchError) throw launchError;
          assert.equal(code, 0, 'Launcher graceful stop');
        });
      }
      return stopTask;
    },
  };
}

async function browser(profile) {
  const child = spawn(
    edge,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      '--no-first-run',
      '--disable-background-networking',
      '--disable-extensions',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost',
      '--user-data-dir=' + profile,
      'about:blank',
    ],
    { windowsHide: true, stdio: 'ignore' },
  );
  try {
    return await connectBrowser(child, profile);
  } catch (error) {
    child.kill();
    throw error;
  }
}

async function connectBrowser(child, profile) {
  let launchError;
  child.once('error', error => (launchError = error));
  const port = await eventually(async () => {
    if (launchError) throw launchError;
    return Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]);
  }, 'Edge debugger port');
  const pages = await fetch('http://127.0.0.1:' + port + '/json/list').then(response => response.json());
  const ws = new WebSocket(pages.find(target => target.type === 'page' && target.url === 'about:blank').webSocketDebuggerUrl);
  await new Promise((open, reject) => {
    ws.addEventListener('open', open, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  const responses = [];
  const pending = new Map();
  const externalRequests = [];
  let ratingWrites = 0;
  const exceptions = [];
  let nextId = 0;
  ws.addEventListener('message', event => {
    const { id, method, params, error, result } = JSON.parse(event.data);
    if (id) {
      const request = pending.get(id);
      pending.delete(id);
      if (request) {
        clearTimeout(request.timeout);
        if (error) request.reject(new Error(error.message));
        else request.resolve(result);
      }
    } else if (method === 'Network.responseReceived') {
      responses.push(params.response);
    } else if (method === 'Network.requestWillBeSent' && /^https?:/.test(params.request.url)) {
      const requestUrl = new URL(params.request.url);
      if (!['127.0.0.1', 'localhost'].includes(requestUrl.hostname)) externalRequests.push(params.request.url);
      if (params.request.method === 'PUT' && /^\/api\/library\/entries\/\d+\/rating$/.test(requestUrl.pathname)) ratingWrites++;
    } else if (method === 'Runtime.exceptionThrown') {
      exceptions.push(params.exceptionDetails.text);
    }
  });
  function send(method, params = {}) {
    const id = ++nextId;
    return new Promise((resolveRequest, reject) => {
      const timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error('Browser command timed out: ' + method));
      }, 10000);
      pending.set(id, { timeout, resolve: resolveRequest, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Page.enable');
  await send('Runtime.enable');
  return {
    send,
    responses,
    ratingWrites: () => ratingWrites,
    externalRequests,
    exceptions,
    close: () => {
      ws.close();
      child.kill();
    },
  };
}

function page(driver) {
  const { send } = driver;
  const mainText = text => `document.querySelector('main')?.innerText.includes(${literal(text)})`;
  async function evaluate(expression) {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  const until = (expression, label = expression) => eventually(() => evaluate(`Boolean(${expression})`), label);
  async function go(base, path) {
    const url = base + path;
    const result = await send('Page.navigate', { url });
    assert.equal(result.errorText, undefined);
    await until(`location.href === ${literal(url)} && document.readyState === 'complete'`);
  }
  async function fill(selector, value, event = 'input') {
    await until(`document.querySelector(${literal(selector)})`);
    await evaluate(`(() => {
      const input = document.querySelector(${literal(selector)});
      input.value = ${literal(value)};
      input.dispatchEvent(new Event(${literal(event)}, { bubbles: true }));
    })()`);
  }
  async function option(selector, text) {
    await until(`document.querySelector(${literal(selector)})`);
    const value = await evaluate(
      `[...document.querySelector(${literal(selector)}).options].find(option => option.textContent.trim() === ${literal(text)})?.value`,
    );
    assert.notEqual(value, undefined, 'Option ' + text);
    await fill(selector, value, 'change');
  }
  async function click(label, selector = 'main button, main a[href], main label, main summary') {
    const point = await eventually(
      () =>
        evaluate(`(() => {
          const element = [...document.querySelectorAll(${literal(selector)})].find(candidate =>
            !candidate.disabled && candidate.getBoundingClientRect().width &&
            (candidate.getAttribute('aria-label') || candidate.innerText).trim().replace(/\\s+/g, ' ') === ${literal(label)});
          if (!element) return null;
          element.scrollIntoView({block:'center'});
          const rect = element.getBoundingClientRect();
          const x = rect.x + rect.width / 2;
          const y = rect.y + rect.height / 2;
          return element.contains(document.elementFromPoint(x, y)) ? {x, y} : null;
        })()`),
      label,
    );
    await send('Input.dispatchMouseEvent', { ...point, type: 'mousePressed', button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { ...point, type: 'mouseReleased', button: 'left', clickCount: 1 });
  }
  async function key(keyName, windowsVirtualKeyCode) {
    const options = { key: keyName, code: keyName, windowsVirtualKeyCode };
    await send('Input.dispatchKeyEvent', { ...options, type: 'keyDown', text: keyName === 'Enter' ? '\r' : undefined });
    await send('Input.dispatchKeyEvent', { ...options, type: 'keyUp' });
  }
  async function screenshot(directory, name, width, height, theme) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
    await until(`document.documentElement.dataset.bsTheme === ${literal(theme)}`);
    await evaluate("document.activeElement?.blur(); window.scrollTo({top: 0, behavior:'instant'}); document.fonts.ready.then(() => true)");
    assert.equal(await evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth'), 0, 'Responsive width');
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(directory, name + '.png'), Buffer.from(data, 'base64'));
  }
  return { go, until, fill, option, click, key, evaluate, screenshot, mainText };
}

async function mailCode(base, email, subject) {
  const message = await eventually(async () => {
    const { messages } = await fetch(base + '/api/v1/messages').then(response => response.json());
    return messages.find(item => item.Subject.includes(subject) && item.To.some(recipient => recipient.Address === email));
  }, 'Mailpit message');
  const { Text, HTML } = await fetch(base + '/api/v1/message/' + message.ID).then(response => response.json());
  const code = (Text + ' ' + HTML).match(/\b\d{6}\b/)?.[0];
  assert.ok(code, 'Mailpit message contains a six-digit code');
  return code;
}

async function exercise(driver, directory, base, mail) {
  const { go, until, fill, option, click, key, evaluate, screenshot, mainText } = page(driver);
  const first = { login: 'vault-alpha', password: randomBytes(18).toString('hex') };
  const second = { login: 'vault-beta', password: randomBytes(18).toString('hex') };
  for (const account of [first, second]) account.email = account.login + '@example.test';
  const manga = 'Letters from the Night Train';
  const edited = 'Letters from the Last Train';
  const book = 'The Lantern Atlas';
  const film = 'Across the Winter Sea';
  const tracking = value => `document.querySelector('.tracking-panel')?.innerText.includes(${literal(value)})`;
  const viewport = (width, height) =>
    driver.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });

  async function rate(value, gesture = 'click') {
    const { send, ratingWrites } = driver;
    const point = score =>
      evaluate(`(() => {
        const slider = document.querySelector('#tracking-rating');
        slider.scrollIntoView({block: 'center'});
        const rect = slider.getBoundingClientRect();
        return {x: rect.left + rect.width * (${score} - 0.25) / 10, y: rect.top + rect.height / 2};
      })()`);
    const expectPreview = score =>
      until(`document.querySelector('.tracking-rating-value')?.textContent.trim() === ${literal(score.toFixed(1) + ' / 10')}`);
    await until("document.querySelector('#tracking-rating[aria-disabled=false]')");
    const previousWrites = ratingWrites();
    const destination = await point(value);
    if (gesture === 'touch') {
      await send('Emulation.setTouchEmulationEnabled', { enabled: true });
      try {
        await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [await point(1.5)] });
        await expectPreview(1.5);
        await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [destination] });
        await expectPreview(value);
        assert.equal(ratingWrites(), previousWrites, 'Touch preview sends no rating request');
        await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } finally {
        await send('Emulation.setTouchEmulationEnabled', { enabled: false });
      }
    } else {
      const start = gesture === 'drag' ? await point(1.5) : destination;
      await send('Input.dispatchMouseEvent', { ...start, type: 'mouseMoved' });
      await expectPreview(gesture === 'drag' ? 1.5 : value);
      await send('Input.dispatchMouseEvent', { ...start, type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1 });
      if (gesture === 'drag') {
        await send('Input.dispatchMouseEvent', { ...destination, type: 'mouseMoved', buttons: 1 });
        await expectPreview(value);
      }
      assert.equal(ratingWrites(), previousWrites, 'Mouse hover and preview send no rating request');
      await send('Input.dispatchMouseEvent', { ...destination, type: 'mouseReleased', button: 'left', clickCount: 1 });
    }
    await until(`document.querySelector('#tracking-rating')?.getAttribute('aria-valuenow') === ${literal(String(value))}`);
    await eventually(() => ratingWrites() > previousWrites, 'Rating request');
    assert.equal(ratingWrites(), previousWrites + 1, 'Only the final selection is sent');
  }

  async function login(account, expected = 'Welcome back to Vault') {
    await go(base, '/login');
    await fill('#username', account.login);
    await fill('#password', account.password);
    await click('Sign in', '[data-cy=submit]');
    await until(mainText(expected));
  }

  async function logout() {
    await click('Account', '[aria-label=Account]');
    await click('Sign out', '#logout');
    await until("!document.querySelector('#logout')");
  }

  async function consumeCode(account, code) {
    await fill('#email', account.email);
    await fill('#code', code);
    await fill('#password', account.password);
    await fill('#confirmPassword', account.password);
  }

  async function register(account) {
    await go(base, '/account/register');
    await fill('#register-login', account.login);
    await fill('#email', account.email);
    await click('Register');
    await until("location.pathname === '/account/activate'");
    const code = await mailCode(mail, account.email, 'activation');
    await consumeCode(account, code);
    await click('Activate');
    await until(mainText('Your account is activated.'));
  }

  async function makeCover() {
    const cover = await evaluate(`(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 300;
      canvas.height = 400;
      const paint = canvas.getContext('2d');
      const gradient = paint.createLinearGradient(0, 0, 300, 400);
      gradient.addColorStop(0, '#6252ac');
      gradient.addColorStop(1, '#181338');
      paint.fillStyle = gradient;
      paint.fillRect(0, 0, 300, 400);
      paint.fillStyle = '#ffdc9c';
      paint.beginPath();
      paint.arc(220, 100, 40, 0, 2 * Math.PI);
      paint.fill();
      paint.font = '22px system-ui';
      paint.fillText('Night Train', 85, 305);
      return canvas.toDataURL('image/png').split(',')[1];
    })()`);
    const coverPath = join(directory, 'night-train.png');
    await writeFile(coverPath, Buffer.from(cover, 'base64'));
    const { root: documentRoot } = await driver.send('DOM.getDocument');
    const { nodeId } = await driver.send('DOM.querySelector', { nodeId: documentRoot.nodeId, selector: 'main input[type=file]' });
    assert.ok(nodeId, 'Local cover picker');
    await driver.send('DOM.setFileInputFiles', { nodeId, files: [coverPath] });
    await until("[...document.querySelectorAll('main img')].some(image => image.naturalWidth > 0)");
  }

  async function create(type, title, outcome, cover = false) {
    await go(base, '/catalog/new');
    await click(type, 'main label');
    await fill('#work-title', title);
    await option('#work-release-status', 'Ongoing');
    if (cover) await makeCover();
    const firstResponse = driver.responses.length;
    await click('Add to my library');
    await until(mainText(outcome));
    const response = driver.responses.slice(firstResponse).find(response => response.url === base + '/api/library/entries');
    const expected = outcome.startsWith('New work') ? 'true' : 'false';
    const header = Object.entries(response?.headers ?? {}).find(([name]) => name.toLowerCase() === 'x-catalog-work-created');
    assert.equal(header?.[1], expected, 'Observed header on real browser response');
    await click('View work');
    await until(mainText(title) + ' && ' + mainText('My tracking'));
    return evaluate('location.pathname');
  }

  async function remove() {
    await click('Remove from my library');
    await click('Remove');
    await until(tracking('Add to my library'));
  }

  await viewport(1280, 980);
  await register(first);
  await register(second);
  await login(first);
  await until(mainText('Your library is empty.'));
  const mangaPath = await create('Manga', manga, 'New work created and added', true);
  await until("[...document.querySelectorAll('main img')].some(image => image.naturalWidth > 0)");
  const bookPath = await create('Book', book, 'New work created and added');
  await create('Movie', film, 'New work created and added');
  await go(base, '/catalog?size=2');
  await until(mainText('3 works'));
  await until("[...document.querySelectorAll('main button')].some(button => button.innerText.trim() === 'Next' && !button.disabled)");
  await evaluate("[...document.querySelectorAll('main button')].find(button => button.innerText.trim() === 'Next').focus()");
  await key('Enter', 13);
  await until("new URLSearchParams(location.search).get('page') === '1' && " + mainText(book));
  await option('#catalog-type', 'Manga');
  await option('#catalog-release', 'Ongoing');
  await fill('#catalog-title', 'night train');
  await until(mainText('1 work') + ' && ' + mainText(manga));
  assert.equal(await evaluate(mainText(book)), false);

  await go(base, mangaPath);
  await option('#tracking-status', 'In progress');
  await fill('#tracking-chapter', '187');
  await click('Save progress');
  await rate(8.5, 'drag');
  await click('Home', 'nav a');
  await until(mainText('Chapter 187') + ' && ' + mainText('8.5'));
  await screenshot(directory, 'vault-integrated-dashboard-dark', 1280, 980, 'dark');
  await screenshot(directory, 'vault-integrated-dashboard-mobile', 390, 844, 'dark');
  await viewport(1280, 980);
  await logout();

  await login(second);
  await until(mainText('Your library is empty.'));
  await go(base, '/catalog?title=The%20Lantern%20Atlas');
  await until(mainText(book));
  await click('Add ' + book + ' to my library', 'main button');
  await until(mainText('In your library'));
  assert.equal(await create('Manga', manga, 'Existing work added to your library'), mangaPath);
  await until(tracking('No rating') + ' && ' + tracking('8.50 / 10'));
  assert.equal(await evaluate("document.querySelector('#tracking-chapter').value"), '');
  await option('#tracking-status', 'Finished');
  await fill('#tracking-chapter', '42');
  await click('Save progress');
  await rate(9.5, 'touch');
  await until(tracking('9.5 / 10') + ' && ' + tracking('9.00 / 10'));
  await screenshot(directory, 'vault-integrated-tracking-light', 1280, 980, 'light');
  await click('Edit shared details');
  await fill('#work-title', edited);
  await click('Save changes');
  await until(mainText('Shared catalog details updated'));
  await logout();

  await login(first);
  await go(base, mangaPath);
  await until(mainText(edited) + ' && ' + tracking('8.5 / 10') + ' && ' + tracking('9.00 / 10'));
  assert.equal(await evaluate("document.querySelector('#tracking-chapter').value"), '187');
  await until(
    "[...document.querySelectorAll('main button')].some(button => button.innerText === 'Delete from catalog' && button.disabled)",
  );
  await remove();
  await click('Delete from catalog');
  await click('Confirm catalog deletion');
  await until(mainText('This work cannot be deleted while a personal library contains it.'));
  await logout();

  await login(second);
  await go(base, mangaPath);
  await until(tracking('9.50 / 10'));
  await remove();
  await click('Delete from catalog');
  await click('Confirm catalog deletion');
  await until("location.pathname === '/catalog' && " + mainText('Catalog'));
  await go(base, '/catalog?title=Letters');
  await until(mainText('No works'));
  await logout();

  await go(base, '/account/reset/request');
  await fill('#email', first.email);
  await click('Request a recovery code');
  await until("location.pathname === '/account/reset/finish'");
  const code = await mailCode(mail, first.email, 'password reset');
  const updatedFirst = { ...first, password: randomBytes(18).toString('hex') };
  await consumeCode(updatedFirst, code);
  await click('Reset password');
  await until(mainText('Your password has been updated.'));
  await login(first, 'Failed to sign in!');
  await login(updatedFirst);
  await go(base, bookPath);
  await until(mainText(book) + ' && ' + mainText('In your library'));
  await option('#tracking-status', 'In progress');
  await fill('#tracking-page', '74');
  await click('Save progress');
  await rate(9);
  await until(tracking('9.00 / 10'));
  assert.deepEqual(driver.externalRequests, [], 'Browser completed the paths with external hostname resolution disabled');
  assert.deepEqual(driver.exceptions, [], 'Uncaught JavaScript exceptions');
  console.log(
    'PASS Two accounts, Mailpit activation and recovery, cover upload, catalog paging and filters, browser-visible creation header.',
  );
  console.log(
    'PASS Queue across navigation, private tracking, shared mean and metadata, dashboard, removal and both catalog deletion outcomes.',
  );
  return { account: updatedFirst, bookPath };
}

async function stopRuntime(runtime, failure, label) {
  try {
    await runtime?.stop();
  } catch (error) {
    if (!failure) throw error;
    console.error(label + ' cleanup also failed: ' + error.message);
  }
}

async function officialLauncherSmoke(directory) {
  assert.ok(existsSync(launcher), 'Build the standalone launcher first');
  const installation = join(directory, 'vault');
  const template = join(root, 'src', 'main', 'docker', 'vault-local.yml');
  let running;
  let failure;
  try {
    running = launch(installation, template);
    const base = await running.ready();
    await assertReadiness(base);
    const settings = await readFile(join(installation, 'installation.properties'), 'utf8');
    const project = 'vault-' + settings.match(/^installationId=([a-f0-9-]+)$/m)?.[1];
    assert.match(project, /^vault-[a-f0-9-]{36}$/);
    function databaseIdentity() {
      const container = docker(
        'ps',
        '--filter',
        'label=com.docker.compose.project=' + project,
        '--filter',
        'label=com.docker.compose.service=postgresql',
        '-q',
      );
      assert.match(container, /^[a-f0-9]+$/);
      return {
        container,
        cluster: docker(
          'exec',
          container,
          'psql',
          '-XAt',
          '-U',
          'vault',
          '-d',
          'vault',
          '-c',
          'SELECT system_identifier FROM pg_control_system()',
        ),
      };
    }
    const first = databaseIdentity();
    assert.match(first.cluster, /^\d+$/);
    await running.stop();
    assert.equal(docker('ps', '--filter', 'label=com.docker.compose.project=' + project, '-q'), '', 'All installation services stopped');
    running = launch(installation);
    await assertReadiness(await running.ready());
    const second = databaseIdentity();
    assert.notEqual(second.container, first.container, 'Launcher created a new database container');
    assert.equal(second.cluster, first.cluster, 'The same PostgreSQL cluster was loaded');
    console.log(
      'PASS Official launcher with its supported image pair: ready, graceful stop, restart and stable PostgreSQL cluster identity.',
    );
    console.log('Official launcher volume retained: ' + project + '_postgresql-data');
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    await stopRuntime(running, failure, 'Launcher');
  }
}

async function assertReadiness(base) {
  const response = await fetch(base + '/management/health/readiness');
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, 'UP');
}

async function main() {
  await mkdir(output, { recursive: true });
  const dockerContext = docker('context', 'show');
  const latest = docker('image', 'ls', '-q', '--no-trunc', 'vaultapp:latest');
  const existingVolumes = docker('volume', 'ls', '-q').split(/\r?\n/).filter(Boolean);
  let running;
  let driver;
  let failure;
  try {
    const directory = await mkdtemp(join(output, 'installation-'));
    if (process.argv.includes('--launcher')) {
      await officialLauncherSmoke(directory);
      return;
    }
    const compose = await makeCompose(directory);
    const project = 'vault-l47-' + randomUUID();
    const volume = project + '_postgresql-data';
    assert(!existingVolumes.includes(volume), 'PostgreSQL started with a new volume');
    running = composeRuntime(project, compose);
    console.log('Compose project: ' + project);
    const { app: base, mail } = await running.start();
    await assertReadiness(base);
    assert.equal(docker('volume', 'inspect', '--format', '{{.Name}}', volume), volume);
    console.log('Run directory: ' + directory);
    console.log('Database volume: ' + volume);
    if (process.argv.includes('--demo')) {
      console.log('Vault: ' + base + ' | Mailpit: ' + mail);
      console.log('Press Enter to stop the demo.');
      await new Promise(resolveStop => process.stdin.once('data', resolveStop).once('end', resolveStop));
      process.stdin.pause();
      return;
    }
    driver = await browser(join(directory, 'edge'));
    const { account, bookPath } = await exercise(driver, directory, base, mail);
    driver.close();
    driver = undefined;

    await running.stop();
    assert.equal(docker('ps', '--filter', 'label=com.docker.compose.project=' + project, '-q'), '', 'All installation services stopped');
    const { app: restarted } = await running.start();
    await assertReadiness(restarted);
    driver = await browser(join(directory, 'edge-restart'));
    const { go, fill, click, until, mainText, evaluate } = page(driver);
    await go(restarted, '/login');
    await fill('#username', account.login);
    await fill('#password', account.password);
    await click('Sign in', '[data-cy=submit]');
    await until(mainText('Welcome back to Vault'));
    await go(restarted, bookPath);
    await until(mainText('The Lantern Atlas') + ' && ' + mainText('In your library'));
    await until(mainText('9.00 / 10') + " && document.querySelector('#tracking-page')?.value === '74'");
    assert.match(await evaluate("document.querySelector('#tracking-status').selectedOptions[0].textContent"), /In progress/);
    console.log('PASS Compose stopped and restarted the isolated installation. Recovered credentials and PostgreSQL data persisted.');
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    driver?.close();
    await stopRuntime(running, failure, 'Compose');
    assert.equal(docker('context', 'show'), dockerContext);
    assert.equal(docker('image', 'ls', '-q', '--no-trunc', 'vaultapp:latest'), latest);
    const remainingVolumes = new Set(docker('volume', 'ls', '-q').split(/\r?\n/));
    assert(
      existingVolumes.every(volume => remainingVolumes.has(volume)),
      'Existing volumes remain available',
    );
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
