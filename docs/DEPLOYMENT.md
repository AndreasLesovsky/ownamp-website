# Deployment

The content of `dist/` is the website. It runs on any web space with Apache 2.4 and PHP 8.2; nothing has to be installed there.

## Before the first upload

1. Copy `config/legal.example.json` to `config/legal.json` and fill it in. Name, address and mail address appear in the imprint and in the privacy policy. The file is not part of the repository.
2. `npm run build`, then `npm test`.
3. Set up the certificate for `own-amp.app` and `www.own-amp.app`. The site redirects every request to `https://own-amp.app`, so without a certificate nobody gets in.
4. Set PHP to version 8.2 or later.

## Upload with FileZilla

1. Upload the **content** of `dist/` into the document root of the domain, hidden files such as `.htaccess` included (Server > Force showing hidden files).
2. Copy `src/server/config/mail.example.php` to `config/mail.php` in the project, enter the mail account and upload this one file into the folder `config/` on the server. Git ignores it, and `dist/` never contains it, so an update never overwrites it. Do not keep it in `dist/`: every build empties that folder. At Hetzner the host is `mail.your-server.de`, port 587. Messages should go to the address in the imprint, because the privacy policy describes that mailbox.
3. The folder `storage/` must be writable for PHP. The form keeps its key and the used form tokens there, no messages. If it is not, the page still works, but the form refuses every message and PHP's error log says why.
4. Send yourself a message through the form, in both languages.

For an update build again and upload `dist/` over the old files. All files in `assets/` carry a hash in their name: upload `assets/` first and the pages last, then no visitor meets a page whose files are still missing. Old files in `assets/` may stay for some days and be deleted later.

## Check on the server

| Address | Expected |
| --- | --- |
| `http://www.own-amp.app/guides/` | redirect to `https://own-amp.app/guides/` |
| `https://own-amp.app/index.php` | redirect to `/` |
| `https://own-amp.app/config/mail.php` | 403 |
| `https://own-amp.app/storage/key.php` | 403 |
| `https://own-amp.app/nothing` | the 404 page, status 404 |
| `https://own-amp.app/de/nothing` | the German 404 page |

The privacy policy makes promises that belong to the web space. They have to be true there:

- The server's log is kept for the number of days in `config/legal.json` (`logDays`).
- No statistics tool such as AWStats reads the log.
- A data processing agreement with the host is in place.

## Release on Google Play

`release.status` in `site.config.mjs` is the only switch.

1. Set `status: 'released'` and check `playStoreUrl`.
2. Optional: `price: { amount: 4.99, currency: 'EUR' }`. It appears in the structured data. Use the figure of the Play Console.
3. Optional: Google's badge. Download it from the [Google Play badge generator](https://play.google.com/intl/en_us/badges/) as SVG and save it as `src/files/google-play-en.svg` and `src/files/google-play-de.svg`. Without these files the button carries the text "Get it on Google Play". Google allows the badge only for apps that are available.
4. Build, test, upload.

The switch changes the calls to action, the availability texts on all pages and in the guides, the subjects of the contact form, and the structured data. To look at the other state without changing the file:

```powershell
$env:RELEASE_STATUS = 'released'; npm run build; Remove-Item Env:RELEASE_STATUS
```

```sh
RELEASE_STATUS=released npm run build
```

Afterwards tell search engines: submit `https://own-amp.app/sitemap.xml` in the Google Search Console and in the Bing Webmaster Tools. For AI assistants the build writes the same pages with the facts about the app into `llms.txt`; there is nothing to submit.
