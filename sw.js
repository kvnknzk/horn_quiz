/**
 * Service Worker for horn_quiz offline PWA support.
 * Bump CACHE_VERSION whenever any app file, font, icon, or audio asset changes.
 */

const CACHE_VERSION = 'horn-quiz-v6';

// Note: Omit './index.html' because Cloudflare Workers Static Assets 307-redirects
// /index.html -> /, which triggers the !response.redirected guard and aborts install.
// './' caches the canonical root HTML document directly.
const PRECACHE_ASSETS = [
  './',
  './manifest.webmanifest',
  './css/styles.css',
  './js/app.js',
  './js/audio.js',
  './js/music.js',
  './js/quiz.js',
  './js/theme.js',
  './vendor/vexflow.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './assets/fonts/instrument-serif-italic-latin-ext.woff2',
  './assets/fonts/instrument-serif-italic-latin.woff2',
  './assets/fonts/instrument-serif-latin-ext.woff2',
  './assets/fonts/instrument-serif-latin.woff2',
  './assets/fonts/plus-jakarta-sans-latin-ext.woff2',
  './assets/fonts/plus-jakarta-sans-latin.woff2',
  // Horn samples (11 files)
  './assets/audio/horn/A1.mp3',
  './assets/audio/horn/A3.mp3',
  './assets/audio/horn/As2.mp3',
  './assets/audio/horn/C2.mp3',
  './assets/audio/horn/C4.mp3',
  './assets/audio/horn/D3.mp3',
  './assets/audio/horn/D5.mp3',
  './assets/audio/horn/Ds2.mp3',
  './assets/audio/horn/F3.mp3',
  './assets/audio/horn/F5.mp3',
  './assets/audio/horn/G2.mp3',
  // German vocal note clips (62 files)
  './assets/audio/voice/A2.mp3',
  './assets/audio/voice/A3.mp3',
  './assets/audio/voice/A4.mp3',
  './assets/audio/voice/Ais1.mp3',
  './assets/audio/voice/Ais2.mp3',
  './assets/audio/voice/Ais3.mp3',
  './assets/audio/voice/Ais4.mp3',
  './assets/audio/voice/As2.mp3',
  './assets/audio/voice/As3.mp3',
  './assets/audio/voice/As4.mp3',
  './assets/audio/voice/B1.mp3',
  './assets/audio/voice/B2.mp3',
  './assets/audio/voice/B3.mp3',
  './assets/audio/voice/B4.mp3',
  './assets/audio/voice/C2.mp3',
  './assets/audio/voice/C3.mp3',
  './assets/audio/voice/C4.mp3',
  './assets/audio/voice/C5.mp3',
  './assets/audio/voice/Cis2.mp3',
  './assets/audio/voice/Cis3.mp3',
  './assets/audio/voice/Cis4.mp3',
  './assets/audio/voice/Cis5.mp3',
  './assets/audio/voice/D2.mp3',
  './assets/audio/voice/D3.mp3',
  './assets/audio/voice/D4.mp3',
  './assets/audio/voice/D5.mp3',
  './assets/audio/voice/Des2.mp3',
  './assets/audio/voice/Des3.mp3',
  './assets/audio/voice/Des4.mp3',
  './assets/audio/voice/Des5.mp3',
  './assets/audio/voice/Dis2.mp3',
  './assets/audio/voice/Dis3.mp3',
  './assets/audio/voice/Dis4.mp3',
  './assets/audio/voice/Dis5.mp3',
  './assets/audio/voice/E2.mp3',
  './assets/audio/voice/E3.mp3',
  './assets/audio/voice/E4.mp3',
  './assets/audio/voice/E5.mp3',
  './assets/audio/voice/Es2.mp3',
  './assets/audio/voice/Es3.mp3',
  './assets/audio/voice/Es4.mp3',
  './assets/audio/voice/Es5.mp3',
  './assets/audio/voice/F2.mp3',
  './assets/audio/voice/F3.mp3',
  './assets/audio/voice/F4.mp3',
  './assets/audio/voice/F5.mp3',
  './assets/audio/voice/Fis2.mp3',
  './assets/audio/voice/Fis3.mp3',
  './assets/audio/voice/Fis4.mp3',
  './assets/audio/voice/G2.mp3',
  './assets/audio/voice/G3.mp3',
  './assets/audio/voice/G4.mp3',
  './assets/audio/voice/Ges2.mp3',
  './assets/audio/voice/Ges3.mp3',
  './assets/audio/voice/Ges4.mp3',
  './assets/audio/voice/Gis2.mp3',
  './assets/audio/voice/Gis3.mp3',
  './assets/audio/voice/Gis4.mp3',
  './assets/audio/voice/H1.mp3',
  './assets/audio/voice/H2.mp3',
  './assets/audio/voice/H3.mp3',
  './assets/audio/voice/H4.mp3',
];

// Standalone static HTML pages that Cloudflare Workers Static Assets serves
// without the .html extension (307-redirecting *.html -> extensionless).
// Precache via the canonical URL first (falling back to .html on local static
// servers) and store under both keys so either URL works offline.
const PRECACHE_HTML_PAGES = [
  {
    canonical: './fingering_charts/fingering-chart-f',
    html: './fingering_charts/fingering-chart-f.html',
  },
  {
    canonical: './fingering_charts/fingering-chart-eb',
    html: './fingering_charts/fingering-chart-eb.html',
  },
];

function isCacheableSameOriginResponse(response) {
  // Reject non-OK, cross-origin, and redirected responses (e.g., Cloudflare Access login redirects)
  return Boolean(
    response &&
      response.ok &&
      !response.redirected &&
      response.type === 'basic'
  );
}

async function fetchUncached(assetUrl) {
  const request = new Request(assetUrl, {
    credentials: 'same-origin',
    cache: 'reload',
  });
  return fetch(request);
}

async function precacheAssets() {
  const cache = await caches.open(CACHE_VERSION);
  await Promise.all([
    ...PRECACHE_ASSETS.map(async (assetUrl) => {
      const response = await fetchUncached(assetUrl);
      if (!isCacheableSameOriginResponse(response)) {
        throw new Error(`Precache rejected for ${assetUrl} (status=${response.status}, redirected=${response.redirected})`);
      }
      await cache.put(assetUrl, response);
    }),
    ...PRECACHE_HTML_PAGES.map(async ({ canonical, html }) => {
      let response = await fetchUncached(canonical);
      if (!isCacheableSameOriginResponse(response)) {
        response = await fetchUncached(html);
      }
      if (!isCacheableSameOriginResponse(response)) {
        throw new Error(`Precache rejected for ${canonical} / ${html} (status=${response.status}, redirected=${response.redirected})`);
      }
      await Promise.all([
        cache.put(canonical, response.clone()),
        cache.put(html, response),
      ]);
    }),
  ]);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    precacheAssets().then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_VERSION)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/robots.txt')) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_VERSION);
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) {
        return cached;
      }

      try {
        const networkResponse = await fetch(request);
        if (isCacheableSameOriginResponse(networkResponse)) {
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      } catch (error) {
        if (request.mode === 'navigate') {
          const scopePath = new URL(self.registration.scope).pathname;
          const isAppRoot =
            url.pathname === scopePath ||
            url.pathname === `${scopePath}index.html`;
          if (isAppRoot) {
            const shellFallback =
              (await cache.match('./')) || (await cache.match('./index.html'));
            if (shellFallback) {
              return shellFallback;
            }
          }
        }
        throw error;
      }
    })()
  );
});
