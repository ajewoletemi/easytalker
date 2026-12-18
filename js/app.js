/* ============================================================
   Easy Talkers — Classy Dark Rebuild
   Firebase Auth + Firestore · Compact UI · Group add-members
   Browser Back blocked · In-app navigation only
   ============================================================ */

const firebaseConfig = {
  apiKey: "AIzaSyAChqhvE2euGLd7ByhAo_nGFZdItIkKZqM",
  authDomain: "easy-talkers.firebaseapp.com",
  projectId: "easy-talkers",
  storageBucket: "easy-talkers.firebasestorage.app",
  messagingSenderId: "533433245977",
  appId: "1:533433245977:web:82ffe12e9296d116a3e588"
};

let auth = null, db = null, storage = null;
try {
  firebase.initializeApp(firebaseConfig);
  auth = firebase.auth();
  db = firebase.firestore();
  storage = firebase.storage();
  db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
} catch (e) {
  console.error("Firebase init error", e);
}

/* ---------- State ---------- */
let me = null;
let allUsers = [];
let groups = [];
let chattingWith = null;
let chattingGroup = null;
let unsubUsers = null, unsubGroups = null, unsubChat = null, unsubInbox = null;
let unreadMap = {};
let recentChats = {};
let favorites = new Set();
let currentTab = "chats";
let chatFilter = "all";
let mediaRecorder = null, audioChunks = [], isRecording = false;
let pendingAddMembers = new Set();
let currentGroupForAdd = null;
let _seen = new Set();

try { unreadMap = JSON.parse(localStorage.getItem("et_unread") || "{}"); } catch (_) {}
try { recentChats = JSON.parse(localStorage.getItem("et_recent") || "{}"); } catch (_) {}
try { favorites = new Set(JSON.parse(localStorage.getItem("et_favorites") || "[]")); } catch (_) {}

/* ---------- Helpers ---------- */
function showToast(m) {
  const t = document.getElementById("toast");
  t.textContent = m;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 2600);
}

