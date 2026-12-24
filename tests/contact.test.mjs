// The contact form end to end: the built site on PHP's own server, mails written to a folder.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
const port = 8900 + (process.pid % 90);
const origin = `http://127.0.0.1:${port}`;
let site;
let server;

before(async () => {
  site = await fs.mkdtemp(path.join(os.tmpdir(), 'ownamp-form-'));
  for (const part of ['index.php', 'de', 'app', 'storage', 'config']) await fs.cp(path.join(dist, part), path.join(site, part), { recursive: true });
  await fs.mkdir(path.join(site, 'mails'));
  await fs.writeFile(path.join(site, 'config/mail.php'), `<?php return ['capture' => ${JSON.stringify(path.join(site, 'mails').replaceAll('\\', '/'))}];`);
  server = spawn(process.env.PHP ?? 'php', ['-d', 'extension=mbstring', '-d', 'display_errors=1', '-S', `127.0.0.1:${port}`, '-t', site], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    if (await fetch(origin).then((r) => r.ok, () => false)) return;
    await new Promise((resolve) => { setTimeout(resolve, 50); });
  }
  throw new Error('PHP did not start');
});

after(async () => {
  server.kill();
  await new Promise((resolve) => { server.once('exit', resolve); });
  await fs.rm(site, { recursive: true, force: true, maxRetries: 10 });
});

const mails = async () => Promise.all((await fs.readdir(path.join(site, 'mails'))).sort().map(async (file) => JSON.parse(await fs.readFile(path.join(site, 'mails', file), 'utf8'))));

/** A token as the server makes it, issued `age` seconds ago. */
async function token(age = 10) {
  const key = /'([a-f0-9]{64})'/.exec(await fs.readFile(path.join(site, 'storage/key.php'), 'utf8'))[1];
  const body = `${Math.floor(Date.now() / 1000) - age}.${randomBytes(12).toString('hex')}`;
  return `${body}.${createHmac('sha256', key).update(body).digest('hex')}`;
}

async function post(fields, { json = true, url = '/' } = {}) {
  const response = await fetch(origin + url, { method: 'POST', body: new URLSearchParams(fields), headers: json ? { Accept: 'application/json' } : {} });
  return { status: response.status, headers: response.headers, body: json ? await response.json() : await response.text() };
}

const beta = { subject: 'beta', name: 'Ada', email: 'ada@example.com', google: 'ada@gmail.com', devices: 'Pixel 9', message: '', website: '', language: 'en' };

test('the page chooses the subject from its address', async () => {
  const page = await (await fetch(`${origin}/?subject=question`)).text();
  assert.match(page, /<option value="question" selected>/);
  assert.match(page, /name="token" value="\d{10}\.[a-f0-9]{24}\.[a-f0-9]{64}"/);
});

test('wrong input is answered field by field, nothing is sent', async () => {
  const { status, body } = await post({ ...beta, subject: 'question', email: 'nobody', message: 'short', token: await token() });
  assert.equal(status, 422);
  assert.deepEqual(body.errors, { email: 'email', message: 'minlength' });
  assert.equal((await mails()).length, 0);
});

test('an application for the test arrives as a mail', async () => {
  const { status, body, headers } = await post({ ...beta, token: await token() });
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(headers.get('cache-control'), 'no-store');
  const [mail] = await mails();
  assert.equal(mail.subject, '[OwnAmp] Beta test: Ada');
  assert.equal(mail.reply_to, 'ada@example.com');
  assert.match(mail.text, /Google: {3}ada@gmail\.com\nDevices: {2}Pixel 9/);
});

test('a token counts once, not at once and not for ever; a new one helps', async () => {
  const used = await token();
  assert.equal((await post({ ...beta, token: used })).status, 200);
  const again = await post({ ...beta, token: used });
  assert.equal(again.status, 409);
  assert.match(again.body.token, /^\d{10}\./);
  assert.equal((await post({ ...beta, token: await token(0) })).status, 409);
  assert.equal((await post({ ...beta, token: await token(7 * 3600) })).status, 409);
});

test('forged tokens and a filled trap send nothing and do not claim success', async () => {
  const count = (await mails()).length;
  assert.equal((await post({ ...beta, token: `${await token()}`.replace(/.$/, 'g') })).status, 503);
  assert.equal((await post({ ...beta, token: (await token()).replace(/^\d/, '9') })).status, 503);
  assert.equal((await post({ ...beta, website: 'https://spam.example', token: await token() })).status, 503);
  assert.equal((await mails()).length, count);
});

test('names cannot break out of the mail header or the page', async () => {
  await post({ ...beta, name: 'Eve\r\nBcc: all@example.com', token: await token() });
  assert.equal((await mails()).at(-1).subject, '[OwnAmp] Beta test: Eve Bcc: all@example.com');
  const { status, body } = await post({ ...beta, name: '"><script>alert(1)</script>', email: '', token: await token() }, { json: false });
  assert.equal(status, 422);
  assert.ok(!body.includes('<script>alert(1)'));
  assert.match(body, /value="&quot;&gt;&lt;script&gt;/);
});

test('without a script the page itself answers, in its own language', async () => {
  const wrong = await post({ ...beta, email: '', language: 'de', token: await token() }, { json: false, url: '/de/' });
  assert.equal(wrong.status, 422);
  assert.match(wrong.body, /<html lang="de"/);
  assert.match(wrong.body, /id="contact-email"[^>]*aria-invalid="true"/);
  assert.match(wrong.body, /id="contact-email-error">[^<]+</);
  const right = await post({ ...beta, language: 'de', token: await token() }, { json: false, url: '/de/' });
  assert.equal(right.status, 200);
  assert.match(right.body, /data-form-status>[^<]+</);
});

test('without a place for its key the page is complete and the form says no', async () => {
  const other = port + 100;
  const second = spawn(process.env.PHP ?? 'php', ['-d', 'extension=mbstring', '-S', `127.0.0.1:${other}`, '-t', site], { stdio: 'ignore', env: { ...process.env, OWNAMP_STORAGE: path.join(site, 'missing') } });
  try {
    for (let i = 0; i < 100 && !(await fetch(`http://127.0.0.1:${other}`).then((r) => r.ok, () => false)); i++) await new Promise((resolve) => { setTimeout(resolve, 50); });
    assert.match(await (await fetch(`http://127.0.0.1:${other}/`)).text(), /name="token" value=""[\s\S]*<\/footer>[\s\S]*<\/html>\s*$/);
    const response = await fetch(`http://127.0.0.1:${other}/`, { method: 'POST', body: new URLSearchParams({ ...beta, token: await token() }), headers: { Accept: 'application/json' } });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).ok, false);
  } finally {
    second.kill();
    await new Promise((resolve) => { second.once('exit', resolve); });
  }
});
