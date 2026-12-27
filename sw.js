// Service Worker - 宝塚チケット管理アプリ
const CACHE_NAME = 'takarazuka-ticket-v1';
const ASSETS = [
  './',
  './index.html',
  './src/css/style.css',
  './src/js/db.js',
  './src/js/parser.js',
  './src/js/notify.js',
  './src/js/ui.js',
  './src/js/app.js'
];

// インストール時にキャッシュ
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

// 古いキャッシュを削除
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// キャッシュ優先で応答
self.addEventListener('fetch', event => {
  event.respondWith(
    caches.match(event.request).then(cached => cached || fetch(event.request))
  );
});

// プッシュ通知の受信
self.addEventListener('push', event => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(data.title || '宝塚チケット管理', {
      body: data.body || '',
      icon: './src/icons/icon-192.png',
      badge: './src/icons/icon-192.png',
      data: { url: data.url || './' }
    })
  );
});

// メインスレッドからの通知表示要求
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SHOW_NOTIFICATION') {
    const { title, body, url } = event.data;
    self.registration.showNotification(title, {
      body,
      icon: './src/icons/icon-192.png',
      badge: './src/icons/icon-192.png',
      data: { url: url || './' }
    });
  }
});

// 通知タップ時にアプリを開く
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window' }).then(list => {
      if (list.length > 0) return list[0].focus();
      return clients.openWindow(event.notification.data.url);
    })
  );
});