function escapeHtml(s) {
  if (!s) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function timeAgo(ts) {
  if (!ts) return "";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  const diff = (Date.now() - d) / 1000;
  if (diff < 60) return "now";
  if (diff < 3600) return Math.floor(diff / 60) + "m";
  if (diff < 86400) return Math.floor(diff / 3600) + "h";
  if (diff < 604800) return d.toLocaleDateString(undefined, { weekday: "short" });
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function formatTime(ts) {
  if (!ts) return "";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function initials(name) {
  if (!name) return "?";
  const p = name.trim().split(/\s+/);
  return ((p[0][0] || "") + (p[1] ? p[1][0] : "")).toUpperCase() || "?";
}

function avatarHtml(u, size = "") {
  const cls = "avatar " + size;
  if (u && u.photoURL) {
    return `<div class="${cls}"><img src="${escapeHtml(u.photoURL)}" alt=""></div>`;
  }
  const n = (u && (u.name || u.displayName)) || "?";
  return `<div class="${cls}">${escapeHtml(initials(n))}</div>`;
}

function autoResize(el) {
  el.style.height = "auto";
  el.style.height = Math.min(el.scrollHeight, 100) + "px";
  const has = el.value.trim().length > 0;
  document.getElementById("sendBtn").classList.toggle("hidden", !has);
  document.getElementById("micBtn").classList.toggle("hidden", has);
}

function handleKey(e) {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
}

/* ---------- Browser Back lock ---------- */
(function lockBrowserBack() {
  history.pushState({ et: 1 }, "", location.href);
  window.addEventListener("popstate", function (e) {
    history.pushState({ et: 1 }, "", location.href);
    // Close any open overlays first
    if (document.getElementById("addMembersModal").classList.contains("open")) {
      closeAddMembers();
      return;
    }
    if (document.getElementById("createGroupModal").classList.contains("open")) {
      closeCreateGroup();
      return;
    }
    if (document.getElementById("editProfileModal").classList.contains("open")) {
      closeEditProfile();
      return;
    }
    if (document.getElementById("newChatModal").classList.contains("open")) {
      closeNewChat();
      return;
    }
    if (document.getElementById("profileDrawer").classList.contains("open")) {
      closeDrawer();
      return;
    }
    if (document.getElementById("sideMenu").classList.contains("open")) {
      closeSideMenu();
      return;
    }
    // If chat is open on mobile, close it
    const right = document.getElementById("rightPanel");
    if (right.classList.contains("open") && window.innerWidth < 900) {
      closeChat();
      return;
    }
    // Otherwise stay on current tab — do nothing
  });
})();

/* ---------- Auth UI ---------- */
function showLogin() {
  document.getElementById("loginForm").classList.remove("hidden");
  document.getElementById("signupForm").classList.add("hidden");
  document.getElementById("authTitle").textContent = "Welcome Back";
  document.getElementById("authSub").textContent = "Sign in to start chatting";
}

function showSignup() {
  document.getElementById("loginForm").classList.add("hidden");
  document.getElementById("signupForm").classList.remove("hidden");
  document.getElementById("authTitle").textContent = "Create Account";
  document.getElementById("authSub").textContent = "Join Easy Talkers";
}

async function doLogin() {
  const email = document.getElementById("loginEmail").value.trim();
  const pass = document.getElementById("loginPass").value;
  const msg = document.getElementById("loginMsg");
  msg.textContent = "";
  if (!email || !pass) { msg.textContent = "Enter email and password"; return; }
  try {
    await auth.signInWithEmailAndPassword(email, pass);
  } catch (e) {
    msg.textContent = (e.message || "").replace("Firebase: ", "").replace(/\(auth\/.*\)/, "");
  }
}

async function doRegister() {
  const name = document.getElementById("signupName").value.trim();
  const email = document.getElementById("signupEmail").value.trim();
  const pass = document.getElementById("signupPass").value;
  const msg = document.getElementById("signupMsg");
  msg.textContent = "";
  if (!name || !email || !pass) { msg.textContent = "All fields required"; return; }
  if (pass.length < 6) { msg.textContent = "Password must be at least 6 characters"; return; }
  try {
    const cred = await auth.createUserWithEmailAndPassword(email, pass);
    await cred.user.updateProfile({ displayName: name });
    await db.collection("users").doc(cred.user.uid).set({
      uid: cred.user.uid,
      name,
      email,
      photoURL: "",
      about: "Hey there! I am using Easy Talkers",
      username: "",
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      lastSeen: firebase.firestore.FieldValue.serverTimestamp(),
      online: true
    }, { merge: true });
  } catch (e) {
    msg.textContent = (e.message || "").replace("Firebase: ", "").replace(/\(auth\/.*\)/, "");
  }
}

function logout() {
  [unsubUsers, unsubGroups, unsubChat, unsubInbox].forEach(fn => { if (fn) try { fn(); } catch (_) {} });
  auth.signOut();
  closeSideMenu();
  closeDrawer();
  closeChat();
}

/* ---------- Presence ---------- */
async function upsertUser(user) {
  if (!user) return;
  const ref = db.collection("users").doc(user.uid);
  const snap = await ref.get();
  const data = {
    uid: user.uid,
    email: user.email || "",
    name: user.displayName || (user.email || "").split("@")[0] || "User",
    lastSeen: firebase.firestore.FieldValue.serverTimestamp(),
    online: true
  };
  if (!snap.exists) {
    data.photoURL = user.photoURL || "";
    data.about = "Hey there! I am using Easy Talkers";
    data.username = "";
    data.createdAt = firebase.firestore.FieldValue.serverTimestamp();
  }
  await ref.set(data, { merge: true });
}

function setOnline(status) {
  if (!me || !db) return;
  db.collection("users").doc(me.uid).set({
    online: status,
    lastSeen: firebase.firestore.FieldValue.serverTimestamp()
  }, { merge: true }).catch(() => {});
}

/* ---------- Listeners ---------- */
function startListeners() {
  unsubUsers = db.collection("users").onSnapshot(snap => {
    allUsers = [];
    snap.forEach(d => allUsers.push({ id: d.id, ...d.data() }));
    me = allUsers.find(u => u.uid === auth.currentUser?.uid) || me;
    renderCurrentTab();
    updateProfileUI();
  }, err => console.error(err));

  unsubGroups = db.collection("groups")
    .where("members", "array-contains", auth.currentUser.uid)
    .onSnapshot(snap => {
      groups = [];
      snap.forEach(d => groups.push({ id: d.id, ...d.data() }));
      renderCurrentTab();
    }, err => console.error(err));

  unsubInbox = db.collection("messages")
    .where("participants", "array-contains", auth.currentUser.uid)
    .onSnapshot(snap => {
      snap.forEach(d => {
        const m = d.data();
        let key = m.groupId ? "g_" + m.groupId : (m.from === me?.uid ? m.to : m.from);
        if (!key) return;
        const at = m.createdAt?.toMillis?.() || Date.now();
        const existing = recentChats[key];
        if (!existing || at >= (existing.lastAt || 0)) {
          recentChats[key] = {
            lastText: m.text || (m.type === "image" ? "📷 Photo" : m.type === "audio" ? "🎤 Voice" : m.type === "file" ? "📄 File" : ""),
            lastAt: at
          };
        }
        // Unread: only if not from me and not currently open
        const isOpen = (chattingWith && key === chattingWith.uid) || (chattingGroup && key === "g_" + chattingGroup.id);
        if (m.from !== me?.uid && !isOpen) {
          if (!unreadMap[key]) unreadMap[key] = { count: 0 };
          // simple bump if newer
          if (at > (unreadMap[key].lastAt || 0)) {
            unreadMap[key].count = (unreadMap[key].count || 0) + 1;
            unreadMap[key].lastAt = at;
            unreadMap[key].lastText = recentChats[key].lastText;
          }
        }
      });
      localStorage.setItem("et_recent", JSON.stringify(recentChats));
      localStorage.setItem("et_unread", JSON.stringify(unreadMap));
      updateUnreadBadge();
      if (currentTab === "chats") renderChatList();
    }, err => console.error("inbox", err));
}

/* ---------- Tabs ---------- */
function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll(".nav-item").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tab === tab);
  });
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
  const map = { chats: "viewChats", contacts: "viewContacts", settings: "viewSettings", profile: "viewProfile" };
  const el = document.getElementById(map[tab]);
  if (el) el.classList.add("active");

  const titles = { chats: "Chats", contacts: "Contacts", settings: "Settings", profile: "Profile" };
  document.getElementById("headerTitle").textContent = titles[tab] || "Easy Talkers";

  const filterBar = document.getElementById("filterBar");
  if (filterBar) filterBar.style.display = tab === "chats" ? "flex" : "none";

  const search = document.getElementById("searchInput");
  if (search) {
    search.placeholder = tab === "chats" ? "Search chats…" : tab === "contacts" ? "Search contacts…" : "Search…";
    search.value = "";
  }

  // Header actions visibility
  document.querySelectorAll(".header-actions .icon-btn").forEach(b => {
    b.style.display = (tab === "chats" || tab === "contacts") ? "flex" : "none";
  });

  renderCurrentTab();
}

