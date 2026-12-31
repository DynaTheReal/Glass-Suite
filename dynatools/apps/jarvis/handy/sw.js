// Zeigt die Mitteilungen von Jarvis, auch wenn die App zu ist.
self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => { let d = {}; try { d = e.data.json(); } catch {} e.waitUntil(self.registration.showNotification(d.titel || 'Jarvis', { body: d.text || 'Schau mal rein', icon: 'icon-512.png', badge: 'icon-180.png', tag: d.id || 'jarvis' })); });
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => l.length ? l[0].focus() : self.clients.openWindow('./'))); });
