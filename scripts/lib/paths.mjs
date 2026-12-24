import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const src = path.join(root, 'src');
export const dist = path.resolve(root, process.env.OUT_DIR ?? 'dist');
export const cache = path.join(root, '.cache');
/** A build is prepared here and takes the place of dist/ only when it is complete. */
export const draft = path.join(cache, `build-${process.pid}`);
export const modules = path.join(root, 'node_modules');
