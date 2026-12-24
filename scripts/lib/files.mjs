import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { draft } from './paths.mjs';

export const hashOf = (data) => createHash('sha256').update(data).digest('hex').slice(0, 10);

/** Writes a file of the build and creates its folders. */
export async function write(relative, data) {
  const file = path.join(draft, relative);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, data);
}

/** Writes a file of the build under a name that carries the hash of its content; returns its URL. */
export async function writeHashed(relative, data) {
  const { dir, name, ext } = path.posix.parse(relative);
  const hashed = path.posix.join(dir, `${name}.${hashOf(data)}${ext}`);
  await write(hashed, data);
  return `/${hashed}`;
}

/** Every file below a folder, as paths relative to it with forward slashes. */
export async function list(folder) {
  const entries = await fs.readdir(folder, { recursive: true, withFileTypes: true }).catch(() => []);
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort();
}