function setChatFilter(f) {
  chatFilter = f;
  document.querySelectorAll(".filter-bar .chip").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.filter === f);
  });
  renderChatList();
}

function renderCurrentTab() {
  if (currentTab === "chats") renderChatList();
  else if (currentTab === "contacts") renderContactsList();
  else if (currentTab === "profile") updateProfileUI();
}

function updateUnreadBadge() {
  let total = 0;
  Object.values(unreadMap).forEach(v => { total += (v.count || 0); });
  const badge = document.getElementById("chatsBadge");
  if (badge) {
    if (total > 0) {
      badge.hidden = false;
      badge.textContent = total > 99 ? "99+" : total;
    } else {
      badge.hidden = true;
    }
  }
}

/* ---------- Chat List ---------- */
function renderChatList() {
  const list = document.getElementById("chatList");
  if (!list || !me) return;
  const q = (document.getElementById("searchInput")?.value || "").toLowerCase().trim();

  const items = [];

  // Direct chats from recent
  Object.keys(recentChats).forEach(key => {
    if (key.startsWith("g_")) return;
    const u = allUsers.find(x => x.uid === key);
    if (!u || u.uid === me.uid) return;
    const unread = unreadMap[key]?.count || 0;
    if (chatFilter === "unread" && unread === 0) return;
    if (chatFilter === "groups") return;
    if (chatFilter === "favorites" && !favorites.has(key)) return;
    if (q && !(u.name || "").toLowerCase().includes(q) && !(u.email || "").toLowerCase().includes(q)) return;
    items.push({
      type: "user",
      key,
      user: u,
      lastText: recentChats[key]?.lastText || "",
      lastAt: recentChats[key]?.lastAt || 0,
      unread
    });
  });

  // Groups
  groups.forEach(g => {
    const key = "g_" + g.id;
    const unread = unreadMap[key]?.count || 0;
    if (chatFilter === "unread" && unread === 0) return;
    if (chatFilter === "favorites" && !favorites.has(key)) return;
    if (q && !(g.name || "").toLowerCase().includes(q)) return;
    items.push({
      type: "group",
      key,
      group: g,
      lastText: recentChats[key]?.lastText || "Group",
      lastAt: recentChats[key]?.lastAt || (g.createdAt?.toMillis?.() || 0),
      unread
    });
  });

  // Also show users with no recent chat (when filter is all and no search limit)
  if (chatFilter === "all" && !q) {
    allUsers.forEach(u => {
      if (u.uid === me.uid) return;
      if (recentChats[u.uid]) return;
      items.push({
        type: "user",
        key: u.uid,
        user: u,
        lastText: u.about || "Tap to chat",
        lastAt: u.lastSeen?.toMillis?.() || 0,
        unread: 0
      });
    });
  }

  items.sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));

  if (!items.length) {
    list.innerHTML = `<div style="padding:40px 20px;text-align:center;color:var(--text-muted);font-size:13px">No conversations yet</div>`;
    return;
  }

  list.innerHTML = items.map(it => {
    if (it.type === "group") {
      const g = it.group;
      const members = (g.members || []).length;
      return `
        <div class="list-item" onclick="openGroupChat('${g.id}')">
          <div class="avatar">${escapeHtml(initials(g.name))}</div>
          <div class="meta">
            <div class="name-row">
              <span class="name">${escapeHtml(g.name || "Group")} <span class="group-badge">👥 ${members}</span></span>
              <span class="time">${timeAgo(it.lastAt)}</span>
            </div>
            <div class="preview">
              <span>${escapeHtml(it.lastText)}</span>
              ${it.unread ? `<span class="unread-badge">${it.unread}</span>` : ""}
            </div>
          </div>
        </div>`;
    }
    const u = it.user;
    return `
      <div class="list-item" onclick="openUserChat('${u.uid}')">
        ${avatarHtml(u)}
        ${u.online ? '<span class="online-dot"></span>' : ""}
        <div class="meta">
          <div class="name-row">
            <span class="name">${escapeHtml(u.name || "User")}</span>
            <span class="time">${timeAgo(it.lastAt)}</span>
          </div>
          <div class="preview">
            <span>${escapeHtml(it.lastText)}</span>
            ${it.unread ? `<span class="unread-badge">${it.unread}</span>` : ""}
          </div>
        </div>
      </div>`;
  }).join("");
}

