const { spawn } = require('node:child_process');
const { existsSync, readFileSync } = require('node:fs');
const net = require('node:net');
const path = require('node:path');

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

function runJobCommand(windows) {
  // The job owner only opens this gate after attaching this process to its job.
  if (windows && readFileSync(0, 'utf8').trim() !== 'start') return;
  const { VAULT_DEV_JOB_SHELL: shell, VAULT_DEV_JOB_COMMAND: command, VAULT_DEV_JOB_NODE_OPTIONS: nodeOptions, ...env } = process.env;
  delete env.VAULT_DEV_JOB_NODE;
  delete env.VAULT_DEV_JOB_SCRIPT;
  if (nodeOptions !== undefined) env.NODE_OPTIONS = nodeOptions;
  let stopping = false;
  function stopPosixGroup() {
    if (stopping) return;
    stopping = true;
    // The supervisor remains the leader, so this group ID cannot be reused during shutdown.
    process.kill(-process.pid, 'SIGTERM');
    setTimeout(() => process.kill(-process.pid, 'SIGKILL'), 1000);
  }
  if (!windows) {
    process.on('SIGTERM', stopPosixGroup);
    process.stdin.once('end', stopPosixGroup);
    process.stdin.resume();
  }
  const child = spawn(shell, [windows ? '-lc' : '-c', command], { env, stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true });
  child.once('error', error => {
    console.error(`[dev] Could not launch the development shell: ${error.message}`);
    if (windows) process.exitCode = 1;
    else stopPosixGroup();
  });
  child.once('exit', (code, signal) => {
    if (windows) {
      process.exitCode = code ?? 1;
    } else if (!stopping) {
      console.error(`[dev] Native command exited (${code ?? signal}).`);
      stopPosixGroup();
    }
  });
}

function spawnManagedCommand(command, { cwd, env }, shell, windows) {
  const jobEnv = { ...env, VAULT_DEV_JOB_SHELL: shell, VAULT_DEV_JOB_COMMAND: command };
  if (!windows) {
    // Defer optional preloads to the service, after the supervisor is ready to handle shutdown.
    if (jobEnv.NODE_OPTIONS === undefined) delete jobEnv.VAULT_DEV_JOB_NODE_OPTIONS;
    else jobEnv.VAULT_DEV_JOB_NODE_OPTIONS = jobEnv.NODE_OPTIONS;
    delete jobEnv.NODE_OPTIONS;
    return spawn(process.execPath, [__filename, '--native-job'], { cwd, env: jobEnv, detached: true });
  }
  return spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned', '-File', path.join(__dirname, 'dev-start-job.ps1')],
    {
      cwd,
      env: { ...jobEnv, VAULT_DEV_JOB_NODE: process.execPath, VAULT_DEV_JOB_SCRIPT: __filename },
      // With redirected stdio, Windows starts the job owner without a console window.
      windowsHide: true,
    },
  );
}

function runManagedCommands(commands, shell) {
  const { createConcurrently, KillOnSignal, KillOthers, LogError, LogExit, Logger, LogOutput } = require('concurrently');
  const windows = process.platform === 'win32';
  const jobs = new Map();
  const logger = new Logger({ hide: [], prefixFormat: 'name' });
  return createConcurrently(commands, {
    cwd: root,
    logger,
    outputStream: process.stdout,
    spawn(command, options) {
      const owner = spawnManagedCommand(command, options, shell, windows);
      if (owner.pid !== undefined) {
        jobs.set(owner.pid, owner);
        owner.once('close', () => jobs.delete(owner.pid));
      }
      owner.stdin.on('error', error => {
        if (error.code !== 'EPIPE' && error.code !== 'ERR_STREAM_DESTROYED') {
          console.error(`[dev] Process job control pipe failed (${error.code}).`);
        }
      });
      return owner;
    },
    kill(pid) {
      // The PID is only a key for a child we own. Closing its pipe is idempotent.
      const owner = jobs.get(pid);
      if (owner?.stdin.writable) owner.stdin.end();
    },
    controllers: [
      new LogError({ logger }),
      new LogOutput({ logger }),
      new LogExit({ logger }),
      new KillOnSignal({ process }),
      new KillOthers({ logger, conditions: ['failure', 'success'], killSignal: 'a stop request' }),
    ],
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
  if (interrupted) {
    process.exitCode = 130;
    return;
  }
  const windows = process.platform === 'win32';
  const bash = windows ? path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'bin', 'bash.exe') : '/bin/sh';
  if (!existsSync(bash)) throw new Error(`Shell not found: ${bash}. Install Git for Windows or use the individual commands.`);
  await startServices();
  if (interrupted) {
    process.exitCode = 130;
    return;
  }
  console.log('[dev] Docker services remain running after Ctrl+C; use npm run docker:dev:down to stop them.');
  const commands = [
    {
      name: 'backend',
      command: './mvnw -Pdev -Dskip.installnodenpm -Dskip.npm spring-boot:run',
      env: { SPRING_DOCKER_COMPOSE_ENABLED: 'false' },
    },
    { name: 'angular', command: './npmw start' },
  ];
  const { result } = runManagedCommands(commands, bash);
  await result.catch(error => {
    // concurrently rejects with command exit events when a service fails.
    if (!Array.isArray(error)) throw error;
  });
  if (!interrupted) throw new Error('A development process exited; see the service logs above.');
  process.exitCode = 130;
}

if (require.main === module) {
  if (process.argv[2] === '--native-job') {
    runJobCommand(process.platform === 'win32');
  } else {
    main().catch(error => {
      console.error(`[dev] ${error.message}`);
      process.exitCode = interrupted ? 130 : 1;
    });
  }
}

module.exports = { runManagedCommands };
