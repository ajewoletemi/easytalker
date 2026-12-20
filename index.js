/**
 * Easy Talkers — send FCM when a message is created.
 * Deploy: cd functions && npm i && firebase deploy --only functions
 */
const functions = require("firebase-functions");
const admin = require("firebase-admin");
admin.initializeApp();

exports.onMessageCreated = functions.firestore
  .document("messages/{messageId}")
  .onCreate(async (snap, context) => {
    const msg = snap.data() || {};
    if (!msg.from) return null;
    // Skip pure system noise if needed
    const from = msg.from;
    const text =
      msg.type === "image" ? "📷 Photo" :
      msg.type === "audio" ? "🎤 Voice message" :
      msg.type === "file" ? "📎 File" :
      msg.type === "call" ? (msg.text || "Call update") :
      (msg.text || "New message");

    // Resolve recipients
    let recipientUids = [];
    if (msg.groupId) {
      const g = await admin.firestore().collection("groups").doc(msg.groupId).get();
      const members = (g.exists && g.data().members) || msg.participants || [];
      recipientUids = members.filter((u) => u && u !== from);
    } else {
      const others = (msg.participants || []).filter((u) => u && u !== from);
      if (msg.to && msg.to !== from) others.push(msg.to);
      recipientUids = Array.from(new Set(others));
    }
    if (!recipientUids.length) return null;

    // Sender name
    let senderName = "Someone";
    try {
      const su = await admin.firestore().collection("users").doc(from).get();
      if (su.exists) senderName = su.data().name || senderName;
    } catch (_) {}

    // Collect tokens
    const tokens = [];
    for (const uid of recipientUids) {
      try {
        const u = await admin.firestore().collection("users").doc(uid).get();
        if (!u.exists) continue;
        const data = u.data() || {};
        // honor mute if stored on user.mutedChats
        const muteKey = msg.groupId ? ("g_" + msg.groupId) : from;
        if (Array.isArray(data.mutedChats) && data.mutedChats.indexOf(muteKey) >= 0) continue;
        if (Array.isArray(data.blocked) && data.blocked.indexOf(from) >= 0) continue;
        const t = data.fcmTokens || data.fcmToken || [];
        if (typeof t === "string" && t) tokens.push(t);
        else if (Array.isArray(t)) t.forEach((x) => x && tokens.push(x));
      } catch (_) {}
    }
    const unique = Array.from(new Set(tokens));
    if (!unique.length) {
      console.log("No FCM tokens for recipients", recipientUids);
      return null;
    }

    const payload = {
      tokens: unique,
      notification: {
        title: senderName,
        body: String(text).slice(0, 120)
      },
      data: {
        title: senderName,
        body: String(text).slice(0, 120),
        chatUid: msg.groupId ? "" : from,
        groupId: msg.groupId || "",
        messageId: context.params.messageId,
        url: "/"
      },
      webpush: {
        fcmOptions: { link: "/" },
        notification: {
          title: senderName,
          body: String(text).slice(0, 120),
          tag: msg.groupId ? ("g-" + msg.groupId) : ("u-" + from)
        }
      }
    };

    const res = await admin.messaging().sendEachForMulticast(payload);
    console.log("FCM sent", res.successCount, "ok,", res.failureCount, "fail");

    // prune invalid tokens
    const invalid = [];
    res.responses.forEach((r, i) => {
      if (!r.success) {
        const code = r.error && r.error.code;
        if (code === "messaging/registration-token-not-registered" ||
            code === "messaging/invalid-registration-token") {
          invalid.push(unique[i]);
        }
      }
    });
    if (invalid.length) {
      for (const uid of recipientUids) {
        const ref = admin.firestore().collection("users").doc(uid);
        await admin.firestore().runTransaction(async (tx) => {
          const s = await tx.get(ref);
          if (!s.exists) return;
          const cur = s.data().fcmTokens || [];
          if (!Array.isArray(cur)) return;
          const next = cur.filter((t) => invalid.indexOf(t) < 0);
          if (next.length !== cur.length) tx.update(ref, { fcmTokens: next });
        });
      }
    }
    return null;
  });
