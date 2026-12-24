// Development: builds, serves dist/ with PHP's own server and builds again when a source changes.
import { spawn } from 'node:child_process';
import { watch } from 'node:fs';
import path from 'node:path';
import { root, src, dist } from './lib/paths.mjs';

const address = `127.0.0.1:${process.env.PORT ?? 8080}`;

function build() {
  return new Promise((resolve) => {
    spawn(process.execPath, [path.join(root, 'scripts/build.mjs')], { stdio: 'inherit' }).on('exit', resolve);
  });
}

await build();
const server = spawn(process.env.PHP ?? 'php', ['-S', address, '-t', dist], { stdio: ['ignore', 'ignore', 'inherit'] });
server.on('error', () => console.error('PHP was not found. Set the PHP environment variable to its path.'));
console.log(`http://${address}/  (stop with Ctrl+C)`);

let pending = null;
let running = false;
const schedule = () => {
  clearTimeout(pending);
  pending = setTimeout(async () => {
    if (running) return schedule();
    running = true;
    await build();
    running = false;
  }, 200);
};
watch(src, { recursive: true }, schedule);
watch(path.join(root, 'site.config.mjs'), schedule);
process.on('SIGINT', () => { server.kill(); process.exit(); });