/* ---------- Contacts ---------- */
function renderContactsList() {
  const list = document.getElementById("contactsList");
  if (!list || !me) return;
  const q = (document.getElementById("searchInput")?.value || "").toLowerCase().trim();

  let users = allUsers.filter(u => u.uid !== me.uid);
  if (q) users = users.filter(u => (u.name || "").toLowerCase().includes(q) || (u.email || "").toLowerCase().includes(q));

  users.sort((a, b) => {
    const ta = a.lastSeen?.toMillis?.() || 0;
    const tb = b.lastSeen?.toMillis?.() || 0;
    return tb - ta;
  });

  if (!users.length) {
    list.innerHTML = `<div style="padding:40px 20px;text-align:center;color:var(--text-muted);font-size:13px">No contacts found</div>`;
    return;
  }

  list.innerHTML = users.map(u => {
    const seen = u.online ? "online" : ("last seen " + timeAgo(u.lastSeen));
    return `
      <div class="list-item" onclick="openUserChat('${u.uid}')">
        ${avatarHtml(u)}
        ${u.online ? '<span class="online-dot"></span>' : ""}
        <div class="meta">
          <div class="name-row">
            <span class="name">${escapeHtml(u.name || "User")}</span>
          </div>
          <div class="preview">${escapeHtml(seen)}</div>
        </div>
      </div>`;
  }).join("");
}

/* ---------- Open chat ---------- */
function openUserChat(uid) {
  const u = allUsers.find(x => x.uid === uid);
  if (!u) return;
  chattingWith = u;
  chattingGroup = null;
  // Clear unread
  if (unreadMap[uid]) {
    unreadMap[uid].count = 0;
    localStorage.setItem("et_unread", JSON.stringify(unreadMap));
    updateUnreadBadge();
  }
  showChatUI(u.name || "User", u.online ? "online" : "last seen " + timeAgo(u.lastSeen), u);
  listenMessages(uid, null);
}

function openGroupChat(gid) {
  const g = groups.find(x => x.id === gid);
  if (!g) return;
  chattingGroup = g;
  chattingWith = null;
  const key = "g_" + gid;
  if (unreadMap[key]) {
    unreadMap[key].count = 0;
    localStorage.setItem("et_unread", JSON.stringify(unreadMap));
    updateUnreadBadge();
  }
  const count = (g.members || []).length;
  showChatUI(g.name || "Group", count + " members", null, g);
  listenMessages(null, gid);
}

function showChatUI(name, sub, user, group) {
  document.getElementById("emptyState").classList.add("hidden");
  const cv = document.getElementById("chatView");
  cv.classList.remove("hidden");
  document.getElementById("chatName").textContent = name;
  document.getElementById("chatSub").textContent = sub;
  const av = document.getElementById("chatAvatar");
  if (user && user.photoURL) {
    av.innerHTML = `<img src="${escapeHtml(user.photoURL)}" alt="">`;
  } else {
    av.textContent = initials(name);
  }
  const right = document.getElementById("rightPanel");
  right.classList.add("open");
  if (window.innerWidth < 900) {
    document.getElementById("leftPanel").style.display = "none";
  }
}

function closeChat() {
  chattingWith = null;
  chattingGroup = null;
  if (unsubChat) { unsubChat(); unsubChat = null; }
  document.getElementById("chatView").classList.add("hidden");
  document.getElementById("emptyState").classList.remove("hidden");
  document.getElementById("msgs").innerHTML = "";
  const right = document.getElementById("rightPanel");
  right.classList.remove("open");
  document.getElementById("leftPanel").style.display = "";
  renderCurrentTab();
}

