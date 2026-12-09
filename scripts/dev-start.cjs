const { spawn } = require('node:child_process');
const { existsSync } = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const concurrently = require('concurrently');

const root = path.resolve(__dirname, '..');
const backendPort = Number(process.env.SERVER_PORT || 8080);
let interrupted = false;
let compose;

async function checkPort(port, label) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`Invalid ${label} port: ${port}`);
  for (const address of ['127.0.0.1', '::1']) {
    await new Promise((resolve, reject) => {
      const server = net.createServer();
      server.once('error', error => {
        if (error.code === 'EADDRNOTAVAIL' || error.code === 'EAFNOSUPPORT') return resolve();
        reject(new Error(`${label} port ${port} is unavailable; stop the conflicting process or choose another port.`));
      });
      server.listen(port, address, () => server.close(resolve));
    });
  }
}

function startServices() {
  return new Promise((resolve, reject) => {
    console.log('[docker] Starting or reusing PostgreSQL and Mailpit; waiting for readiness...');
    compose = spawn('docker', ['compose', '-f', 'src/main/docker/development.yml', 'up', '--no-recreate', '--wait'], {
      cwd: root,
      stdio: 'inherit',
    });
    compose.once('error', reject);
    compose.once('exit', (code, signal) => {
      compose = undefined;
      if (interrupted) return reject(new Error('Startup interrupted.'));
      if (code !== 0) return reject(new Error(`Docker Compose failed (${signal || code}).`));
      resolve();
    });
  });
}

async function main() {
  process.on('SIGINT', () => {
    interrupted = true;
    if (compose) compose.kill('SIGINT');
  });
  await Promise.all([
    checkPort(backendPort, 'Backend'),
    checkPort(4200, 'Angular'),
    checkPort(9000, 'BrowserSync'),
    checkPort(3001, 'BrowserSync UI'),
  ]);
  const windows = process.platform === 'win32';
  const bash = windows ? path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'bin', 'bash.exe') : '/bin/sh';
  if (!existsSync(bash)) throw new Error(`Shell not found: ${bash}. Install Git for Windows or use the individual commands.`);
  await startServices();
  if (interrupted) return;
  console.log('[dev] Docker services remain running after Ctrl+C; use npm run docker:dev:down to stop them.');
  if (windows) process.env.PATH = `${path.dirname(bash)}${path.delimiter}${process.env.PATH || ''}`;
  const shell = windows ? 'bash -lc' : '/bin/sh -c';
  const { result } = concurrently(
    [
      {
        name: 'backend',
        command: `${shell} "./mvnw -Pdev -Dskip.installnodenpm -Dskip.npm spring-boot:run"`,
        env: { SPRING_DOCKER_COMPOSE_ENABLED: 'false' },
      },
      { name: 'angular', command: `${shell} "./npmw start"` },
    ],
    { cwd: root, prefix: 'name', killOthers: ['failure', 'success'], successCondition: 'all' },
  );
  try {
    await result;
    if (!interrupted) throw new Error('A development process exited unexpectedly.');
  } catch {
    if (!interrupted) throw new Error('A development process exited; the other process was stopped.');
  }
}

main().catch(error => {
  console.error(`[dev] ${error.message}`);
  process.exitCode = interrupted ? 130 : 1;
});
