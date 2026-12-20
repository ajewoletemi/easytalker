/* Easy Talkers — Firebase Cloud Messaging service worker */
/* Must be served from the same origin root (e.g. /firebase-messaging-sw.js) */

importScripts('https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.23.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyAChqhvE2euGLd7ByhAo_nGFZdItIkKZqM",
  authDomain: "easy-talkers.firebaseapp.com",
  projectId: "easy-talkers",
  storageBucket: "easy-talkers.firebasestorage.app",
  messagingSenderId: "533433245977",
  appId: "1:533433245977:web:82ffe12e9296d116a3e588"
});

var messaging = firebase.messaging();

messaging.onBackgroundMessage(function (payload) {
  var data = (payload && payload.data) || {};
  var title = (payload.notification && payload.notification.title) || data.title || "Easy Talkers";
  var body = (payload.notification && payload.notification.body) || data.body || "New message";
  var options = {
    body: body,
    icon: data.icon || "/favicon.ico",
    badge: data.icon || "/favicon.ico",
    tag: data.tag || "easytalker",
    data: {
      url: data.url || "/",
      chatUid: data.chatUid || "",
      groupId: data.groupId || ""
    },
    vibrate: [120, 80, 120]
  };
  self.registration.showNotification(title, options);
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (c.url && "focus" in c) {
          c.postMessage({ type: "ET_NOTIFICATION_CLICK", data: event.notification.data || {} });
          return c.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(url);
    })
  );
});