/* ---------- Messages ---------- */
function listenMessages(uid, gid) {
  if (unsubChat) unsubChat();
  const msgsEl = document.getElementById("msgs");
  msgsEl.innerHTML = "";

  let query;
  if (gid) {
    query = db.collection("messages").where("groupId", "==", gid).orderBy("createdAt", "asc").limitToLast(80);
  } else {
    // Direct: participants contain both
    query = db.collection("messages")
      .where("participants", "array-contains", me.uid)
      .orderBy("createdAt", "asc")
      .limitToLast(100);
  }

  unsubChat = query.onSnapshot(snap => {
    const relevant = [];
    snap.forEach(d => {
      const m = { id: d.id, ...d.data() };
      if (gid) {
        if (m.groupId === gid) relevant.push(m);
      } else {
        if (!m.groupId && ((m.from === me.uid && m.to === uid) || (m.from === uid && m.to === me.uid))) {
          relevant.push(m);
        }
      }
    });
    renderMessages(relevant);
  }, err => {
    console.error("msg listen", err);
    // Fallback without orderBy if index missing
    if (gid) {
      unsubChat = db.collection("messages").where("groupId", "==", gid).onSnapshot(snap => {
        const arr = [];
        snap.forEach(d => arr.push({ id: d.id, ...d.data() }));
        arr.sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
        renderMessages(arr.slice(-80));
      });
    }
  });
}

function renderMessages(msgs) {
  const el = document.getElementById("msgs");
  let html = "";
  let lastDay = "";
  msgs.forEach(m => {
    const day = m.createdAt ? new Date(m.createdAt.toMillis ? m.createdAt.toMillis() : m.createdAt).toLocaleDateString() : "";
    if (day && day !== lastDay) {
      html += `<div class="msg-day">${escapeHtml(day)}</div>`;
      lastDay = day;
    }
    const mine = m.from === me?.uid;
    const sender = !mine && chattingGroup ? (allUsers.find(u => u.uid === m.from)?.name || "User") : "";
    let body = escapeHtml(m.text || "");
    if (m.type === "image" && m.url) body = `<img src="${escapeHtml(m.url)}" style="max-width:220px;border-radius:8px;display:block;margin-bottom:4px" alt="">` + body;
    if (m.type === "audio" && m.url) body = `<audio controls src="${escapeHtml(m.url)}" style="max-width:200px;height:32px"></audio>`;
    if (m.type === "file" && m.url) body = `<a href="${escapeHtml(m.url)}" target="_blank" rel="noopener">📄 ${escapeHtml(m.fileName || "File")}</a>`;
    html += `
      <div class="bubble ${mine ? "out" : "in"}">
        ${sender ? `<div class="sender">${escapeHtml(sender)}</div>` : ""}
        ${body}
        <span class="time">${formatTime(m.createdAt)}</span>
      </div>`;
  });
  el.innerHTML = html;
  el.scrollTop = el.scrollHeight;
}

async function sendMessage() {
  const input = document.getElementById("msgInput");
  const text = input.value.trim();
  if (!text || !me) return;
  input.value = "";
  autoResize(input);

  const payload = {
    from: me.uid,
    text,
    type: "text",
    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
    participants: []
  };

  if (chattingGroup) {
    payload.groupId = chattingGroup.id;
    payload.participants = chattingGroup.members || [me.uid];
  } else if (chattingWith) {
    payload.to = chattingWith.uid;
    payload.participants = [me.uid, chattingWith.uid].sort();
  } else return;

  try {
    await db.collection("messages").add(payload);
  } catch (e) {
    showToast("Failed to send");
    console.error(e);
  }
}

/* ---------- Attachments (basic) ---------- */
function toggleAttachMenu() {
  document.getElementById("attachMenu").classList.toggle("hidden");
  document.getElementById("emojiPanel").classList.add("hidden");
}

function closeAttachMenu() {
  document.getElementById("attachMenu").classList.add("hidden");
}

function pickAttachment(kind) {
  closeAttachMenu();
  if (kind === "gallery") document.getElementById("fileInput").click();
  else if (kind === "camera") document.getElementById("camInput").click();
  else if (kind === "document") document.getElementById("docInput").click();
}

async function handleFile(input) {
  const file = input.files?.[0];
  input.value = "";
  if (!file || !me || (!chattingWith && !chattingGroup)) return;
  showToast("Uploading…");
  try {
    const path = `uploads/${me.uid}/${Date.now()}_${file.name}`;
    const ref = storage.ref(path);
    await ref.put(file);
    const url = await ref.getDownloadURL();
    const isImg = file.type.startsWith("image/");
    const payload = {
      from: me.uid,
      text: "",
      type: isImg ? "image" : "file",
      url,
      fileName: file.name,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      participants: chattingGroup ? (chattingGroup.members || []) : [me.uid, chattingWith.uid].sort()
    };
    if (chattingGroup) payload.groupId = chattingGroup.id;
    else payload.to = chattingWith.uid;
    await db.collection("messages").add(payload);
    showToast("Sent");
  } catch (e) {
    console.error(e);
    showToast("Upload failed");
  }
}

