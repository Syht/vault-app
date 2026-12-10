const assert = require('node:assert/strict');
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const { promisify } = require('node:util');
const { runManagedCommands } = require('./dev-start.cjs');

const windows = process.platform === 'win32';
const shell = windows ? path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'bin', 'bash.exe') : '/bin/sh';
const shellArgument = value => `'${(windows ? value.replaceAll('\\', '/') : value).replaceAll("'", "'\\''")}'`;

async function waitForFiles(files) {
  for (let attempt = 0; attempt < 400; attempt++) {
    if (files.every(file => fs.existsSync(file))) return;
    await delay(25);
  }
  throw new Error('The test services did not become ready.');
}

function startListener(file) {
  net.createServer().listen(0, '127.0.0.1', function () {
    fs.writeFileSync(file, JSON.stringify({ pid: process.pid, port: this.address().port }));
  });
}

function startListenerAndExit(file) {
  // The listener outlives this intermediate parent. Windows also contains detached descendants.
  const listener = spawn(process.execPath, [__filename, '--listener', file], {
    detached: windows,
    windowsHide: true,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  listener.unref();
}

async function runScenario(trigger, directory) {
  const names = ['backend', 'angular'];
  const files = names.map(name => path.join(directory, `${name}.json`));
  const command = [process.execPath, __filename].map(shellArgument).join(' ');
  const { result } = runManagedCommands(
    names.map((name, index) => ({
      name,
      command:
        `: && ${command} --spawn-listener ${shellArgument(files[index])} && ` +
        (trigger === name ? `${command} --fail-when-ready ${files.map(shellArgument).join(' ')}` : 'sleep 30'),
    })),
    shell,
  );
  if (trigger === 'interrupt') {
    await waitForFiles(files);
    // A real console Ctrl+C is checked separately. Windows process.kill(SIGINT) stops the process abruptly.
    process.emit('SIGINT');
    process.emit('SIGINT');
  }
  const exits = await result.catch(events => events);
  const codes = Object.fromEntries(exits.map(event => [event.command.name, event.exitCode]));
  if (windows || trigger === 'interrupt') {
    assert.deepEqual(codes, { backend: trigger === 'backend' ? 23 : 0, angular: trigger === 'angular' ? 23 : 0 });
  } else {
    assert.deepEqual(codes, { backend: 'SIGKILL', angular: 'SIGKILL' });
  }
  for (const file of files) {
    const { pid, port } = JSON.parse(fs.readFileSync(file, 'utf8'));
    await new Promise((resolve, reject) => {
      const server = net.createServer();
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => server.close(resolve));
    });
    if (windows) assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
  }
}

if (process.argv[2] === '--listener') {
  startListener(process.argv[3]);
} else if (process.argv[2] === '--spawn-listener') {
  startListenerAndExit(process.argv[3]);
} else if (process.argv[2] === '--fail-when-ready') {
  waitForFiles(process.argv.slice(3)).then(() => (process.exitCode = 23));
} else if (process.argv[2] === '--scenario') {
  runScenario(process.argv[3], process.argv[4]).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
} else {
  for (const trigger of ['interrupt', 'angular', 'backend']) {
    test(`Both native trees release their listeners on ${trigger}`, async t => {
      const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-dev-job-'));
      t.after(() => {
        for (const name of ['angular.json', 'backend.json']) {
          const file = path.join(directory, name);
          if (fs.existsSync(file)) fs.unlinkSync(file);
        }
        fs.rmdirSync(directory);
      });
      await promisify(execFile)(process.execPath, [__filename, '--scenario', trigger, directory], { timeout: 20000, windowsHide: true });
    });
  }
}
