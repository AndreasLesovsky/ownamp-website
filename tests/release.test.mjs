// The release switch: builds the site as it will be on the day of the release and looks for leftovers.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import site from '../site.config.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
let folder;
const pages = new Map();

before(async () => {
  folder = await fs.mkdtemp(path.join(os.tmpdir(), 'ownamp-release-'));
  await promisify(execFile)(process.execPath, ['scripts/build.mjs'], { cwd: root, env: { ...process.env, RELEASE_STATUS: 'released', OUT_DIR: folder } });
  for (const file of await fs.readdir(folder, { recursive: true })) if (/\.(?:html|php)$/.test(file) && !/^(?:app|config|storage)\b/.test(file)) pages.set(file.replaceAll('\\', '/'), await fs.readFile(path.join(folder, file), 'utf8'));
});

after(() => fs.rm(folder, { recursive: true, force: true }));

test('every call to action leads to Google Play', () => {
  for (const [file, html] of pages) {
    assert.ok(html.includes(site.release.playStoreUrl), file);
    assert.ok(!html.includes('subject=beta'), file);
    assert.ok(!html.includes('data-subject="beta"'), file);
  }
  assert.ok(!/<option value="beta"/.test(pages.get('index.php')));
});

test('no page still speaks of the closed test of OwnAmp', () => {
  const traces = /OwnAmp[^.<]{0,80}(?:closed beta|geschlossenen Beta)|(?:It|The app|Die App|Sie) (?:is|ist)[^.<]{0,40}(?:closed beta|geschlossenen Beta)|no price yet|Preis steht noch nicht|(?:will come|is coming|kommt) (?:to|zu) Google Play|will be on Google Play|(?:danach|Danach) erscheint|erscheint danach/g;
  const problems = [...pages].filter(([file]) => !/privacy|datenschutz/.test(file)).flatMap(([file, html]) => (html.match(traces) ?? []).map((trace) => `${file}: ${trace}`));
  assert.deepEqual(problems, []);
});

test('the structured data names the store', () => {
  const data = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(pages.get('index.php'))[1]);
  assert.equal(data['@graph'].find((node) => node['@type'] === 'MobileApplication').installUrl, site.release.playStoreUrl);
});