/* ---------- Emoji (simple) ---------- */
const EMOJIS = "😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😝 😜 🤪 🤨 🧐 🤓 😎 🤩 🥳 😏 😒 😞 😔 😟 😕 🙁 ☹️ 😣 😖 😫 😩 🥺 😢 😭 😤 😠 😡 🤬 🤯 😳 🥵 🥶 😱 😨 😰 😥 😓 🤗 🤔 🤭 🤫 🤥 😶 😐 😑 😬 🙄 😯 😦 😲 🥱 😴 🤤 😪 😵 🤐 🥴 🤢 🤮 🤧 😷 🤒 🤕 🤑 🤠 😈 👿 👹 👺 🤡 💩 👻 💀 ☠️ 👽 👾 🤖 🎃 😺 😸 😹 😻 😼 😽 🙀 😿 😾 👋 🤚 🖐 ✋ 🖖 👌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 🖕 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 👐 🤲 🤝 🙏 💪 🦾 🦿 🦵 🦶 👂 🦻 👃 🧠 🦷 🦴 👀 👁 👅 👄 💋 💘 💝 💖 💗 💓 💞 💕 💟 ❣️ 💔 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🖤 🤍 💯 💢 💥 💫 💦 💨 🕳 💣 💬 👁‍🗨 🗨 🗯 💭 💤".split(" ");

function toggleEmoji() {
  const panel = document.getElementById("emojiPanel");
  panel.classList.toggle("hidden");
  closeAttachMenu();
  if (!panel.classList.contains("hidden") && !panel.dataset.ready) {
    const grid = document.getElementById("emojiGrid");
    grid.innerHTML = EMOJIS.map(e => `<button type="button" onclick="insertEmoji('${e}')">${e}</button>`).join("");
    panel.dataset.ready = "1";
  }
}

function insertEmoji(e) {
  const input = document.getElementById("msgInput");
  input.value += e;
  autoResize(input);
  input.focus();
}

/* ---------- Voice record (basic) ---------- */
async function toggleRecord() {
  if (isRecording) {
    mediaRecorder?.stop();
    isRecording = false;
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaRecorder = new MediaRecorder(stream);
    audioChunks = [];
    mediaRecorder.ondataavailable = e => audioChunks.push(e.data);
    mediaRecorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(audioChunks, { type: "audio/webm" });
      if (!me || (!chattingWith && !chattingGroup)) return;
      showToast("Sending voice…");
      try {
        const path = `voice/${me.uid}/${Date.now()}.webm`;
        const ref = storage.ref(path);
        await ref.put(blob);
        const url = await ref.getDownloadURL();
        const payload = {
          from: me.uid,
          text: "",
          type: "audio",
          url,
          createdAt: firebase.firestore.FieldValue.serverTimestamp(),
          participants: chattingGroup ? (chattingGroup.members || []) : [me.uid, chattingWith.uid].sort()
        };
        if (chattingGroup) payload.groupId = chattingGroup.id;
        else payload.to = chattingWith.uid;
        await db.collection("messages").add(payload);
      } catch (e) {
        showToast("Voice failed");
      }
    };
    mediaRecorder.start();
    isRecording = true;
    showToast("Recording… tap mic again to send");
  } catch (e) {
    showToast("Microphone permission needed");
  }
}

/* ---------- Profile / Drawer ---------- */
function updateProfileUI() {
  if (!me) return;
  const name = me.name || "User";
  document.getElementById("profileName").textContent = name;
  document.getElementById("profileStatus").textContent = me.online ? "online" : "last seen " + timeAgo(me.lastSeen);
  document.getElementById("profileAbout").textContent = me.about || "Hey there! I am using Easy Talkers";
  document.getElementById("profileUsername").textContent = me.username ? "@" + me.username : "—";
  document.getElementById("profilePhone").textContent = me.phone || "—";

  const av = document.getElementById("profileAvatar");
  if (me.photoURL) av.innerHTML = `<img src="${escapeHtml(me.photoURL)}" alt="">`;
  else av.textContent = initials(name);

  const navAv = document.getElementById("navProfileAvatar");
  if (navAv) {
    if (me.photoURL) navAv.innerHTML = `<img src="${escapeHtml(me.photoURL)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%" alt="">`;
    else navAv.textContent = initials(name).charAt(0);
  }

  document.getElementById("menuName").textContent = name;
  document.getElementById("menuEmail").textContent = me.email || "";
  const mav = document.getElementById("menuAvatar");
  if (me.photoURL) mav.innerHTML = `<img src="${escapeHtml(me.photoURL)}" alt="">`;
  else mav.textContent = initials(name);
}

