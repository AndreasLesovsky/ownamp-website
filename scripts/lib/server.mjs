// Everything the web server needs besides the pages: the contact form, PHPMailer, folders and .htaccess.
import fs from 'node:fs/promises';
import path from 'node:path';
import site from '../../site.config.mjs';
import { root, src } from './paths.mjs';
import { write, list } from './files.mjs';

const mailer = path.join(root, 'vendor/phpmailer/phpmailer');

export async function writeServer({ texts, legal }) {
  const server = path.join(src, 'server');
  for (const file of await list(server)) await write(file, await fs.readFile(path.join(server, file)));
  for (const file of await list(path.join(src, 'static'))) await write(file, await fs.readFile(path.join(src, 'static', file)));

  // The form's messages come from the same texts as the page.
  const contact = Object.fromEntries(Object.entries(texts).map(([code, { home: { contact: c } }]) =>
    [code, { success: c.success, failure: c.failure.replace('{email}', legal.email), invalid: c.invalid, errors: c.errors }]));
  const data = { default_subject: site.release.status === 'beta' ? 'beta' : '', languages: contact };
  await write('app/texts.php', `<?php\n\n// Written by the build from src/content.\nreturn json_decode(<<<'JSON'\n${JSON.stringify(data, null, 2)}\nJSON, true, 512, JSON_THROW_ON_ERROR);\n`);

  try {
    for (const name of ['PHPMailer', 'SMTP', 'Exception']) await write(`app/phpmailer/${name}.php`, await fs.readFile(path.join(mailer, 'src', `${name}.php`)));
    await write('app/phpmailer/LICENSE', await fs.readFile(path.join(mailer, 'LICENSE')));
  } catch {
    throw new Error('PHPMailer is missing. Run "composer install" once.');
  }
}

// The visualizer preset Blue Planet is made with pictures in the public domain; the star map asks for this line.
const pictures = `The visualizer preset Blue Planet shows pictures by NASA: Blue Marble: Next Generation (NASA Earth Observatory, Reto Stöckli)
and Black Marble 2016 (NASA Earth Observatory, Joshua Stevens, with Suomi NPP VIIRS data from Miguel Román, NASA GSFC),
in front of a star map by NASA/Goddard Space Flight Center Scientific Visualization Studio. Gaia DR2: ESA/Gaia/DPAC.
NASA does not endorse this website or OwnAmp.`;

/** One text file with the licences of everything the website is built from. */
export async function writeLicenses() {
  const parts = [
    ['Bootstrap', 'node_modules/bootstrap/LICENSE'],
    ['three.js', 'node_modules/three/LICENSE'],
    ['Lucide', 'node_modules/lucide-static/LICENSE'],
    ['PHPMailer', 'vendor/phpmailer/phpmailer/LICENSE'],
    ['Archivo (font, subset)', 'src/fonts/licenses/Archivo-OFL.txt'],
    ['DSEG (font)', 'src/fonts/licenses/DSEG-OFL.txt'],
    ['Roboto (font, subset)', 'src/fonts/licenses/Roboto-OFL.txt'],
  ];
  const texts = await Promise.all(parts.map(async ([name, file]) => `${name}\n${'='.repeat(name.length)}\n\n${(await fs.readFile(path.join(root, file), 'utf8')).trim()}\n`));
  await write('licenses.txt', `Open-source software and fonts on this website\n\nGSAP is used under the GSAP Standard License: https://gsap.com/standard-license/\n\n${pictures}\n\n\n${texts.join('\n\n')}`);
}
