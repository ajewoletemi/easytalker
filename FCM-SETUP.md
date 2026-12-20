# Firebase Cloud Messaging setup (Easy Talkers)

## 1. Firebase Console
1. Open [Firebase Console](https://console.firebase.google.com/) → project **easy-talkers**
2. **Project settings** → **Cloud Messaging**
3. Under **Web Push certificates**, generate a key pair
4. Copy the **Key pair** (VAPID key)

## 2. Put the VAPID key in the app
After login, in the browser console on your site:

```js
setFcmVapidKey("PASTE_YOUR_VAPID_KEY_HERE")
```

Or Settings → Notifications → **Enable push notifications (FCM)** (after the key is set).

## 3. Host the service worker
Upload `firebase-messaging-sw.js` to your **site root** (same folder as `index.html`), so it is available at:

`https://easytalker.onrender.com/firebase-messaging-sw.js`

## 4. Authorized domains
Firebase Console → Authentication → Settings → Authorized domains  
Add: `easytalker.onrender.com`

Cloud Messaging does not need extra domain for web beyond HTTPS.

## 5. Deploy the Cloud Function (sends push on new messages)
On your machine with Firebase CLI:

```bash
npm i -g firebase-tools
firebase login
firebase use easy-talkers
cd functions
npm install
cd ..
firebase deploy --only functions
```

This deploys `onMessageCreated`, which:
- Runs when a document is added to `messages`
- Loads recipients’ `fcmTokens` from `users/{uid}`
- Sends a Web push via FCM
- Skips muted/blocked users when those fields exist

## 6. Firestore fields used
On `users/{uid}`:
- `fcmTokens: string[]` — device tokens
- `blocked: string[]` — optional
- `mutedChats: string[]` — optional (also local mute still applies client-side)

## 7. Test
1. Login on device A → enable notifications → allow permission  
2. Login on device B → send a message to A  
3. With A in background or closed (after function deploy), A should get a system notification  

Without the Cloud Function, the app still shows **local** notifications when the tab is open in the background.