function openChatProfile() {
  if (chattingGroup) openGroupProfile(chattingGroup);
  else if (chattingWith) openUserProfile(chattingWith);
}

function openUserProfile(u) {
  const body = document.getElementById("drawerBody");
  document.getElementById("drawerTitle").textContent = "Profile";
  body.innerHTML = `
    <div class="drawer-profile">
      ${avatarHtml(u, "huge")}
      <h3>${escapeHtml(u.name || "User")}</h3>
      <p class="sub">${u.online ? "online" : "last seen " + timeAgo(u.lastSeen)}</p>
      <p class="sub">${escapeHtml(u.about || "")}</p>
      <div class="drawer-actions">
        <button onclick="openUserChat('${u.uid}');closeDrawer()">💬 Message</button>
        <button onclick="startCall(false)">📞 Voice call</button>
        <button onclick="startCall(true)">📹 Video call</button>
      </div>
    </div>`;
  document.getElementById("profileDrawer").classList.add("open");
}

function openGroupProfile(g) {
  currentGroupForAdd = g;
  const members = (g.members || []).map(uid => allUsers.find(u => u.uid === uid)).filter(Boolean);
  const body = document.getElementById("drawerBody");
  document.getElementById("drawerTitle").textContent = "Group info";
  body.innerHTML = `
    <div class="drawer-profile">
      <div class="avatar huge">${escapeHtml(initials(g.name))}</div>
      <h3>${escapeHtml(g.name || "Group")}</h3>
      <p class="sub">${members.length} members</p>
      <div class="drawer-actions">
        <button onclick="openAddMembers()">➕ Add members</button>
        <button onclick="closeDrawer()">Close</button>
      </div>
      <div class="member-list">
        <h4>Members</h4>
        ${members.map(u => `
          <div class="list-item" style="padding:8px 0" onclick="openUserProfile(${JSON.stringify(u).replace(/"/g, '&quot;')})">
            ${avatarHtml(u, "small")}
            <div class="meta">
              <span class="name">${escapeHtml(u.name || "User")}</span>
              <span class="preview" style="font-size:11px">${u.uid === me?.uid ? "You" : (u.online ? "online" : "")}</span>
            </div>
          </div>`).join("")}
      </div>
    </div>`;
  document.getElementById("profileDrawer").classList.add("open");
}

function closeDrawer() {
  document.getElementById("profileDrawer").classList.remove("open");
}

/* ---------- Add members to group ---------- */
function openAddMembers() {
  if (!currentGroupForAdd) return;
  pendingAddMembers = new Set();
  const existing = new Set(currentGroupForAdd.members || []);
  const list = document.getElementById("addMemberList");
  const candidates = allUsers.filter(u => u.uid !== me.uid && !existing.has(u.uid));
  if (!candidates.length) {
    list.innerHTML = `<div style="padding:20px;text-align:center;color:var(--text-muted);font-size:13px">No more contacts to add</div>`;
  } else {
    list.innerHTML = candidates.map(u => `
      <label class="pick-item" data-uid="${u.uid}">
        <input type="checkbox" onchange="togglePendingMember('${u.uid}', this.checked)">
        ${avatarHtml(u, "small")}
        <span class="name">${escapeHtml(u.name || "User")}</span>
      </label>`).join("");
  }
  document.getElementById("addMembersModal").classList.add("open");
}

function togglePendingMember(uid, checked) {
  if (checked) pendingAddMembers.add(uid);
  else pendingAddMembers.delete(uid);
  document.querySelector(`.pick-item[data-uid="${uid}"]`)?.classList.toggle("selected", checked);
}

async function confirmAddMembers() {
  if (!currentGroupForAdd || pendingAddMembers.size === 0) {
    showToast("Select at least one contact");
    return;
  }
  const ids = Array.from(pendingAddMembers);
  try {
    await db.collection("groups").doc(currentGroupForAdd.id).update({
      members: firebase.firestore.FieldValue.arrayUnion(...ids)
    });
    showToast(`Added ${ids.length} member${ids.length > 1 ? "s" : ""}`);
    closeAddMembers();
    // Refresh local group object
    const snap = await db.collection("groups").doc(currentGroupForAdd.id).get();
    if (snap.exists) {
      currentGroupForAdd = { id: snap.id, ...snap.data() };
      openGroupProfile(currentGroupForAdd);
    }
  } catch (e) {
    console.error(e);
    showToast("Could not add members (check permissions)");
  }
}

function closeAddMembers() {
  document.getElementById("addMembersModal").classList.remove("open");
  pendingAddMembers = new Set();
}

