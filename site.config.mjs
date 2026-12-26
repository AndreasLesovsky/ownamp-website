// Central configuration of the website: every fact that may change later lives here.

export default {
  origin: 'https://own-amp.app',
  name: 'OwnAmp',

  // THE RELEASE SWITCH. Change `status`, run `npm run build`, upload dist/.
  //   'beta'      before the release: calls to action lead to the contact form with the beta test preselected
  //   'released'  on Google Play: badge, store links, availability texts and structured data follow
  // To look at the other state without changing this file: RELEASE_STATUS=released npm run build
  release: {
    status: process.env.RELEASE_STATUS ?? 'beta',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=app.ownamp',
    // Set in the Play Console first. null keeps every text and the structured data free of a figure.
    // Example: { amount: 4.99, currency: 'EUR' }
    price: null,
  },

  app: {
    id: 'app.ownamp',
    version: '1.7.3',
    watchVersion: '1.4.1',
    minAndroid: 13,
    minWearOs: '5.1',
    presets: 31,
  },

  // The first language is the default one and lives at the root. A new language needs an entry here,
  // the folder src/content/<code>/ and the slugs in src/pages.mjs; the build names every missing text.
  languages: [
    { code: 'en', path: '', label: 'English', short: 'EN', ogLocale: 'en_US' },
    { code: 'de', path: 'de', label: 'Deutsch', short: 'DE', ogLocale: 'de_AT' },
  ],
};
