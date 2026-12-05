'use strict';

const CACHE_NAME = 'fastaid-static-v1';
const STATIC_ASSETS = [
  '/fastaid/assets/css/style.css',
  '/fastaid/assets/css/legacy.css',
  '/fastaid/assets/js/main.js',
  '/fastaid/assets/js/api.js',
  '/fastaid/assets/js/auth-guard.js',
  '/fastaid/assets/icons.svg',
  '/fastaid/assets/images/about-care.svg'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(STATIC_ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('fastaid-static-') && key !== CACHE_NAME).map(key => caches.delete(key))
  )));
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith('/fastaid/assets/')) return;
  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
    }
    return response;
  })));
});