/* ---------- Create Group ---------- */
function openCreateGroup() {
  const list = document.getElementById("memberPickList");
  const users = allUsers.filter(u => u.uid !== me?.uid);
  list.innerHTML = users.map(u => `
    <label class="pick-item" data-uid="${u.uid}">
      <input type="checkbox" class="create-member-cb" value="${u.uid}">
      ${avatarHtml(u, "small")}
      <span class="name">${escapeHtml(u.name || "User")}</span>
    </label>`).join("");
  document.getElementById("groupNameInput").value = "";
  document.getElementById("createGroupModal").classList.add("open");
}

function closeCreateGroup() {
  document.getElementById("createGroupModal").classList.remove("open");
}

async function createGroup() {
  const name = document.getElementById("groupNameInput").value.trim();
  if (!name) { showToast("Enter a group name"); return; }
  const checked = Array.from(document.querySelectorAll(".create-member-cb:checked")).map(c => c.value);
  const members = [me.uid, ...checked];
  try {
    const ref = await db.collection("groups").add({
      name,
      members,
      createdBy: me.uid,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    showToast("Group created");
    closeCreateGroup();
    openGroupChat(ref.id);
  } catch (e) {
    console.error(e);
    showToast("Failed to create group");
  }
}

/* ---------- New Chat ---------- */
function openNewChat() {
  const list = document.getElementById("newChatList");
  const users = allUsers.filter(u => u.uid !== me?.uid);
  list.innerHTML = users.map(u => `
    <div class="list-item" onclick="openUserChat('${u.uid}');closeNewChat()">
      ${avatarHtml(u)}
      <div class="meta">
        <span class="name">${escapeHtml(u.name || "User")}</span>
        <span class="preview">${escapeHtml(u.about || u.email || "")}</span>
      </div>
    </div>`).join("");
  document.getElementById("newChatModal").classList.add("open");
}

function closeNewChat() {
  document.getElementById("newChatModal").classList.remove("open");
}

/* ---------- Edit Profile ---------- */
function openEditProfile() {
  if (!me) return;
  document.getElementById("editName").value = me.name || "";
  document.getElementById("editAbout").value = me.about || "";
  document.getElementById("editUsername").value = me.username || "";
  const av = document.getElementById("editAvatar");
  if (me.photoURL) av.innerHTML = `<img src="${escapeHtml(me.photoURL)}" alt="">`;
  else av.textContent = initials(me.name);
  document.getElementById("editProfileModal").classList.add("open");
}

function closeEditProfile() {
  document.getElementById("editProfileModal").classList.remove("open");
}

async function saveProfile() {
  if (!me) return;
  const name = document.getElementById("editName").value.trim();
  const about = document.getElementById("editAbout").value.trim();
  const username = document.getElementById("editUsername").value.trim().replace(/^@/, "");
  try {
    await db.collection("users").doc(me.uid).set({ name, about, username }, { merge: true });
    if (auth.currentUser) await auth.currentUser.updateProfile({ displayName: name });
    showToast("Profile updated");
    closeEditProfile();
  } catch (e) {
    showToast("Update failed");
  }
}

async function changeProfilePic(input) {
  const file = input.files?.[0];
  input.value = "";
  if (!file || !me) return;
  showToast("Uploading photo…");
  try {
    const path = `avatars/${me.uid}_${Date.now()}`;
    const ref = storage.ref(path);
    await ref.put(file);
    const url = await ref.getDownloadURL();
    await db.collection("users").doc(me.uid).set({ photoURL: url }, { merge: true });
    if (auth.currentUser) await auth.currentUser.updateProfile({ photoURL: url });
    showToast("Photo updated");
  } catch (e) {
    console.error(e);
    showToast("Photo upload failed");
  }
}

/* ---------- Side menu ---------- */
function openSideMenu() {
  document.getElementById("sideMenu").classList.add("open");
}
function closeSideMenu() {
  document.getElementById("sideMenu").classList.remove("open");
}

/* ---------- Calls (placeholder) ---------- */
function startCall(video) {
  showToast(video ? "Video call coming soon" : "Voice call coming soon");
}

/* ---------- Search ---------- */
function onSearch() {
  if (currentTab === "chats") renderChatList();
  else if (currentTab === "contacts") renderContactsList();
}

/* ---------- Auth state ---------- */
auth.onAuthStateChanged(async user => {
  if (user) {
    await upsertUser(user);
    me = { uid: user.uid, name: user.displayName, email: user.email, photoURL: user.photoURL };
    document.getElementById("authView").classList.add("hidden");
    document.getElementById("mainApp").classList.remove("hidden");
    startListeners();
    setOnline(true);
    updateProfileUI();
    switchTab("chats");
  } else {
    document.getElementById("authView").classList.remove("hidden");
    document.getElementById("mainApp").classList.add("hidden");
    me = null;
  }
});

window.addEventListener("beforeunload", () => setOnline(false));
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") setOnline(true);
  else setOnline(false);
});
