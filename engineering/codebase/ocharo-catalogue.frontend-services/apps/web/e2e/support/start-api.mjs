import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

/** Serves the built web app and the test host from one origin until a signal, then removes what it started. */
const port = process.env.CATALOGUE_E2E_PORT;
if (!port) throw new Error('CATALOGUE_E2E_PORT is required; playwright.config.ts sets it.');
const run = promisify(execFile);
const web = fileURLToPath(new URL('../../', import.meta.url));
const host = fileURLToPath(
  new URL('../../../../../ocharo-catalogue.backend-services/tests/OcharoCatalogue.Tests.BrowserHost/', import.meta.url),
);
const root = mkdtempSync(join(tmpdir(), 'ocharo-catalogue-e2e-'));
// Docker names the container here as soon as it exists, so a run stopped at any moment can still remove it.
const containerFile = join(root, 'container');
const running = new Set();
let stopping = false;

/** Runs a command to its end with its output shown; a failure ends the run. */
const complete = (command, args, options) =>
  new Promise((resolve, reject) => {
    const child = start(command, args, options);
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`${command} ${args[0]} ended with ${code ?? 'a signal'}.`)),
    );
  });

/** Starts a process this run stops again. */
function start(command, args, options) {
  if (stopping) throw new Error('The run is stopping.');
  const child = spawn(command, args, { stdio: 'inherit', ...options });
  running.add(child);
  child.on('exit', () => running.delete(child));
  child.on('error', () => running.delete(child));
  return child;
}

/** Starts a throwaway PostgreSQL server in memory and answers its connection string. */
async function startPostgres() {
  const { stdout } = await run('docker', [
    ...['run', '--detach', '--rm', '--cidfile', containerFile, '--label', 'ocharo-catalogue-e2e'],
    ...['--publish', '127.0.0.1::5432', '--tmpfs', '/var/lib/postgresql'],
    ...['--env', 'POSTGRES_HOST_AUTH_METHOD=trust', 'postgres:18-alpine'],
  ]);
  const container = stdout.trim();
  const published = (await run('docker', ['port', container, '5432/tcp'])).stdout.split('\n')[0];
  const deadline = Date.now() + 120_000;
  // Over TCP: while the image prepares its data folder, the server answers on its socket only.
  const isReady = () =>
    run('docker', ['exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres', '-q']).then(
      () => true,
      () => false,
    );
  while (!(await isReady())) {
    if (Date.now() > deadline) throw new Error('PostgreSQL did not become ready within 120 seconds.');
    await sleep(500);
  }
  return `Host=127.0.0.1;Port=${published.split(':').pop()};Username=postgres;Database=ocharo_catalogue_e2e`;
}

/** Stops the processes, removes the container and the files, and ends with `code`. */
async function stop(code) {
  if (stopping) return;
  stopping = true;
  await Promise.all(
    [...running].map((child) => {
      const ended = new Promise((resolve) => child.on('exit', resolve));
      child.kill('SIGTERM');
      return ended;
    }),
  );
  if (existsSync(containerFile))
    await run('docker', ['rm', '--force', readFileSync(containerFile, 'utf8')]).catch((error) => console.error(error));
  rmSync(root, { recursive: true, force: true });
  process.exit(code);
}
process.on('SIGINT', () => void stop(0));
process.on('SIGTERM', () => void stop(0));

try {
  const spa = join(root, 'web');
  const [database] = await Promise.all([
    process.env.CATALOGUE_E2E_DATABASE ?? startPostgres(),
    complete(join(web, 'node_modules/.bin/vite'), ['build', '--outDir', spa, '--emptyOutDir', '--logLevel', 'error'], {
      cwd: web,
    }),
    // From the host's folder, whose `global.json` picks the SDK; no build server outlives the command.
    complete(
      'dotnet',
      [
        ...['build', '--disable-build-servers', '--nologo', '-v:q', '-clp:ErrorsOnly;NoSummary'],
        ...['-m:4', '-p:BuildSpa=false'],
      ],
      { cwd: host },
    ),
  ]);
  const service = join(host, 'bin/Debug/net11.0/OcharoCatalogue.Tests.BrowserHost.dll');
  const options = {
    cwd: root,
    env: {
      ...process.env,
      ASPNETCORE_ENVIRONMENT: 'Testing',
      ASPNETCORE_URLS: `https://localhost:${port}`,
      ASPNETCORE_WEBROOT: spa,
      ConnectionStrings__Database: database,
      Migrations__OwnerInstance: 'ocharo-catalogue@e2e',
      Catalogue__DataRoot: join(root, 'data'),
      Catalogue__SeedOnEmpty: 'false',
      Serilog__MinimumLevel__Default: 'Warning',
      // On macOS, every connection a browser closes first is logged as a failed write.
      'Serilog__MinimumLevel__Override__Microsoft.AspNetCore.Server.Kestrel': 'Fatal',
    },
  };
  // As on a deploy, the host only verifies the schema when it boots; its own verb applies it first.
  await complete('dotnet', [service, 'migrate'], options);
  const api = start('dotnet', [service], options);
  api.on('exit', (code) => void stop(code ?? 1));
} catch (error) {
  if (!stopping) {
    console.error(error instanceof Error ? error.message : error);
    await stop(1);
  }
}
