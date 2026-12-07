const { existsSync } = require('node:fs');
const { isAbsolute } = require('node:path');

function checkRelease(env, android = false) {
  const profile = env.EXPO_PUBLIC_APP_ENV;
  if (profile === 'preview') return;
  if (profile !== 'production') throw Error('Set EXPO_PUBLIC_APP_ENV to preview or production for a release build.');
  if (env.EXPO_PUBLIC_DATA_SOURCE !== 'api' || env.ALLOW_HTTP_DEMO === 'true')
    throw Error('Production requires EXPO_PUBLIC_DATA_SOURCE=api and HTTPS-only networking.');
  if (!env.EXPO_PUBLIC_FIREBASE_API_KEY || !env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || env.EXPO_PUBLIC_FIREBASE_PROJECT_ID.startsWith('demo-') || env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL)
    throw Error('Production requires the cloud Firebase project and public app key without emulator overrides.');
  const url = new URL(env.EXPO_PUBLIC_API_URL || '');
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.search ||
      !host.includes('.') || /(?:^|\.)(?:localhost|local|internal|test|invalid)$/.test(host) ||
      /^(?:127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host))
    throw Error('Set EXPO_PUBLIC_API_URL to the deployed HTTPS backend.');
  if (android && (!['DICHUNG_KEYSTORE','DICHUNG_STORE_PASSWORD','DICHUNG_KEY_ALIAS','DICHUNG_KEY_PASSWORD'].every(k => env[k]) ||
      !isAbsolute(env.DICHUNG_KEYSTORE) || !existsSync(env.DICHUNG_KEYSTORE)))
    throw Error('Configure the distribution keystore and its signing variables outside Git.');
}
module.exports = { checkRelease };
if (require.main === module) checkRelease(process.env, true);
