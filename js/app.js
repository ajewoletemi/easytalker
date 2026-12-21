/* ============================================================
   Easy Talkers — Classy Dark Rebuild + Chat Settings
   Status bar · Dark/Light · Wallpaper · Theme colours
   ============================================================ */

/* Firebase — safe init (works if index.html already inited OR not) */
var firebaseConfig = {
  apiKey: "AIzaSyAChqhvE2euGLd7ByhAo_nGFZdItIkKZqM",
  authDomain: "easy-talkers.firebaseapp.com",
  projectId: "easy-talkers",
  storageBucket: "easy-talkers.firebasestorage.app",
  messagingSenderId: "533433245977",
  appId: "1:533433245977:web:82ffe12e9296d116a3e588"
};

var auth = null, db = null, storage = null, messaging = null;
/** Web Push certificate key from Firebase Console → Project settings → Cloud Messaging → Web Push certificates */
var FCM_VAPID_KEY = localStorage.getItem("et_vapid") || window.FCM_VAPID_KEY || "BKXiGOxpek8LfVKikwRabS9y8QC0TCOJC2D6O42nZ-A9BXoDZcqaR4bF2Ml-PGtL_Kb7x11lneFT-9PU56e7wX8";
(function initFirebase() {
  try {
    if (typeof firebase === "undefined") {
      console.error("Firebase SDK not loaded");
      return;
    }
    if (!firebase.apps || !firebase.apps.length) {
      firebase.initializeApp(firebaseConfig);
    }
    auth = firebase.auth();
    db = firebase.firestore();
    storage = firebase.storage();
    try { db.enablePersistence({ synchronizeTabs: true }).catch(function () {}); } catch (_) {}
    // expose globally for inline handlers / debugging
    window.auth = auth;
    window.db = db;
    window.storage = storage;
    try {
      if (firebase.messaging) {
        if (firebase.messaging.isSupported && !firebase.messaging.isSupported()) {
          console.warn("FCM not supported in this browser");
        } else {
          messaging = firebase.messaging();
          window.messaging = messaging;
        }
      }
    } catch (me) { console.warn("messaging init", me); }
    window.__firebaseReady = true;
  } catch (e) {
    console.error("Firebase init error", e);
    try {
      auth = firebase.auth();
      db = firebase.firestore();
      storage = firebase.storage();
      window.auth = auth; window.db = db; window.storage = storage;
      try { messaging = firebase.messaging(); window.messaging = messaging; } catch (_) {}
      window.__firebaseReady = true;
    } catch (e2) {
      window.__firebaseReady = false;
    }
  }
})();

/* ---------- State ---------- */
let me = null;
let allUsers = [];
let groups = [];
let statuses = [];
let chattingWith = null;
let chattingGroup = null;
let unsubUsers = null, unsubGroups = null, unsubStatus = null, unsubChat = null, unsubInbox = null;
let unreadMap = {};
let recentChats = {};
let favorites = new Set();
let currentTab = "chats";
let chatFilter = "all";
let mediaRecorder = null, audioChunks = [], isRecording = false;
let pendingAddMembers = new Set();
let currentGroupForAdd = null;
let viewedStatuses = new Set();
let statusQueue = [], statusIdx = 0, statusTimer = null;

try { unreadMap = JSON.parse(localStorage.getItem("et_unread") || "{}"); } catch (_) {}
try { recentChats = JSON.parse(localStorage.getItem("et_recent") || "{}"); } catch (_) {}
try { favorites = new Set(JSON.parse(localStorage.getItem("et_favorites") || "[]")); } catch (_) {}
var blockedUsers = new Set();
try { blockedUsers = new Set(JSON.parse(localStorage.getItem("et_blocked") || "[]")); } catch (_) {}
var pinnedChats = new Set();
try { pinnedChats = new Set(JSON.parse(localStorage.getItem("et_pinned") || "[]")); } catch (_) {}
var mutedChats = new Set();
try { mutedChats = new Set(JSON.parse(localStorage.getItem("et_muted") || "[]")); } catch (_) {}
var chatSearchQuery = "";
var editingMsgId = null;
var _lastMsgsCache = [];
var notifEnabled = localStorage.getItem("et_push") !== "0";

try { viewedStatuses = new Set(JSON.parse(localStorage.getItem("et_viewed_status") || "[]")); } catch (_) {}

let appTheme = localStorage.getItem("et_theme") || "dark";
let chatBgColor = localStorage.getItem("et_chat_bg") || "#0b141a";
let chatWallpaper = localStorage.getItem("et_wallpaper") || "none";
let customWallpaperData = localStorage.getItem("et_custom_wall") || "";

/* ---------- Helpers ---------- */
function showToast(m) {
  const t = document.getElementById("toast");
  t.textContent = m;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 2600);
}

function escapeHtml(s) {
  if (!s) return "";
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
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
  if (u && u.photoURL) return `<div class="${cls}"><img src="${escapeHtml(u.photoURL)}" alt=""></div>`;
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
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
}

/* ---------- Theme / Wallpaper ---------- */
function applyThemePrefs() {
  document.body.classList.toggle("theme-light", appTheme === "light");
  document.body.classList.toggle("theme-dark", appTheme !== "light");
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = appTheme === "light" ? "#f0f2f5" : "#0b141a";

  const btnD = document.getElementById("btnDark");
  const btnL = document.getElementById("btnLight");
  if (btnD) btnD.classList.toggle("active", appTheme === "dark");
  if (btnL) btnL.classList.toggle("active", appTheme === "light");

  const msgs = document.getElementById("msgs");
  if (msgs) {
    msgs.style.backgroundColor = chatBgColor;
    msgs.classList.remove("wall-dots", "wall-waves", "wall-grid", "wall-leaves");
    if (chatWallpaper === "custom" && customWallpaperData) {
      msgs.style.backgroundImage = "url(" + customWallpaperData + ")";
      msgs.style.backgroundSize = "cover";
      msgs.style.backgroundPosition = "center";
    } else {
      msgs.style.backgroundImage = "";
      msgs.style.backgroundSize = "";
      msgs.style.backgroundPosition = "";
      if (chatWallpaper !== "none") msgs.classList.add("wall-" + chatWallpaper);
    }
  }

  document.querySelectorAll(".color-swatch").forEach(el => {
    el.classList.toggle("active", el.dataset.color === chatBgColor);
  });
  document.querySelectorAll(".wall-opt").forEach(el => {
    el.classList.toggle("active", el.dataset.wall === chatWallpaper);
  });
}

function setAppTheme(t) {
  appTheme = t;
  localStorage.setItem("et_theme", t);
  applyThemePrefs();
  showToast(t === "light" ? "Light mode on" : "Dark mode on");
}

function setChatBgColor(c) {
  chatBgColor = c;
  localStorage.setItem("et_chat_bg", c);
  applyThemePrefs();
  showToast("Chat background updated");
}

function setWallpaper(w) {
  chatWallpaper = w;
  localStorage.setItem("et_wallpaper", w);
  if (w !== "custom") {
    customWallpaperData = "";
    localStorage.removeItem("et_custom_wall");
  }
  applyThemePrefs();
  showToast(w === "none" ? "Wallpaper cleared" : "Wallpaper set");
}

function setCustomWallpaper(input) {
  const file = input.files && input.files[0];
  input.value = "";
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function () {
    customWallpaperData = reader.result;
    localStorage.setItem("et_custom_wall", customWallpaperData);
    chatWallpaper = "custom";
    localStorage.setItem("et_wallpaper", "custom");
    applyThemePrefs();
    showToast("Custom wallpaper set");
  };
  reader.readAsDataURL(file);
}

/* ---------- Full settings pages (not short modals) ---------- */
var settingsPageOpen = null;

function openSettingsPage(page) {
  settingsPageOpen = page;
  switchTab("settings");
  document.getElementById("viewSettings").classList.remove("active");
  var detail = document.getElementById("viewSettingsDetail");
  detail.classList.add("active");
  document.getElementById("leftPanel").classList.add("settings-sub");
  document.getElementById("headerTitle").textContent = settingsPageTitle(page);
  // Back button in header
  var menuBtn = document.getElementById("menuBtn");
  if (menuBtn) {
    menuBtn.textContent = "←";
    menuBtn.onclick = function () { closeSettingsPage(); };
  }
  renderSettingsPage(page);
}

function closeSettingsPage() {
  settingsPageOpen = null;
  document.getElementById("viewSettingsDetail").classList.remove("active");
  document.getElementById("viewSettings").classList.add("active");
  document.getElementById("leftPanel").classList.remove("settings-sub");
  document.getElementById("headerTitle").textContent = "Settings";
  var menuBtn = document.getElementById("menuBtn");
  if (menuBtn) {
    menuBtn.textContent = "☰";
    menuBtn.onclick = function () { openSideMenu(); };
  }
}

function settingsPageTitle(page) {
  var t = {
    account: "Account",
    chat: "Chat Settings",
    privacy: "Privacy & Security",
    notifications: "Notifications",
    data: "Data and Storage",
    folders: "Chat Folders",
    devices: "Devices",
    power: "Power Saving",
    language: "Language"
  };
  return t[page] || "Settings";
}

function renderSettingsPage(page) {
  var body = document.getElementById("settingsDetailBody");
  if (!body) return;
  var html = "";

  if (page === "account") {
    html =
      '<p class="page-desc">Manage your profile information. Changes sync to your Easy Talkers account.</p>' +
      '<div class="edit-avatar-wrap" style="margin:12px 0 20px">' +
      '<div class="avatar huge" id="sdAvatar" onclick="document.getElementById(\'profilePicInput\').click()" style="margin:0 auto;cursor:pointer">' +
      (me && me.photoURL ? '<img src="' + escapeHtml(me.photoURL) + '" alt="">' : escapeHtml(initials(me && me.name))) +
      '</div><p class="muted small">Tap to change photo</p></div>' +
      '<div class="setting-block"><h4 class="block-title">Display name</h4>' +
      '<input class="field" id="sdName" value="' + escapeHtml((me && me.name) || "") + '" placeholder="Display name"></div>' +
      '<div class="setting-block"><h4 class="block-title">About</h4>' +
      '<input class="field" id="sdAbout" value="' + escapeHtml((me && me.about) || "") + '" placeholder="About"></div>' +
      '<div class="setting-block"><h4 class="block-title">Username</h4>' +
      '<input class="field" id="sdUsername" value="' + escapeHtml((me && me.username) || "") + '" placeholder="Username (optional)"></div>' +
      '<div class="setting-block"><h4 class="block-title">Email</h4>' +
      '<input class="field" value="' + escapeHtml((me && me.email) || "") + '" disabled></div>' +
      '<button class="btn btn-primary" onclick="saveAccountPage()">Save changes</button>';
  }

  else if (page === "chat") {
    var theme = appTheme || "dark";
    html =
      '<p class="page-desc">Appearance, chat background colour, and wallpaper for the message area.</p>' +
      '<div class="setting-block"><h4 class="block-title">Appearance</h4>' +
      '<div class="theme-toggle-row">' +
      '<button class="theme-btn' + (theme === "dark" ? " active" : "") + '" id="btnDark" onclick="setAppTheme(\'dark\')"><span class="theme-preview dark-prev"></span>Dark</button>' +
      '<button class="theme-btn' + (theme === "light" ? " active" : "") + '" id="btnLight" onclick="setAppTheme(\'light\')"><span class="theme-preview light-prev"></span>Light</button>' +
      '</div></div>' +
      '<div class="setting-block"><h4 class="block-title">Chat background colour</h4>' +
      '<div class="color-grid" id="chatBgColors">' +
      colorSwatchesHtml() +
      '</div></div>' +
      '<div class="setting-block"><h4 class="block-title">Wallpaper</h4>' +
      '<div class="wallpaper-grid" id="wallpaperGrid">' +
      wallOptsHtml() +
      '</div>' +
      '<p class="muted small" style="margin-top:10px">Custom wallpaper is stored on this device only.</p></div>';
  }

  else if (page === "privacy") {
    var p = (me && me.privacy) || {};
    try { p = Object.assign({}, JSON.parse(localStorage.getItem("et_privacy") || "{}"), p); } catch (_) {}
    html =
      '<p class="page-desc">Control who can see your last seen, profile photo, about, and online status.</p>' +
      '<div class="card-block">' +
      '<div class="setting-block" style="padding:12px 14px;margin:0"><h4 class="block-title">Last seen & online</h4>' +
      privacySelect("sdLastSeen", p.lastSeen || "everyone") + "</div>" +
      '<div class="setting-block" style="padding:12px 14px;margin:0"><h4 class="block-title">Profile photo</h4>' +
      privacySelect("sdPhoto", p.photo || "everyone") + "</div>" +
      '<div class="setting-block" style="padding:12px 14px;margin:0"><h4 class="block-title">About</h4>' +
      privacySelect("sdAboutPriv", p.about || "everyone") + "</div>" +
      '<label class="toggle-row"><span>Read receipts</span><input type="checkbox" id="sdReadReceipts"' + (p.readReceipts !== false ? " checked" : "") + '></label>' +
      '<label class="toggle-row"><span>Show online status</span><input type="checkbox" id="sdShowOnline"' + (p.showOnline !== false ? " checked" : "") + '></label>' +
      "</div>" +
      '<button class="btn btn-primary" onclick="savePrivacyPage()">Save privacy</button>';
  }

  else if (page === "notifications") {
    var n = {};
    try { n = JSON.parse(localStorage.getItem("et_notif") || "{}"); } catch (_) {}
    var vapidSaved = (localStorage.getItem("et_vapid") || FCM_VAPID_KEY || "").trim();
    html =
      '<p class="page-desc">Turn on alerts for new messages on this phone.</p>' +
      '<div class="card-block">' +
      '<label class="toggle-row"><span>Message alerts</span><input type="checkbox" id="sdNotifMsg"' + (n.messages !== false ? " checked" : "") + '></label>' +
      '<label class="toggle-row"><span>Show badge count</span><input type="checkbox" id="sdNotifBadge"' + (n.badge !== false ? " checked" : "") + '></label>' +
      '<label class="toggle-row"><span>Sound</span><input type="checkbox" id="sdNotifSound"' + (n.sound !== false ? " checked" : "") + '></label>' +
      "</div>" +
      '<button class="btn btn-primary" onclick="saveNotifPage()">Save preferences</button>' +
      '<div class="setting-block" style="margin-top:20px">' +
      '<h4 class="block-title">Push key (from Firebase)</h4>' +
      '<p class="muted small">Paste the <strong>Key pair</strong> from Firebase → Project settings → Cloud Messaging → Web Push certificates.</p>' +
      '<textarea class="field" id="sdVapidKey" rows="3" placeholder="Paste your Web Push key pair here" style="min-height:72px;resize:vertical">' + escapeHtml(vapidSaved) + '</textarea>' +
      '</div>' +
      '<button class="btn btn-primary" style="margin-top:12px" onclick="saveVapidAndEnablePush()">Enable notifications</button>' +
      '<p class="muted small" style="margin-top:12px" id="pushStatusHint">Tap Enable, then choose <strong>Allow</strong> when your browser asks.</p>';
  }

  else if (page === "data") {
    var d = {};
    try { d = JSON.parse(localStorage.getItem("et_data") || "{}"); } catch (_) {}
    var size = 0;
    try { for (var i = 0; i < localStorage.length; i++) size += (localStorage.getItem(localStorage.key(i)) || "").length; } catch (_) {}
    html =
      '<p class="page-desc">Control automatic media download and clear data stored on this device.</p>' +
      '<div class="card-block">' +
      '<label class="toggle-row"><span>Auto-download photos</span><input type="checkbox" id="sdDlPhotos"' + (d.photos !== false ? " checked" : "") + '></label>' +
      '<label class="toggle-row"><span>Auto-download audio</span><input type="checkbox" id="sdDlAudio"' + (d.audio !== false ? " checked" : "") + '></label>' +
      '<label class="toggle-row"><span>Auto-download documents</span><input type="checkbox" id="sdDlDocs"' + (d.docs ? " checked" : "") + '></label>' +
      '<label class="toggle-row"><span>Use less data (compress images)</span><input type="checkbox" id="sdDlCompress"' + (d.compress ? " checked" : "") + '></label>' +
      "</div>" +
      '<div class="setting-block"><h4 class="block-title">Storage</h4>' +
      '<p class="muted small">Local cache size: ~' + (size / 1024).toFixed(1) + " KB</p>" +
      '<button class="btn btn-primary" style="margin-top:10px;background:#b33a4a" onclick="clearLocalCache();renderSettingsPage(\'data\')">Clear local cache</button></div>' +
      '<button class="btn btn-primary" onclick="saveDataPage()">Save</button>';
  }

  else if (page === "folders") {
    html =
      '<p class="page-desc">Create folders to organise chats on this device. Folders stay on this phone/browser only.</p>' +
      '<div id="sdFoldersList"></div>' +
      '<div class="setting-block" style="margin-top:16px"><h4 class="block-title">New folder</h4>' +
      '<input class="field" id="sdNewFolder" placeholder="Folder name">' +
      '<button class="btn btn-primary" style="margin-top:10px" onclick="createFolderFromPage()">Add folder</button></div>';
  }

  else if (page === "devices") {
    var info = navigator.userAgent || "Browser";
    var started = localStorage.getItem("et_session_start") || new Date().toISOString();
    html =
      '<p class="page-desc">Devices signed in to your Easy Talkers account on this browser.</p>' +
      '<div class="card-block" style="padding:14px">' +
      '<div class="info-row" style="border:none;padding:0 0 12px"><span class="info-label">This device</span>' +
      '<span class="info-value" style="word-break:break-all;font-size:12px">' + escapeHtml(info) + "</span></div>" +
      '<div class="info-row" style="border:none;padding:0"><span class="info-label">Session started</span>' +
      '<span class="info-value">' + escapeHtml(new Date(started).toLocaleString()) + "</span></div></div>" +
      '<button class="btn btn-primary" style="background:#b33a4a" onclick="logout()">Log out this device</button>';
  }

  else if (page === "power") {
    html =
      '<p class="page-desc">Reduce background work to save battery on this device.</p>' +
      '<div class="card-block">' +
      '<label class="toggle-row"><span>Slower status auto-play</span><input type="checkbox" id="sdPowerStatus"' + (powerPrefs.status ? " checked" : "") + '></label>' +
      '<label class="toggle-row"><span>Less frequent presence updates</span><input type="checkbox" id="sdPowerPresence"' + (powerPrefs.presence ? " checked" : "") + '></label>' +
      '<label class="toggle-row"><span>Pause animations</span><input type="checkbox" id="sdPowerAnim"' + (powerPrefs.anim ? " checked" : "") + '></label>' +
      "</div>" +
      '<button class="btn btn-primary" onclick="savePowerPage()">Save</button>';
  }

  else if (page === "language") {
    var lang = localStorage.getItem("et_lang") || "en";
    html =
      '<p class="page-desc">Preferred language for Easy Talkers. Preference is saved for future localisation.</p>' +
      '<div class="setting-block"><h4 class="block-title">App language</h4>' +
      '<select class="field" id="sdLang">' +
      langOptionsHtml(lang) +
      "</select></div>" +
      '<button class="btn btn-primary" onclick="saveLanguagePage()">Save</button>';
  }

  body.innerHTML = html;

  if (page === "chat") applyThemePrefs();
  if (page === "folders") renderFoldersListPage();
}

function colorSwatchesHtml() {
  var colors = ["#0b141a", "#1a1a2e", "#16213e", "#0f3460", "#1b4332", "#2d3436", "#efeae2", "#d9fdd3", "#e8f5e9", "#e3f2fd", "#fce4ec", "#fff8e1"];
  return colors.map(function (c) {
    return '<button type="button" class="color-swatch' + (c === chatBgColor ? " active" : "") +
      '" style="background:' + c + '" data-color="' + c + '" onclick="setChatBgColor(\'' + c + '\')"></button>';
  }).join("");
}
function wallOptsHtml() {
  var walls = [["none", "None"], ["dots", "Dots"], ["waves", "Waves"], ["grid", "Grid"], ["leaves", "Leaves"], ["custom", "📷 Custom"]];
  return walls.map(function (w) {
    var click = w[0] === "custom"
      ? "document.getElementById('wallpaperInput').click()"
      : "setWallpaper('" + w[0] + "')";
    return '<button type="button" class="wall-opt' + (chatWallpaper === w[0] ? " active" : "") +
      '" data-wall="' + w[0] + '" onclick="' + click + '">' + w[1] + "</button>";
  }).join("");
}
function privacySelect(id, val) {
  var opts = [["everyone", "Everyone"], ["contacts", "My contacts only"], ["nobody", "Nobody"]];
  return '<select class="field" id="' + id + '">' + opts.map(function (o) {
    return '<option value="' + o[0] + '"' + (val === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
  }).join("") + "</select>";
}
function langOptionsHtml(selected) {
  var langs = [["en", "English"], ["fr", "Français"], ["es", "Español"], ["pt", "Português"], ["ha", "Hausa"], ["yo", "Yorùbá"], ["ig", "Igbo"]];
  return langs.map(function (l) {
    return '<option value="' + l[0] + '"' + (selected === l[0] ? " selected" : "") + ">" + l[1] + "</option>";
  }).join("");
}

async function saveAccountPage() {
  if (!me) return;
  var name = document.getElementById("sdName").value.trim();
  var about = document.getElementById("sdAbout").value.trim();
  var username = document.getElementById("sdUsername").value.trim().replace(/^@/, "");
  try {
    await db.collection("users").doc(me.uid).set({ name: name, about: about, username: username }, { merge: true });
    if (auth.currentUser) await auth.currentUser.updateProfile({ displayName: name });
    showToast("Account updated");
  } catch (e) { showToast("Update failed"); }
}

async function savePrivacyPage() {
  var privacy = {
    lastSeen: document.getElementById("sdLastSeen").value,
    photo: document.getElementById("sdPhoto").value,
    about: document.getElementById("sdAboutPriv").value,
    readReceipts: document.getElementById("sdReadReceipts").checked,
    showOnline: document.getElementById("sdShowOnline").checked
  };
  localStorage.setItem("et_privacy", JSON.stringify(privacy));
  if (me && db) {
    try {
      await db.collection("users").doc(me.uid).set({ privacy: privacy }, { merge: true });
      me.privacy = privacy;
    } catch (e) { console.error(e); }
  }
  showToast("Privacy updated");
}

function saveNotifPage() {
  localStorage.setItem("et_notif", JSON.stringify({
    messages: document.getElementById("sdNotifMsg").checked,
    badge: document.getElementById("sdNotifBadge").checked,
    sound: document.getElementById("sdNotifSound").checked
  }));
  showToast("Notification prefs saved");
}
function requestBrowserNotif() {
  if (!("Notification" in window)) { showToast("Not supported in this browser"); return; }
  Notification.requestPermission().then(function (p) {
    showToast(p === "granted" ? "Notifications allowed" : "Permission denied");
  });
}
function saveDataPage() {
  localStorage.setItem("et_data", JSON.stringify({
    photos: document.getElementById("sdDlPhotos").checked,
    audio: document.getElementById("sdDlAudio").checked,
    docs: document.getElementById("sdDlDocs").checked,
    compress: document.getElementById("sdDlCompress").checked
  }));
  showToast("Data settings saved");
}
function renderFoldersListPage() {
  var el = document.getElementById("sdFoldersList");
  if (!el) return;
  if (!chatFolders.length) {
    el.innerHTML = '<p class="muted small">No folders yet</p>';
    return;
  }
  el.innerHTML = chatFolders.map(function (f, i) {
    return '<div class="list-item" style="padding:12px 0;border-bottom:1px solid var(--border)">' +
      '<div class="meta"><span class="name">📁 ' + escapeHtml(f.name) + '</span>' +
      '<span class="preview">' + ((f.chats && f.chats.length) || 0) + " chats</span></div>" +
      '<button class="icon-btn" onclick="deleteFolder(' + i + ');renderFoldersListPage()">🗑</button></div>';
  }).join("");
}
function createFolderFromPage() {
  var name = (document.getElementById("sdNewFolder") || {}).value;
  name = (name || "").trim();
  if (!name) { showToast("Enter a folder name"); return; }
  chatFolders.push({ name: name, chats: [] });
  localStorage.setItem("et_folders", JSON.stringify(chatFolders));
  document.getElementById("sdNewFolder").value = "";
  renderFoldersListPage();
  showToast("Folder created");
}
function savePowerPage() {
  powerPrefs = {
    status: document.getElementById("sdPowerStatus").checked,
    presence: document.getElementById("sdPowerPresence").checked,
    anim: document.getElementById("sdPowerAnim").checked
  };
  localStorage.setItem("et_power", JSON.stringify(powerPrefs));
  document.body.classList.toggle("reduce-motion", !!powerPrefs.anim);
  startPresenceHeartbeat();
  showToast("Power settings saved");
}
function saveLanguagePage() {
  var lang = document.getElementById("sdLang").value;
  localStorage.setItem("et_lang", lang);
  var labels = { en: "English", fr: "Français", es: "Español", pt: "Português", ha: "Hausa", yo: "Yorùbá", ig: "Igbo" };
  var lab = document.getElementById("langLabel");
  if (lab) lab.textContent = labels[lang] || "English";
  showToast("Language preference saved");
}

// Compatibility aliases (side menu / old calls)
function openChatSettings() { openSettingsPage("chat"); }
function openNotificationSettings() { openSettingsPage("notifications"); }
function openPrivacySettings() { openSettingsPage("privacy"); }
function openDataSettings() { openSettingsPage("data"); }
function openFoldersSettings() { openSettingsPage("folders"); }
function openDevicesSettings() { openSettingsPage("devices"); }
function openPowerSettings() { openSettingsPage("power"); }
function openLanguageSettings() { openSettingsPage("language"); }
function closeChatSettings() { closeSettingsPage(); }
function closeNotifSettings() { closeSettingsPage(); }
function closePrivacySettings() { closeSettingsPage(); }
function closeDataSettings() { closeSettingsPage(); }
function closeFoldersSettings() { closeSettingsPage(); }
function closeDevicesSettings() { closeSettingsPage(); }
function closePowerSettings() { closeSettingsPage(); }
function closeLanguageSettings() { closeSettingsPage(); }

/* ---------- Browser Back lock ---------- */
(function lockBrowserBack() {
  history.pushState({ et: 1 }, "", location.href);
  window.addEventListener("popstate", function () {
    history.pushState({ et: 1 }, "", location.href);
    if (settingsPageOpen) { closeSettingsPage(); return; }
    var modals = ["chatSettingsModal", "notifSettingsModal", "privacySettingsModal", "dataSettingsModal", "foldersSettingsModal", "devicesSettingsModal", "powerSettingsModal", "languageSettingsModal", "statusMenuModal", "textStatusModal", "addMembersModal", "createGroupModal", "editProfileModal", "newChatModal"];
    for (var i = 0; i < modals.length; i++) {
      var el = document.getElementById(modals[i]);
      if (el && el.classList.contains("open")) { el.classList.remove("open"); return; }
    }
    var sv = document.getElementById("statusViewer");
    if (sv && !sv.classList.contains("hidden")) { closeStatusViewer(); return; }
    if (document.getElementById("profileDrawer").classList.contains("open")) { closeDrawer(); return; }
    if (document.getElementById("sideMenu").classList.contains("open")) { closeSideMenu(); return; }
    var right = document.getElementById("rightPanel");
    if (right.classList.contains("open") && window.innerWidth < 900) { closeChat(); return; }
  });
})();

/* ---------- Auth ---------- */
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

function authErrorText(e) {
  if (!e) return "Something went wrong";
  var code = e.code || "";
  var map = {
    "auth/invalid-email": "Invalid email address",
    "auth/user-disabled": "This account is disabled",
    "auth/user-not-found": "No account with this email",
    "auth/wrong-password": "Wrong password",
    "auth/invalid-credential": "Wrong email or password",
    "auth/too-many-requests": "Too many attempts. Try again later",
    "auth/network-request-failed": "Network error. Check your connection",
    "auth/email-already-in-use": "Email already registered",
    "auth/weak-password": "Password must be at least 6 characters",
    "auth/operation-not-allowed": "Email/password sign-in is disabled in Firebase Console"
  };
  if (map[code]) return map[code];
  return (e.message || "Login failed").replace("Firebase: ", "").replace(/\(auth\/.*\)\.?/, "").trim();
}

async function doLogin() {
  var emailEl = document.getElementById("loginEmail");
  var passEl = document.getElementById("loginPass");
  var msg = document.getElementById("loginMsg");
  var btn = document.getElementById("loginBtn");
  var email = (emailEl && emailEl.value || "").trim();
  var pass = (passEl && passEl.value) || "";
  if (msg) msg.textContent = "";
  // Prefer module var, fall back to window.auth from index.html
  var a = auth || window.auth || null;
  if (!a) {
    if (msg) msg.textContent = "Firebase Auth not loaded. Hard-refresh or check console.";
    return;
  }
  if (!email || !pass) {
    if (msg) msg.textContent = "Enter email and password";
    return;
  }
  if (btn) { btn.disabled = true; btn.textContent = "Signing in…"; }
  try {
    await a.signInWithEmailAndPassword(email, pass);
    if (msg) msg.textContent = "Success…";
  } catch (e) {
    console.error("login", e);
    if (msg) msg.textContent = authErrorText(e);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Login"; }
  }
}

async function doRegister() {
  var name = (document.getElementById("signupName").value || "").trim();
  var email = (document.getElementById("signupEmail").value || "").trim();
  var pass = document.getElementById("signupPass").value || "";
  var msg = document.getElementById("signupMsg");
  var btn = document.getElementById("signupBtn");
  if (msg) msg.textContent = "";
  var a = auth || window.auth || null;
  if (!a) {
    if (msg) msg.textContent = "Firebase Auth not loaded. Hard-refresh or check console.";
    return;
  }
  if (!name || !email || !pass) { if (msg) msg.textContent = "All fields required"; return; }
  if (pass.length < 6) { if (msg) msg.textContent = "Password must be at least 6 characters"; return; }
  if (btn) { btn.disabled = true; btn.textContent = "Creating…"; }
  try {
    var cred = await a.createUserWithEmailAndPassword(email, pass);
    await cred.user.updateProfile({ displayName: name });
    if (db) {
      await db.collection("users").doc(cred.user.uid).set({
        uid: cred.user.uid, name: name, email: email, photoURL: "", about: "Hey there! I am using Easy Talkers",
        username: "", createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        lastSeen: firebase.firestore.FieldValue.serverTimestamp(), online: true
      }, { merge: true });
    }
  } catch (e) {
    console.error("register", e);
    if (msg) msg.textContent = authErrorText(e);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Create Account"; }
  }
}

function logout() {
  [unsubUsers, unsubGroups, unsubStatus, unsubChat, unsubInbox].forEach(function (fn) { if (fn) try { fn(); } catch (_) {} });
  auth.signOut();
  closeSideMenu(); closeDrawer(); closeChat();
}

async function upsertUser(user) {
  if (!user) return;
  var ref = db.collection("users").doc(user.uid);
  var snap = await ref.get();
  var data = {
    uid: user.uid, email: user.email || "",
    name: user.displayName || (user.email || "").split("@")[0] || "User",
    lastSeen: firebase.firestore.FieldValue.serverTimestamp(), online: true
  };
  if (!snap.exists) {
    data.photoURL = user.photoURL || "";
    data.about = "Hey there! I am using Easy Talkers";
    data.username = "";
    data.createdAt = firebase.firestore.FieldValue.serverTimestamp();
  }
  await ref.set(data, { merge: true });
}

var presenceTimer = null;
var powerPrefs = { status: false, presence: false, anim: false };
try { powerPrefs = JSON.parse(localStorage.getItem("et_power") || "{}"); } catch (_) {}

function setOnline(status) {
  if (!me || !db) return;
  // Respect privacy: still write lastSeen for server accuracy, UI hides based on prefs
  db.collection("users").doc(me.uid).set({
    online: status,
    lastSeen: firebase.firestore.FieldValue.serverTimestamp()
  }, { merge: true }).catch(function () {});
}

function startPresenceHeartbeat() {
  if (presenceTimer) clearInterval(presenceTimer);
  var interval = (powerPrefs && powerPrefs.presence) ? 120000 : 45000;
  setOnline(true);
  presenceTimer = setInterval(function () {
    if (document.visibilityState === "visible") setOnline(true);
  }, interval);
}

function formatLastSeen(u) {
  if (!u) return "";
  // Privacy: if they hide last seen from everyone
  var priv = u.privacy || {};
  var lastSeenVis = priv.lastSeen || "everyone";
  var showOnline = priv.showOnline !== false;
  if (lastSeenVis === "nobody") return "last seen recently";
  // "contacts" — treat all app users as contacts for simplicity
  if (u.online && showOnline) return "online";
  if (!u.lastSeen) return "";
  return "last seen " + timeAgo(u.lastSeen);
}

/* ---------- Listeners ---------- */
function startListeners() {
  unsubUsers = db.collection("users").onSnapshot(function (snap) {
    allUsers = [];
    snap.forEach(function (d) { allUsers.push(Object.assign({ id: d.id }, d.data())); });
    me = allUsers.find(function (u) { return u.uid === (auth.currentUser && auth.currentUser.uid); }) || me;
    if (me && me.blocked && Array.isArray(me.blocked)) {
      blockedUsers = new Set(me.blocked);
      try { localStorage.setItem("et_blocked", JSON.stringify(Array.from(blockedUsers))); } catch (_) {}
    }
    renderCurrentTab();
    updateProfileUI();
    renderStatusBar();
  }, function (err) { console.error(err); });

  unsubGroups = db.collection("groups")
    .where("members", "array-contains", auth.currentUser.uid)
    .onSnapshot(function (snap) {
      groups = [];
      snap.forEach(function (d) { groups.push(Object.assign({ id: d.id }, d.data())); });
      renderCurrentTab();
    }, function (err) { console.error(err); });

  unsubStatus = db.collection("statuses").onSnapshot(function (snap) {
    var dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    statuses = [];
    snap.forEach(function (d) {
      var data = Object.assign({ id: d.id }, d.data());
      var t = (data.createdAt && data.createdAt.toMillis) ? data.createdAt.toMillis() : 0;
      if (t >= dayAgo || !data.createdAt) statuses.push(data);
    });
    renderStatusBar();
  }, function (err) { console.error(err); });

  unsubInbox = db.collection("messages")
    .where("participants", "array-contains", auth.currentUser.uid)
    .onSnapshot(function (snap) {
      snap.forEach(function (d) {
        var m = d.data();
        var key = m.groupId ? "g_" + m.groupId : (m.from === (me && me.uid) ? m.to : m.from);
        if (!key) return;
        var at = (m.createdAt && m.createdAt.toMillis) ? m.createdAt.toMillis() : Date.now();
        try { maybeNotifyIncoming(m); } catch (_) {}
        var existing = recentChats[key];
        if (!existing || at >= (existing.lastAt || 0)) {
          recentChats[key] = {
            lastText: m.text || (m.type === "image" ? "Photo" : m.type === "audio" ? "Voice" : m.type === "file" ? "File" : ""),
            lastAt: at
          };
        }
        var isOpen = (chattingWith && key === chattingWith.uid) || (chattingGroup && key === "g_" + chattingGroup.id);
        if (m.from !== (me && me.uid) && !isOpen) {
          if (!unreadMap[key]) unreadMap[key] = { count: 0 };
          if (at > (unreadMap[key].lastAt || 0)) {
            unreadMap[key].count = (unreadMap[key].count || 0) + 1;
            unreadMap[key].lastAt = at;
          }
        }
      });
      localStorage.setItem("et_recent", JSON.stringify(recentChats));
      localStorage.setItem("et_unread", JSON.stringify(unreadMap));
      updateUnreadBadge();
      if (currentTab === "chats") renderChatList();
    }, function (err) { console.error("inbox", err); });
}

/* ---------- Status bar ---------- */

/* ---------- Home hero: Stage + Chat Rooms ---------- */
function renderStageListeners() {
  var el = document.getElementById("stageListeners");
  if (!el) return;
  var online = (allUsers || []).filter(function (u) {
    return me && u.uid !== me.uid && u.online;
  }).slice(0, 5);
  if (!online.length) {
    online = (allUsers || []).filter(function (u) { return me && u.uid !== me.uid; }).slice(0, 5);
  }
  var count = Math.max(online.length, (allUsers || []).filter(function (u) { return me && u.uid !== me.uid && u.online; }).length);
  if (count < online.length) count = online.length;
  // show a friendly listening count
  var listenCount = count > 0 ? count + Math.min(12, Math.floor(count * 2)) : 0;
  if (!online.length && me) {
    online = [me];
    listenCount = 1;
  }
  var stack = '<div class="avatar-stack">';
  online.forEach(function (u, i) {
    if (u.photoURL) {
      stack += '<div class="av-circle" style="z-index:' + (10 - i) + '"><img src="' + escapeHtml(u.photoURL) + '" alt=""></div>';
    } else {
      stack += '<div class="av-circle" style="z-index:' + (10 - i) + '">' + escapeHtml(initials(u.name || "U")) + '</div>';
    }
  });
  stack += '</div>';
  var label = listenCount <= 1 ? '<strong>1</strong> listening' : '<strong>' + listenCount + '</strong> listening';
  el.innerHTML = stack + '<span class="stage-listen-count">' + label + '</span>';
}

function renderChatRoomsRow() {
  var el = document.getElementById("chatRoomsRow");
  if (!el) return;
  var rooms = (groups || []).filter(function (g) {
    return me && (g.members || []).indexOf(me.uid) >= 0;
  }).slice(0, 8);
  if (!rooms.length) {
    el.innerHTML = '<div class="room-card" onclick="openCreateGroup()"><div class="room-icon">+</div><div class="room-name">Create room</div><div class="room-meta">Start a group chat</div></div>';
    return;
  }
  el.innerHTML = rooms.map(function (g) {
    var n = (g.members || []).length;
    return '<div class="room-card" onclick="openGroupChat(\'' + g.id + '\')">' +
      '<div class="room-icon">' + escapeHtml(initials(g.name || "G")) + '</div>' +
      '<div class="room-name">' + escapeHtml(g.name || "Group") + '</div>' +
      '<div class="room-meta">' + n + ' member' + (n === 1 ? "" : "s") + '</div></div>';
  }).join("") +
  '<div class="room-card" onclick="openAllChatRooms()"><div class="room-icon">→</div><div class="room-name">View all</div><div class="room-meta">All groups</div></div>';
}

function joinStage() {
  // Prefer a group named Stage / Easy Talkers Stage; else open groups filter
  var stage = (groups || []).find(function (g) {
    var n = (g.name || "").toLowerCase();
    return n.indexOf("stage") >= 0 && me && (g.members || []).indexOf(me.uid) >= 0;
  });
  if (stage) {
    openGroupChat(stage.id);
    showToast("Joined stage");
    return;
  }
  // Fallback: start voice call UI message or filter groups
  setChatFilter("groups");
  showToast("Open a group to join the stage");
}

function openAllStatuses() {
  // Expand focus on status bar — scroll into view and toast
  var bar = document.getElementById("statusBar");
  if (bar) bar.scrollIntoView({ behavior: "smooth", block: "center" });
  // If user has no statuses, open create
  if (!statuses || !statuses.length) {
    openStatusMenu();
  } else {
    showToast("Swipe status to view all");
  }
}

function openAllChatRooms() {
  setChatFilter("groups");
  var list = document.getElementById("chatList");
  if (list) list.scrollIntoView({ behavior: "smooth", block: "start" });
  showToast("All chat rooms");
}

function refreshHomeHero() {
  renderStageListeners();
  renderChatRoomsRow();
}

function renderStatusBar() {
  var el = document.getElementById("statusScroll");
  if (!el || !me) return;

  var byUser = {};
  statuses.forEach(function (s) {
    if (!s.uid) return;
    if (!byUser[s.uid]) byUser[s.uid] = [];
    byUser[s.uid].push(s);
  });
  Object.keys(byUser).forEach(function (uid) {
    byUser[uid].sort(function (a, b) {
      return ((a.createdAt && a.createdAt.toMillis) ? a.createdAt.toMillis() : 0) -
        ((b.createdAt && b.createdAt.toMillis) ? b.createdAt.toMillis() : 0);
    });
  });

  var myList = byUser[me.uid] || [];
  var html = "";

  // My Status
  html += '<div class="status-item" data-action="' + (myList.length ? "view" : "add") + '" data-uid="' + escapeHtml(me.uid) + '">' +
    '<div class="status-ring ' + (myList.length ? "" : "my-status") + '">' + avatarHtml(me) +
    (myList.length ? "" : '<span class="status-add">+</span>') + '</div>' +
    '<span class="status-label">My Status</span></div>';

  if (myList.length) {
    html += '<div class="status-item" data-action="add">' +
      '<div class="status-ring my-status"><div class="avatar" style="background:var(--bg-input);font-size:22px">+</div></div>' +
      '<span class="status-label">Add</span></div>';
  }

  Object.keys(byUser).forEach(function (uid) {
    if (uid === me.uid) return;
    var u = allUsers.find(function (x) { return x.uid === uid; }) || { uid: uid, name: "User" };
    var list = byUser[uid];
    var allViewed = list.every(function (s) { return viewedStatuses.has(s.id); });
    html += '<div class="status-item" data-action="view" data-uid="' + escapeHtml(uid) + '">' +
      '<div class="status-ring ' + (allViewed ? "viewed" : "") + '">' + avatarHtml(u) + '</div>' +
      '<span class="status-label">' + escapeHtml((u.name || "User").split(" ")[0]) + '</span></div>';
  });

  el.innerHTML = html;

  // Reliable click binding (no broken inline JSON quotes)
  el.querySelectorAll(".status-item").forEach(function (item) {
    item.addEventListener("click", function () {
      var action = item.getAttribute("data-action");
      var uid = item.getAttribute("data-uid");
      if (action === "add") {
        openStatusMenu();
      } else if (action === "view" && uid) {
        openStatusByUser(uid);
      }
    });
  });
}

function openStatusMenu() {
  document.getElementById("statusMenuModal").classList.add("open");
}
function closeStatusMenu() {
  document.getElementById("statusMenuModal").classList.remove("open");
}
function pickStatusPhoto() {
  closeStatusMenu();
  var input = document.getElementById("statusPicInput");
  if (input) {
    input.value = "";
    // defer so modal closes before picker opens (mobile Safari)
    setTimeout(function () { input.click(); }, 120);
  }
}

var statusBgPick = "#00a884";

function openTextStatus() {
  statusBgPick = "#00a884";
  var ta = document.getElementById("textStatusInput");
  if (ta) ta.value = "";
  document.getElementById("textStatusModal").classList.add("open");
}
function closeTextStatus() {
  document.getElementById("textStatusModal").classList.remove("open");
}
function pickStatusBg(c) {
  statusBgPick = c;
  document.querySelectorAll("#statusBgColors .color-swatch").forEach(function (el) {
    el.classList.toggle("active", el.dataset.bg === c);
  });
}

async function postTextStatus() {
  if (!me) return;
  var text = document.getElementById("textStatusInput").value.trim();
  if (!text) { showToast("Write something first"); return; }
  showToast("Posting status…");
  try {
    await db.collection("statuses").add({
      uid: me.uid,
      type: "text",
      url: "",
      text: text,
      bg: statusBgPick,
      viewers: [],
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    closeTextStatus();
    showToast("Status posted");
  } catch (e) {
    console.error(e);
    showToast("Status failed — check Firestore rules for statuses");
  }
}

/** Compress image to JPEG blob under maxSize px */
function compressImageFile(file, maxSide, quality) {
  maxSide = maxSide || 1280;
  quality = quality || 0.72;
  return new Promise(function (resolve, reject) {
    var img = new Image();
    var url = URL.createObjectURL(file);
    img.onload = function () {
      URL.revokeObjectURL(url);
      var w = img.width, h = img.height;
      if (w > maxSide || h > maxSide) {
        if (w >= h) { h = Math.round(h * maxSide / w); w = maxSide; }
        else { w = Math.round(w * maxSide / h); h = maxSide; }
      }
      var canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      var ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error("compress failed"));
      }, "image/jpeg", quality);
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      reject(new Error("image load failed"));
    };
    img.src = url;
  });
}

async function uploadStatus(input) {
  var file = input.files && input.files[0];
  input.value = "";
  if (!file || !me) return;
  if (!file.type || file.type.indexOf("image/") !== 0) {
    showToast("Please choose an image");
    return;
  }
  showToast("Uploading status…");

  var blob = file;
  try {
    blob = await compressImageFile(file, 1280, 0.72);
  } catch (ce) {
    console.warn("compress skip", ce);
    blob = file;
  }

  // Try several storage paths in case rules differ
  var paths = [
    "status/" + me.uid + "/" + Date.now() + ".jpg",
    "statuses/" + me.uid + "/" + Date.now() + ".jpg",
    "uploads/" + me.uid + "/status_" + Date.now() + ".jpg"
  ];

  var url = null;
  var lastErr = null;
  for (var i = 0; i < paths.length; i++) {
    try {
      var ref = storage.ref(paths[i]);
      var snapshot = await ref.put(blob, { contentType: "image/jpeg" });
      url = await snapshot.ref.getDownloadURL();
      break;
    } catch (e) {
      lastErr = e;
      console.warn("status path failed", paths[i], e);
    }
  }

  // Fallback: store small data-URL in Firestore if Storage blocked (max ~700KB)
  if (!url) {
    try {
      var small = await compressImageFile(file, 640, 0.55);
      url = await new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onload = function () { resolve(reader.result); };
        reader.onerror = reject;
        reader.readAsDataURL(small);
      });
      if (url.length > 900000) {
        showToast("Image too large and Storage blocked — use Text status or fix Storage rules");
        return;
      }
      showToast("Saving status without cloud storage…");
    } catch (fe) {
      console.error(fe);
      var msg = (lastErr && (lastErr.code || lastErr.message)) || "upload failed";
      showToast("Status failed: " + msg);
      return;
    }
  }

  try {
    await db.collection("statuses").add({
      uid: me.uid,
      type: "image",
      url: url,
      text: "",
      bg: "",
      viewers: [],
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    showToast("Status posted");
  } catch (e) {
    console.error("status firestore", e);
    showToast("Status failed — check Firestore rules for statuses collection");
  }
}

function openStatusByUser(uid) {
  var list = statuses.filter(function (s) { return s.uid === uid; });
  list.sort(function (a, b) {
    return ((a.createdAt && a.createdAt.toMillis) ? a.createdAt.toMillis() : 0) -
      ((b.createdAt && b.createdAt.toMillis) ? b.createdAt.toMillis() : 0);
  });
  if (!list.length) {
    showToast("No status to view");
    return;
  }
  openStatusViewer(list);
}

function openStatusViewer(listOrIds) {
  var list = [];
  if (!listOrIds) return;
  // Accept array of status objects OR array of ids
  if (listOrIds.length && typeof listOrIds[0] === "object") {
    list = listOrIds.filter(Boolean);
  } else {
    list = listOrIds.map(function (id) {
      return statuses.find(function (s) { return s.id === id; });
    }).filter(Boolean);
  }
  if (!list.length) {
    showToast("Status not found");
    return;
  }
  statusQueue = list;
  statusIdx = 0;
  var viewer = document.getElementById("statusViewer");
  viewer.classList.remove("hidden");
  viewer.style.display = "flex";
  showStatusSlide();
}

function showStatusSlide() {
  if (statusIdx >= statusQueue.length) { closeStatusViewer(); return; }
  var s = statusQueue[statusIdx];
  if (!s) { closeStatusViewer(); return; }
  var u = allUsers.find(function (x) { return x.uid === s.uid; }) || { name: "User", uid: s.uid };
  if (s.id) {
    viewedStatuses.add(s.id);
    localStorage.setItem("et_viewed_status", JSON.stringify(Array.from(viewedStatuses)));
  }

  // Record viewer on server (for owner's viewers list)
  if (me && s.uid !== me.uid && s.id) {
    try {
      db.collection("statuses").doc(s.id).update({
        viewers: firebase.firestore.FieldValue.arrayUnion(me.uid)
      }).catch(function () {});
    } catch (_) {}
  }

  hideStatusViewers();
  var prog = document.getElementById("svProgress");
  prog.innerHTML = statusQueue.map(function (_, i) {
    return '<div class="bar"><div class="fill" id="svFill' + i + '" style="width:' + (i < statusIdx ? 100 : 0) + '%"></div></div>';
  }).join("");

  document.getElementById("svUser").innerHTML = avatarHtml(u, "small") +
    ' <strong style="margin-left:8px">' + escapeHtml(u.name || "User") + "</strong>";

  var body = document.getElementById("svBody");
  body.style.backgroundSize = "contain";
  body.style.backgroundRepeat = "no-repeat";
  body.style.backgroundPosition = "center";

  if (s.url) {
    // data: URLs and https URLs — set via style, not escaped attribute string issues
    body.style.backgroundImage = 'url("' + String(s.url).replace(/"/g, '\\"') + '")';
    body.style.backgroundColor = "#000";
    body.innerHTML = s.text
      ? '<span style="background:rgba(0,0,0,.45);padding:8px 14px;border-radius:8px;color:#fff">' + escapeHtml(s.text) + "</span>"
      : "";
  } else {
    body.style.backgroundImage = "none";
    body.style.backgroundColor = s.bg || "#00a884";
    body.innerHTML = '<div style="font-size:22px;font-weight:600;padding:24px;line-height:1.4;color:#fff">' +
      escapeHtml(s.text || "Status") + "</div>";
  }

  // Viewers button only for own status
  var vb = document.getElementById("svViewersBtn");
  if (vb) {
    if (s.uid === (me && me.uid)) {
      vb.style.display = "inline-flex";
      var vc = (s.viewers && s.viewers.length) || 0;
      vb.textContent = "👁 " + vc + " viewer" + (vc === 1 ? "" : "s");
    } else {
      vb.style.display = "none";
    }
  }

  updateStatusReactionUI(s);

  var commentRow = document.getElementById("svCommentRow");
  var commentInput = document.getElementById("svCommentInput");
  if (commentRow) {
    // Always show reply bar for others' statuses; hide for your own
    if (s.uid === (me && me.uid)) {
      commentRow.style.display = "none";
    } else {
      commentRow.style.display = "flex";
      commentRow.onclick = function (e) { e.stopPropagation(); };
      if (commentInput) {
        commentInput.value = "";
        commentInput.placeholder = "Reply to " + ((u.name || "User").split(" ")[0]) + "…";
        commentInput.onclick = function (e) { e.stopPropagation(); clearTimeout(statusTimer); };
        commentInput.onfocus = function () { clearTimeout(statusTimer); };
      }
    }
  }

  var fill = document.getElementById("svFill" + statusIdx);
  if (fill) {
    fill.style.transition = "none";
    fill.style.width = "0%";
    requestAnimationFrame(function () {
      fill.style.transition = "width 5s linear";
      fill.style.width = "100%";
    });
  }
  clearTimeout(statusTimer);
  var delay = (powerPrefs && powerPrefs.status) ? 8000 : 5000;
  statusTimer = setTimeout(function () {
    statusIdx++;
    showStatusSlide();
  }, delay);

  body.onclick = function (e) {
    e.stopPropagation();
    clearTimeout(statusTimer);
    statusIdx++;
    showStatusSlide();
  };
}

function updateStatusReactionUI(s) {
  var reactions = s.reactions || {};
  var counts = {};
  var myReact = me ? reactions[me.uid] : null;
  Object.keys(reactions).forEach(function (uid) {
    var e = reactions[uid];
    counts[e] = (counts[e] || 0) + 1;
  });
  document.querySelectorAll(".sv-react").forEach(function (btn) {
    var em = btn.getAttribute("data-emoji");
    btn.classList.toggle("active", myReact === em);
  });
  var countEl = document.getElementById("svReactCount");
  if (countEl) {
    var parts = Object.keys(counts).map(function (e) { return e + " " + counts[e]; });
    var total = Object.keys(reactions).length;
    countEl.textContent = total ? (parts.join("  ·  ") + "  ·  " + total + " reaction" + (total === 1 ? "" : "s")) : "Tap an emoji to react";
  }
}

async function reactToStatus(emoji) {
  var s = statusQueue[statusIdx];
  if (!s || !s.id || !me) return;
  clearTimeout(statusTimer);
  try {
    var reactions = Object.assign({}, s.reactions || {});
    if (reactions[me.uid] === emoji) {
      delete reactions[me.uid];
    } else {
      reactions[me.uid] = emoji;
    }
    await db.collection("statuses").doc(s.id).update({ reactions: reactions });
    s.reactions = reactions;
    var idx = statuses.findIndex(function (x) { return x.id === s.id; });
    if (idx >= 0) statuses[idx].reactions = reactions;
    updateStatusReactionUI(s);
    showToast(reactions[me.uid] ? "Reacted " + emoji : "Reaction removed");
  } catch (e) {
    console.error(e);
    showToast("Could not react — check Firestore rules");
  }
  var delay = (powerPrefs && powerPrefs.status) ? 8000 : 5000;
  statusTimer = setTimeout(function () {
    statusIdx++;
    showStatusSlide();
  }, delay);
}

async function sendStatusComment() {
  var s = statusQueue[statusIdx];
  var input = document.getElementById("svCommentInput");
  if (!s || !me || !input) return;
  var text = input.value.trim();
  if (!text) { showToast("Write a reply first"); return; }
  if (s.uid === me.uid) { showToast("That's your status"); return; }

  clearTimeout(statusTimer);
  var owner = allUsers.find(function (u) { return u.uid === s.uid; }) || {};
  var ownerName = owner.name || "them";
  var replyText = "↩️ Status reply: " + text;

  try {
    try {
      await db.collection("statuses").doc(s.id).update({
        comments: firebase.firestore.FieldValue.arrayUnion({
          from: me.uid,
          text: text,
          at: Date.now()
        })
      });
    } catch (_) {}

    await db.collection("messages").add({
      from: me.uid,
      to: s.uid,
      text: replyText,
      type: "text",
      statusReply: true,
      statusId: s.id || "",
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      participants: [me.uid, s.uid].sort()
    });

    input.value = "";
    showToast("Reply sent to " + ownerName.split(" ")[0]);
    closeStatusViewer();
    openUserChat(s.uid);
  } catch (e) {
    console.error(e);
    showToast("Could not send reply");
  }
}

function showStatusViewers() {
  var s = statusQueue[statusIdx];
  if (!s) return;
  clearTimeout(statusTimer);
  var panel = document.getElementById("svViewersPanel");
  var list = document.getElementById("svViewersList");
  var title = document.getElementById("svPanelTitle");
  var viewers = s.viewers || [];
  var reactions = s.reactions || {};
  var html = "";

  var reactUsers = Object.keys(reactions);
  if (reactUsers.length) {
    html += '<div style="padding:10px 14px 4px;font-size:11px;color:var(--text-muted);text-transform:uppercase;font-weight:700">Reactions</div>';
    html += reactUsers.map(function (uid) {
      var u = allUsers.find(function (x) { return x.uid === uid; }) || { name: "User", uid: uid };
      return '<div class="list-item" style="padding:10px 14px">' + avatarHtml(u, "small") +
        '<div class="meta"><span class="name">' + escapeHtml(u.name || "User") + '</span></div>' +
        '<span style="font-size:20px">' + escapeHtml(reactions[uid]) + "</span></div>";
    }).join("");
  }

  if (title) title.textContent = "Viewed by";
  html += '<div style="padding:10px 14px 4px;font-size:11px;color:var(--text-muted);text-transform:uppercase;font-weight:700">Viewers</div>';
  if (!viewers.length) {
    html += '<div style="padding:16px;text-align:center;color:var(--text-muted);font-size:13px">No viewers yet</div>';
  } else {
    html += viewers.map(function (uid) {
      var u = allUsers.find(function (x) { return x.uid === uid; }) || { name: "User", uid: uid };
      return '<div class="list-item" style="padding:10px 14px">' + avatarHtml(u, "small") +
        '<div class="meta"><span class="name">' + escapeHtml(u.name || "User") + "</span></div></div>";
    }).join("");
  }
  list.innerHTML = html;
  panel.classList.remove("hidden");
}

function hideStatusViewers() {
  var panel = document.getElementById("svViewersPanel");
  if (panel) panel.classList.add("hidden");
}

function closeStatusViewer() {
  clearTimeout(statusTimer);
  hideStatusViewers();
  var viewer = document.getElementById("statusViewer");
  viewer.classList.add("hidden");
  viewer.style.display = "none";
  statusQueue = [];
  statusIdx = 0;
  renderStatusBar();
}

/* ---------- Tabs ---------- */
function switchTab(tab) {
  // Leave settings sub-page if switching tabs
  if (settingsPageOpen && tab !== "settings") {
    settingsPageOpen = null;
    document.getElementById("leftPanel").classList.remove("settings-sub");
    var menuBtn = document.getElementById("menuBtn");
    if (menuBtn) {
      menuBtn.textContent = "☰";
      menuBtn.onclick = function () { openSideMenu(); };
    }
  }
  currentTab = tab;
  document.querySelectorAll(".nav-item").forEach(function (btn) {
    btn.classList.toggle("active", btn.dataset.tab === tab);
  });
  document.querySelectorAll(".view").forEach(function (v) { v.classList.remove("active"); });
  var map = { chats: "viewChats", contacts: "viewContacts", settings: "viewSettings", profile: "viewProfile" };
  var el = document.getElementById(map[tab]);
  if (el) el.classList.add("active");
  // If still on settings sub-page
  if (tab === "settings" && settingsPageOpen) {
    document.getElementById("viewSettings").classList.remove("active");
    document.getElementById("viewSettingsDetail").classList.add("active");
  }

  var titles = { chats: "Chats", contacts: "Contacts", settings: "Settings", profile: "Profile" };
  document.getElementById("headerTitle").textContent = (tab === "settings" && settingsPageOpen)
    ? settingsPageTitle(settingsPageOpen)
    : (titles[tab] || "Easy Talkers");

  var filterBar = document.getElementById("filterBar");
  if (filterBar) filterBar.style.display = tab === "chats" ? "flex" : "none";

  var search = document.getElementById("searchInput");
  if (search) {
    search.placeholder = tab === "chats" ? "Search chats…" : tab === "contacts" ? "Search contacts…" : "Search…";
    search.value = "";
  }

  document.querySelectorAll("#headerActions .icon-btn").forEach(function (b) {
    b.style.display = (tab === "chats" || tab === "contacts") ? "flex" : "none";
  });

  renderCurrentTab();
}

function setChatFilter(f) {
  chatFilter = f;
  document.querySelectorAll(".filter-bar .chip").forEach(function (btn) {
    btn.classList.toggle("active", btn.dataset.filter === f);
  });
  renderChatList();
}

function renderCurrentTab() {
  if (currentTab === "chats") { renderChatList(); renderStatusBar(); }
  else if (currentTab === "contacts") renderContactsList();
  else if (currentTab === "profile") updateProfileUI();
}

function updateUnreadBadge() {
  var total = 0;
  Object.keys(unreadMap).forEach(function (k) { total += (unreadMap[k].count || 0); });
  var badge = document.getElementById("chatsBadge");
  if (badge) {
    if (total > 0) { badge.hidden = false; badge.textContent = total > 99 ? "99+" : String(total); }
    else badge.hidden = true;
  }
}

/* ---------- Chat List ---------- */
function renderChatList() {
  var list = document.getElementById("chatList");
  if (!list || !me) return;
  var q = ((document.getElementById("searchInput") && document.getElementById("searchInput").value) || "").toLowerCase().trim();
  var items = [];

  // 1-to-1 chats: only users you have actually messaged with (recentChats)
  if (chatFilter !== "groups") {
    Object.keys(recentChats).forEach(function (key) {
      if (key.indexOf("g_") === 0) return;
      var u = allUsers.find(function (x) { return x.uid === key; });
      if (!u || u.uid === me.uid) return;
      var unread = (unreadMap[key] && unreadMap[key].count) || 0;
      if (chatFilter === "unread" && unread === 0) return;
      if (chatFilter === "favorites" && !favorites.has(key)) return;
      if (q && (u.name || "").toLowerCase().indexOf(q) < 0 && (u.email || "").toLowerCase().indexOf(q) < 0) return;
      items.push({
        type: "user",
        key: key,
        user: u,
        lastText: (recentChats[key] && recentChats[key].lastText) || "",
        lastAt: (recentChats[key] && recentChats[key].lastAt) || 0,
        unread: unread
      });
    });
  }

  // Groups: always list membership groups under All / Groups / Unread / Favorites
  groups.forEach(function (g) {
    var key = "g_" + g.id;
    // Ensure group appears in recent list even before first message
    if (!recentChats[key]) {
      recentChats[key] = {
        lastText: "Group · " + ((g.members || []).length) + " members",
        lastAt: (g.createdAt && g.createdAt.toMillis) ? g.createdAt.toMillis() : Date.now()
      };
    }
    var unread = (unreadMap[key] && unreadMap[key].count) || 0;
    if (chatFilter === "unread" && unread === 0) return;
    if (chatFilter === "favorites" && !favorites.has(key)) return;
    // "groups" filter: only groups (already skipped users above)
    if (q && (g.name || "").toLowerCase().indexOf(q) < 0) return;
    items.push({
      type: "group",
      key: key,
      group: g,
      lastText: (recentChats[key] && recentChats[key].lastText) || ("Group · " + ((g.members || []).length) + " members"),
      lastAt: (recentChats[key] && recentChats[key].lastAt) || ((g.createdAt && g.createdAt.toMillis) ? g.createdAt.toMillis() : Date.now()),
      unread: unread
    });
  });

  try { localStorage.setItem("et_recent", JSON.stringify(recentChats)); } catch (_) {}

  items.sort(function (a, b) {
    var ap = pinnedChats.has(a.key) ? 1 : 0;
    var bp = pinnedChats.has(b.key) ? 1 : 0;
    if (ap !== bp) return bp - ap;
    return (b.lastAt || 0) - (a.lastAt || 0);
  });

  if (!items.length) {
    var emptyMsg = chatFilter === "groups"
      ? "No groups yet — create one with 👥"
      : "No chats yet — open Contacts to start messaging";
    list.innerHTML = '<div style="padding:40px 20px;text-align:center;color:var(--text-muted);font-size:13px">' + emptyMsg + "</div>";
    return;
  }

  list.innerHTML = items.map(function (it) {
    if (it.type === "group") {
      var g = it.group;
      return '<div class="list-item" onclick="openGroupChat(\'' + g.id + '\')">' +
        '<div class="avatar">' + escapeHtml(initials(g.name)) + '</div>' +
        '<div class="meta"><div class="name-row"><span class="name">' + escapeHtml(g.name || "Group") +
        ' <span class="group-badge">👥 ' + ((g.members || []).length) + '</span></span>' +
        '<span class="time">' + timeAgo(it.lastAt) + '</span></div>' +
        '<div class="preview"><span>' + escapeHtml(it.lastText) + '</span>' +
        (it.unread ? '<span class="unread-badge">' + it.unread + '</span>' : "") + '</div></div></div>';
    }
    var u = it.user;
    return '<div class="list-item" onclick="openUserChat(\'' + u.uid + '\')">' +
      avatarHtml(u) + (u.online ? '<span class="online-dot"></span>' : "") +
      '<div class="meta"><div class="name-row"><span class="name">' + escapeHtml(u.name || "User") + '</span>' +
      '<span class="time">' + timeAgo(it.lastAt) + '</span></div>' +
      '<div class="preview"><span>' + escapeHtml(it.lastText) + '</span>' +
      (it.unread ? '<span class="unread-badge">' + it.unread + '</span>' : "") + '</div></div></div>';
  }).join("");
}

function renderContactsList() {
  var list = document.getElementById("contactsList");
  if (!list || !me) return;
  var q = ((document.getElementById("searchInput") && document.getElementById("searchInput").value) || "").toLowerCase().trim();
  var users = allUsers.filter(function (u) { return u.uid !== me.uid && !blockedUsers.has(u.uid); });
  if (q) users = users.filter(function (u) {
    return (u.name || "").toLowerCase().indexOf(q) >= 0 || (u.email || "").toLowerCase().indexOf(q) >= 0;
  });
  users.sort(function (a, b) {
    return ((b.lastSeen && b.lastSeen.toMillis) ? b.lastSeen.toMillis() : 0) - ((a.lastSeen && a.lastSeen.toMillis) ? a.lastSeen.toMillis() : 0);
  });

  if (!users.length) {
    list.innerHTML = '<div style="padding:40px 20px;text-align:center;color:var(--text-muted);font-size:13px">No contacts found</div>';
    return;
  }
  list.innerHTML = users.map(function (u) {
    var seen = formatLastSeen(u);
    var showDot = u.online && (!(u.privacy) || u.privacy.showOnline !== false);
    return '<div class="list-item" onclick="openUserChat(\'' + u.uid + '\')">' +
      avatarHtml(u) + (showDot ? '<span class="online-dot"></span>' : "") +
      '<div class="meta"><div class="name-row"><span class="name">' + escapeHtml(u.name || "User") + '</span></div>' +
      '<div class="preview">' + escapeHtml(seen) + '</div></div></div>';
  }).join("");
}

/* ---------- Open chat ---------- */
function openUserChat(uid) {
  var u = allUsers.find(function (x) { return x.uid === uid; });
  if (!u) return;
  if (blockedUsers.has(uid)) {
    showToast("You blocked this user. Unblock in their profile to chat.");
    return;
  }
  if (u.blocked && Array.isArray(u.blocked) && me && u.blocked.indexOf(me.uid) >= 0) {
    showToast("You can't message this user");
    return;
  }
  chattingWith = u; chattingGroup = null;
  editingMsgId = null; cancelEditMessage(true);
  chatSearchQuery = "";
  var sb = document.getElementById("chatSearchBar");
  if (sb) sb.classList.add("hidden");
  if (unreadMap[uid]) { unreadMap[uid].count = 0; localStorage.setItem("et_unread", JSON.stringify(unreadMap)); updateUnreadBadge(); }
  showChatUI(u.name || "User", formatLastSeen(u), u);
  listenMessages(uid, null);
  applyThemePrefs();
}

function openGroupChat(gid) {
  var g = groups.find(function (x) { return x.id === gid; });
  if (!g) return;
  chattingGroup = g; chattingWith = null;
  var key = "g_" + gid;
  if (unreadMap[key]) { unreadMap[key].count = 0; localStorage.setItem("et_unread", JSON.stringify(unreadMap)); updateUnreadBadge(); }
  showChatUI(g.name || "Group", ((g.members || []).length) + " members", null);
  listenMessages(null, gid);
  applyThemePrefs();
}

function showChatUI(name, sub, user) {
  document.getElementById("emptyState").classList.add("hidden");
  document.getElementById("chatView").classList.remove("hidden");
  document.getElementById("chatName").textContent = name;
  document.getElementById("chatSub").textContent = sub;
  var av = document.getElementById("chatAvatar");
  if (user && user.photoURL) av.innerHTML = '<img src="' + escapeHtml(user.photoURL) + '" alt="">';
  else av.textContent = initials(name);
  document.getElementById("rightPanel").classList.add("open");
  if (window.innerWidth < 900) document.getElementById("leftPanel").style.display = "none";
}

function closeChat() {
  chattingWith = null; chattingGroup = null;
  if (unsubChat) { unsubChat(); unsubChat = null; }
  document.getElementById("chatView").classList.add("hidden");
  document.getElementById("emptyState").classList.remove("hidden");
  document.getElementById("msgs").innerHTML = "";
  document.getElementById("rightPanel").classList.remove("open");
  document.getElementById("leftPanel").style.display = "";
  renderCurrentTab();
}

function listenMessages(uid, gid) {
  if (unsubChat) unsubChat();
  document.getElementById("msgs").innerHTML = "";

  function apply(arr) {
    arr.sort(function (a, b) {
      return ((a.createdAt && a.createdAt.toMillis) ? a.createdAt.toMillis() : 0) - ((b.createdAt && b.createdAt.toMillis) ? b.createdAt.toMillis() : 0);
    });
    _lastMsgsCache = arr.slice(-120);
    markMessagesRead(_lastMsgsCache);
    renderMessages(_lastMsgsCache);
  }

  if (gid) {
    unsubChat = db.collection("messages").where("groupId", "==", gid).onSnapshot(function (snap) {
      var arr = []; snap.forEach(function (d) { arr.push(Object.assign({ id: d.id }, d.data())); }); apply(arr);
    }, function (err) { console.error(err); });
  } else {
    unsubChat = db.collection("messages")
      .where("participants", "array-contains", me.uid)
      .onSnapshot(function (snap) {
        var arr = [];
        snap.forEach(function (d) {
          var m = Object.assign({ id: d.id }, d.data());
          if (!m.groupId && ((m.from === me.uid && m.to === uid) || (m.from === uid && m.to === me.uid))) arr.push(m);
        });
        apply(arr);
      }, function (err) { console.error(err); });
  }
}

function renderMessages(msgs) {
  var el = document.getElementById("msgs");
  var html = "", lastDay = "";
  var seenCallIds = {};
  msgs.forEach(function (m) {
    // Hide messages deleted for me
    var deletedFor = m.deletedFor || [];
    if (me && deletedFor.indexOf(me.uid) >= 0) return;
    if (m.deletedForEveryone && m.type !== "call") {
      // still show placeholder for everyone-delete of normal msgs
    }

    // Dedupe call logs (old duplicates or both sides wrote)
    if (m.type === "call") {
      var ck = m.callId || (m.text + "|" + (m.createdAt && m.createdAt.toMillis ? Math.floor(m.createdAt.toMillis()/60000) : ""));
      if (ck && seenCallIds[ck]) return;
      if (ck) seenCallIds[ck] = true;
      // Also collapse identical text within same minute without callId
      if (!m.callId) {
        var rough = (m.text || "") + "|" + (m.callStatus || "") + "|" + (m.createdAt && m.createdAt.toMillis ? Math.floor(m.createdAt.toMillis()/15000) : "");
        if (seenCallIds[rough]) return;
        seenCallIds[rough] = true;
      }
    }

    var day = m.createdAt ? new Date(m.createdAt.toMillis ? m.createdAt.toMillis() : m.createdAt).toLocaleDateString() : "";
    if (day && day !== lastDay) { html += '<div class="msg-day">' + escapeHtml(day) + "</div>"; lastDay = day; }
    var mine = m.from === (me && me.uid);
    var sender = !mine && chattingGroup ? ((allUsers.find(function (u) { return u.uid === m.from; }) || {}).name || "User") : "";

    // Call log bubbles
    if (m.type === "call") {
      var icon = m.callType === "video" ? "📹" : "📞";
      var label = m.text || callLogLabel(m);
      html += '<div class="bubble call-log" data-id="' + escapeHtml(m.id) + '">' +
        '<div class="call-log-body">' + icon + ' ' + escapeHtml(label) + '</div>' +
        '<span class="time">' + formatTime(m.createdAt) + "</span></div>";
      return;
    }

    // In-chat search filter
    if (chatSearchQuery) {
      var hay = ((m.text || "") + " " + (m.fileName || "")).toLowerCase();
      if (hay.indexOf(chatSearchQuery) < 0 && m.type !== "call") return;
    }

    var body = "";
    if (m.deletedForEveryone) {
      body = '<span class="deleted-msg">🚫 This message was deleted</span>';
    } else {
      if (m.type === "image" && m.url) body = '<img src="' + escapeHtml(m.url) + '" style="max-width:220px;border-radius:8px;display:block;margin-bottom:4px" alt="">';
      if (m.type === "audio" && m.url) body = '<audio controls src="' + escapeHtml(m.url) + '" style="max-width:200px;height:32px"></audio>';
      if (m.type === "file" && m.url) body = '<a href="' + escapeHtml(m.url) + '" target="_blank" rel="noopener">📎 ' + escapeHtml(m.fileName || "File") + "</a>";
      if (!m.type || m.type === "text") body += (typeof linkifyAndPreview === "function" ? linkifyAndPreview(m.text || "") : escapeHtml(m.text || ""));
      else if (m.text) body += escapeHtml(m.text);
      if (m.edited) body += ' <span style="font-size:10px;opacity:.7">(edited)</span>';
    }

    var ticks = "";
    if (mine && m.type !== "call" && !m.deletedForEveryone) {
      if (m.status === "read") ticks = '<span class="ticks read">✓✓</span>';
      else ticks = '<span class="ticks">✓</span>';
    }

    html += '<div class="bubble ' + (mine ? "out" : "in") + (chatSearchQuery ? " msg-highlight" : "") + '" data-id="' + escapeHtml(m.id) + '" data-mine="' + (mine ? "1" : "0") + '" oncontextmenu="return showMsgMenu(event,\'' + escapeHtml(m.id) + '\',' + (mine ? "true" : "false") + ',' + (m.deletedForEveryone ? "true" : "false") + ')" onclick="onMsgTap(event,\'' + escapeHtml(m.id) + '\',' + (mine ? "true" : "false") + ',' + (m.deletedForEveryone ? "true" : "false") + ')">' +
      (sender ? '<div class="sender">' + escapeHtml(sender) + "</div>" : "") +
      body + '<span class="time">' + formatTime(m.createdAt) + ticks + "</span></div>";
  });
  el.innerHTML = html;
  el.scrollTop = el.scrollHeight;
  applyThemePrefs();
  bindMsgLongPress(el);
}

function bindMsgLongPress(container) {
  var timer = null, startX = 0, startY = 0;
  container.querySelectorAll(".bubble[data-id]").forEach(function (bubble) {
    if (bubble.classList.contains("call-log")) return;
    bubble.addEventListener("touchstart", function (e) {
      var t = e.touches[0];
      startX = t.clientX; startY = t.clientY;
      var id = bubble.getAttribute("data-id");
      var mine = bubble.getAttribute("data-mine") === "1";
      timer = setTimeout(function () {
        showMsgMenu({ preventDefault: function () {} }, id, mine, false);
      }, 480);
    }, { passive: true });
    bubble.addEventListener("touchmove", function (e) {
      var t = e.touches[0];
      if (Math.abs(t.clientX - startX) > 12 || Math.abs(t.clientY - startY) > 12) {
        clearTimeout(timer);
      }
    }, { passive: true });
    bubble.addEventListener("touchend", function () { clearTimeout(timer); });
    bubble.addEventListener("touchcancel", function () { clearTimeout(timer); });
  });
}

function callLogLabel(m) {
  var kind = m.callType === "video" ? "Video call" : "Voice call";
  var st = m.callStatus || "ended";
  if (st === "missed") return "Missed " + kind.toLowerCase();
  if (st === "rejected") return kind + " declined";
  if (st === "cancelled") return kind + " cancelled";
  if (st === "answered" || st === "ended") {
    var d = m.duration || 0;
    if (d > 0) {
      var min = Math.floor(d / 60), sec = d % 60;
      return kind + " · " + (min ? min + "m " : "") + sec + "s";
    }
    return kind;
  }
  return kind;
}

var _msgMenuId = null;
function onMsgTap(e, id, mine, alreadyDeleted) {
  // mobile long-press handled separately; short tap does nothing special
}
function showMsgMenu(e, id, mine, alreadyDeleted) {
  if (e && e.preventDefault) e.preventDefault();
  if (alreadyDeleted) return false;
  _msgMenuId = id;
  var menu = document.getElementById("msgActionMenu");
  if (!menu) return false;
  var delEveryone = document.getElementById("msgDelEveryone");
  if (delEveryone) delEveryone.style.display = mine ? "block" : "none";
  var editBtn = document.getElementById("msgEditBtn");
  if (editBtn) editBtn.style.display = mine ? "block" : "none";
  menu.classList.add("open");
  return false;
}
function closeMsgMenu() {
  var menu = document.getElementById("msgActionMenu");
  if (menu) menu.classList.remove("open");
  _msgMenuId = null;
}

async function deleteMessageForMe() {
  var id = _msgMenuId;
  closeMsgMenu();
  if (!id || !me) return;
  try {
    await db.collection("messages").doc(id).update({
      deletedFor: firebase.firestore.FieldValue.arrayUnion(me.uid)
    });
    showToast("Deleted for you");
  } catch (e) {
    console.error(e);
    showToast("Could not delete");
  }
}

async function deleteMessageForEveryone() {
  var id = _msgMenuId;
  closeMsgMenu();
  if (!id || !me) return;
  try {
    await db.collection("messages").doc(id).update({
      deletedForEveryone: true,
      text: "",
      url: "",
      deletedAt: firebase.firestore.FieldValue.serverTimestamp(),
      deletedBy: me.uid
    });
    showToast("Deleted for everyone");
  } catch (e) {
    console.error(e);
    showToast("Could not delete for everyone");
  }
}

async function sendMessage() {
  var input = document.getElementById("msgInput");
  var text = input.value.trim();
  if (!text || !me) return;
  if (editingMsgId) {
    try {
      await db.collection("messages").doc(editingMsgId).update({
        text: text,
        edited: true,
        editedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      cancelEditMessage(true);
      input.value = ""; autoResize(input);
      showToast("Message updated");
    } catch (e) { showToast("Edit failed"); }
    return;
  }
  if (chattingWith && blockedUsers.has(chattingWith.uid)) {
    showToast("Unblock this user to send messages");
    return;
  }
  input.value = ""; autoResize(input);
  var payload = {
    from: me.uid, text: text, type: "text", status: "sent",
    createdAt: firebase.firestore.FieldValue.serverTimestamp(), participants: []
  };
  if (chattingGroup) {
    payload.groupId = chattingGroup.id;
    payload.participants = chattingGroup.members || [me.uid];
  } else if (chattingWith) {
    payload.to = chattingWith.uid;
    payload.participants = [me.uid, chattingWith.uid].sort();
  } else return;
  try { await db.collection("messages").add(payload); }
  catch (e) { showToast("Failed to send"); console.error(e); }
}

/* ---------- Attach / emoji / voice ---------- */
function toggleAttachMenu() {
  document.getElementById("attachMenu").classList.toggle("hidden");
  document.getElementById("emojiPanel").classList.add("hidden");
}
function closeAttachMenu() { document.getElementById("attachMenu").classList.add("hidden"); }
function pickAttachment(kind) {
  closeAttachMenu();
  if (kind === "gallery") document.getElementById("fileInput").click();
  else if (kind === "camera") document.getElementById("camInput").click();
  else if (kind === "document") document.getElementById("docInput").click();
}

async function handleFile(input) {
  var file = input.files && input.files[0];
  input.value = "";
  if (!file || !me || (!chattingWith && !chattingGroup)) return;
  if (chattingWith && blockedUsers.has(chattingWith.uid)) {
    showToast("Unblock this user to send files");
    return;
  }
  var isImg = file.type && file.type.indexOf("image/") === 0;
  var uploadBlob = file;
  var fileName = file.name || ("file_" + Date.now());
  try {
    if (isImg && typeof compressImageFile === "function") {
      showToast("Compressing…");
      try {
        uploadBlob = await compressImageFile(file, 1600, 0.72);
        if (fileName.indexOf(".") >= 0) fileName = fileName.replace(/\.[^.]+$/, ".jpg");
        else fileName += ".jpg";
      } catch (_) { uploadBlob = file; }
    }
    showUploadProgress(0);
    var path = "uploads/" + me.uid + "/" + Date.now() + "_" + fileName.replace(/[^\w.\-]/g, "_");
    var ref = storage.ref(path);
    var task = ref.put(uploadBlob, isImg ? { contentType: "image/jpeg" } : undefined);
    task.on("state_changed", function (snap) {
      if (!snap.totalBytes) return;
      var p = Math.round((snap.bytesTransferred / snap.totalBytes) * 100);
      showUploadProgress(p);
    });
    await task;
    var url = await ref.getDownloadURL();
    hideUploadProgress();
    var payload = {
      from: me.uid, text: "", type: isImg ? "image" : "file", url: url, fileName: fileName, status: "sent",
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      participants: chattingGroup ? (chattingGroup.members || []) : [me.uid, chattingWith.uid].sort()
    };
    if (chattingGroup) payload.groupId = chattingGroup.id;
    else payload.to = chattingWith.uid;
    await db.collection("messages").add(payload);
    showToast("Sent");
  } catch (e) {
    console.error(e);
    hideUploadProgress();
    showToast("Upload failed");
  }
}

function showUploadProgress(p) {
  var wrap = document.getElementById("uploadProgress");
  var bar = document.getElementById("uploadBar");
  var pct = document.getElementById("uploadPct");
  if (!wrap) return;
  wrap.classList.remove("hidden");
  if (bar) bar.style.setProperty("--p", p + "%");
  if (pct) pct.textContent = p + "%";
}
function hideUploadProgress() {
  var wrap = document.getElementById("uploadProgress");
  if (wrap) wrap.classList.add("hidden");
}

var EMOJIS = "😀😃😄😁😆😅😂🤣😊😇🙂😉😌😍🥰😘😋😎🤩🥳😏😒😞😔😟😕🙁😣😖😫😩🥺😢😭😤😠😡🤯😳🥵🥶😱😨🤗🤔🤭🤫😶😐😑😬🙄😯😲🥱😴🤤😪😵🤐🥴🤢🤮🤧😷🤒🤕🤑🤠😈👿👹👺🤡💩👻💀👽👾🤖🎃👋🤚🖐✋🖖👌🤏✌️🤞🤟🤘🤙👈👉👆🖕👇☝️👍👎✊👊🤛🤜👏🙌👐🤲🤝🙏💪🦾".split("");

function toggleEmoji() {
  var panel = document.getElementById("emojiPanel");
  panel.classList.toggle("hidden");
  closeAttachMenu();
  if (!panel.classList.contains("hidden") && !panel.dataset.ready) {
    document.getElementById("emojiGrid").innerHTML = EMOJIS.map(function (e) {
      return '<button type="button" onclick="insertEmoji(\'' + e + '\')">' + e + "</button>";
    }).join("");
    panel.dataset.ready = "1";
  }
}
function insertEmoji(e) {
  var input = document.getElementById("msgInput");
  input.value += e; autoResize(input); input.focus();
}

async function toggleRecord() {
  if (isRecording) { if (mediaRecorder) mediaRecorder.stop(); isRecording = false; return; }
  try {
    var stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaRecorder = new MediaRecorder(stream);
    audioChunks = [];
    mediaRecorder.ondataavailable = function (e) { audioChunks.push(e.data); };
    mediaRecorder.onstop = async function () {
      stream.getTracks().forEach(function (t) { t.stop(); });
      var blob = new Blob(audioChunks, { type: "audio/webm" });
      if (!me || (!chattingWith && !chattingGroup)) return;
      showToast("Sending voice…");
      try {
        var path = "voice/" + me.uid + "/" + Date.now() + ".webm";
        var ref = storage.ref(path);
        await ref.put(blob);
        var url = await ref.getDownloadURL();
        var payload = {
          from: me.uid, text: "", type: "audio", url: url,
          createdAt: firebase.firestore.FieldValue.serverTimestamp(),
          participants: chattingGroup ? (chattingGroup.members || []) : [me.uid, chattingWith.uid].sort()
        };
        if (chattingGroup) payload.groupId = chattingGroup.id;
        else payload.to = chattingWith.uid;
        await db.collection("messages").add(payload);
      } catch (e) { showToast("Voice failed"); }
    };
    mediaRecorder.start();
    isRecording = true;
    showToast("Recording… tap mic again to send");
  } catch (e) { showToast("Microphone permission needed"); }
}

/* ---------- Profile / Drawer ---------- */
function updateProfileUI() {
  if (!me) return;
  var name = me.name || "User";
  document.getElementById("profileName").textContent = name;
  document.getElementById("profileStatus").textContent = me.online ? "online" : "last seen " + timeAgo(me.lastSeen);
  document.getElementById("profileAbout").textContent = me.about || "Hey there! I am using Easy Talkers";
  document.getElementById("profileUsername").textContent = me.username ? "@" + me.username : "—";
  document.getElementById("profilePhone").textContent = me.phone || "—";
  var av = document.getElementById("profileAvatar");
  if (me.photoURL) av.innerHTML = '<img src="' + escapeHtml(me.photoURL) + '" alt="">';
  else av.textContent = initials(name);
  var navAv = document.getElementById("navProfileAvatar");
  if (navAv) {
    if (me.photoURL) navAv.innerHTML = '<img src="' + escapeHtml(me.photoURL) + '" style="width:100%;height:100%;object-fit:cover;border-radius:50%" alt="">';
    else navAv.textContent = initials(name).charAt(0);
  }
  document.getElementById("menuName").textContent = name;
  document.getElementById("menuEmail").textContent = me.email || "";
  var mav = document.getElementById("menuAvatar");
  if (me.photoURL) mav.innerHTML = '<img src="' + escapeHtml(me.photoURL) + '" alt="">';
  else mav.textContent = initials(name);
}

function openChatProfile() {
  if (chattingGroup) openGroupProfile(chattingGroup);
  else if (chattingWith) openUserProfile(chattingWith);
}

function openUserProfile(u) {
  document.getElementById("drawerTitle").textContent = "Profile";
  document.getElementById("drawerBody").innerHTML =
    '<div class="drawer-profile">' + avatarHtml(u, "huge") +
    "<h3>" + escapeHtml(u.name || "User") + "</h3>" +
    '<p class="sub">' + escapeHtml(formatLastSeen(u)) + "</p>" +
    '<p class="sub">' + escapeHtml(u.about || "") + "</p>" +
    '<div class="drawer-actions">' +
    '<button onclick="openUserChat(\'' + u.uid + '\');closeDrawer()">Message</button>' +
    '<button onclick="startCall(false)">Voice call</button>' +
    '<button onclick="startCall(true)">Video call</button>' +
    '<button onclick="togglePinChat(\'' + u.uid + '\');closeDrawer()">' + (pinnedChats.has(u.uid) ? 'Unpin chat' : 'Pin chat') + '</button>' +
    '<button onclick="toggleMuteChat(\'' + u.uid + '\');closeDrawer()">' + (mutedChats.has(u.uid) ? 'Unmute' : 'Mute') + '</button>' +
    '<button onclick="toggleBlockUser(\'' + u.uid + '\');closeDrawer()">' + (blockedUsers.has(u.uid) ? 'Unblock' : 'Block user') + '</button>' +
    '<button onclick="requestAppNotifications()">Enable notifications</button></div></div>';
  document.getElementById("profileDrawer").classList.add("open");
}

function openGroupProfile(g) {
  currentGroupForAdd = g;
  var members = (g.members || []).map(function (uid) {
    return allUsers.find(function (u) { return u.uid === uid; });
  }).filter(Boolean);
  document.getElementById("drawerTitle").textContent = "Group info";
  document.getElementById("drawerBody").innerHTML =
    '<div class="drawer-profile"><div class="avatar huge">' + escapeHtml(initials(g.name)) + "</div>" +
    "<h3>" + escapeHtml(g.name || "Group") + "</h3>" +
    '<p class="sub">' + members.length + " members</p>" +
    '<div class="drawer-actions">' +
    '<button onclick="openAddMembers()">Add members</button>' +
    '<button onclick="togglePinChat(\'g_' + g.id + '\');closeDrawer()">' + (pinnedChats.has('g_' + g.id) ? 'Unpin' : 'Pin group') + '</button>' +
    '<button onclick="toggleMuteChat(\'g_' + g.id + '\');closeDrawer()">' + (mutedChats.has('g_' + g.id) ? 'Unmute' : 'Mute group') + '</button>' +
    '<button onclick="closeDrawer()">Close</button></div>' +
    '<div class="member-list"><h4>Members</h4>' +
    members.map(function (u) {
      return '<div class="list-item" style="padding:8px 0">' + avatarHtml(u, "small") +
        '<div class="meta"><span class="name">' + escapeHtml(u.name || "User") + "</span>" +
        '<span class="preview" style="font-size:11px">' + (u.uid === (me && me.uid) ? "You" : (u.online ? "online" : "")) +
        "</span></div></div>";
    }).join("") + "</div></div>";
  document.getElementById("profileDrawer").classList.add("open");
}

function closeDrawer() { document.getElementById("profileDrawer").classList.remove("open"); }

/* ---------- Add members ---------- */
function openAddMembers() {
  if (!currentGroupForAdd) return;
  pendingAddMembers = new Set();
  var existing = new Set(currentGroupForAdd.members || []);
  var list = document.getElementById("addMemberList");
  var candidates = allUsers.filter(function (u) { return u.uid !== me.uid && !existing.has(u.uid); });
  list.innerHTML = candidates.length
    ? candidates.map(function (u) {
        return '<label class="pick-item" data-uid="' + u.uid + '">' +
          '<input type="checkbox" onchange="togglePendingMember(\'' + u.uid + '\', this.checked)">' +
          avatarHtml(u, "small") + '<span class="name">' + escapeHtml(u.name || "User") + "</span></label>";
      }).join("")
    : '<div style="padding:20px;text-align:center;color:var(--text-muted);font-size:13px">No more contacts to add</div>';
  document.getElementById("addMembersModal").classList.add("open");
}

function togglePendingMember(uid, checked) {
  if (checked) pendingAddMembers.add(uid); else pendingAddMembers.delete(uid);
  var el = document.querySelector('.pick-item[data-uid="' + uid + '"]');
  if (el) el.classList.toggle("selected", checked);
}

async function confirmAddMembers() {
  if (!currentGroupForAdd || pendingAddMembers.size === 0) { showToast("Select at least one contact"); return; }
  var ids = Array.from(pendingAddMembers);
  try {
    await db.collection("groups").doc(currentGroupForAdd.id).update({
      members: firebase.firestore.FieldValue.arrayUnion.apply(null, ids)
    });
    showToast("Added " + ids.length + " member" + (ids.length > 1 ? "s" : ""));
    closeAddMembers();
    var snap = await db.collection("groups").doc(currentGroupForAdd.id).get();
    if (snap.exists) {
      currentGroupForAdd = Object.assign({ id: snap.id }, snap.data());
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
  var list = document.getElementById("memberPickList");
  var users = allUsers.filter(function (u) { return u.uid !== (me && me.uid); });
  list.innerHTML = users.map(function (u) {
    return '<label class="pick-item" data-uid="' + u.uid + '">' +
      '<input type="checkbox" class="create-member-cb" value="' + u.uid + '">' +
      avatarHtml(u, "small") + '<span class="name">' + escapeHtml(u.name || "User") + "</span></label>";
  }).join("");
  document.getElementById("groupNameInput").value = "";
  document.getElementById("createGroupModal").classList.add("open");
}
function closeCreateGroup() { document.getElementById("createGroupModal").classList.remove("open"); }

async function createGroup() {
  var name = document.getElementById("groupNameInput").value.trim();
  if (!name) { showToast("Enter a group name"); return; }
  var checked = Array.prototype.map.call(document.querySelectorAll(".create-member-cb:checked"), function (c) { return c.value; });
  try {
    var members = [me.uid].concat(checked);
    var ref = await db.collection("groups").add({
      name: name, members: members, createdBy: me.uid,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    var key = "g_" + ref.id;
    recentChats[key] = {
      lastText: "Group created · " + members.length + " members",
      lastAt: Date.now()
    };
    localStorage.setItem("et_recent", JSON.stringify(recentChats));
    showToast("Group created");
    closeCreateGroup();
    // Snapshot may lag — push local copy so Groups filter shows it immediately
    if (!groups.find(function (g) { return g.id === ref.id; })) {
      groups.push({ id: ref.id, name: name, members: members, createdBy: me.uid });
    }
    renderChatList();
    openGroupChat(ref.id);
  } catch (e) { console.error(e); showToast("Failed to create group"); }
}

/* ---------- New Chat / Edit Profile ---------- */
function openNewChat() {
  var list = document.getElementById("newChatList");
  var users = allUsers.filter(function (u) { return u.uid !== (me && me.uid); });
  list.innerHTML = users.map(function (u) {
    return '<div class="list-item" onclick="openUserChat(\'' + u.uid + '\');closeNewChat()">' +
      avatarHtml(u) + '<div class="meta"><span class="name">' + escapeHtml(u.name || "User") + "</span>" +
      '<span class="preview">' + escapeHtml(u.about || u.email || "") + "</span></div></div>";
  }).join("");
  document.getElementById("newChatModal").classList.add("open");
}
function closeNewChat() { document.getElementById("newChatModal").classList.remove("open"); }

function openEditProfile() {
  if (!me) return;
  document.getElementById("editName").value = me.name || "";
  document.getElementById("editAbout").value = me.about || "";
  document.getElementById("editUsername").value = me.username || "";
  var av = document.getElementById("editAvatar");
  if (me.photoURL) av.innerHTML = '<img src="' + escapeHtml(me.photoURL) + '" alt="">';
  else av.textContent = initials(me.name);
  document.getElementById("editProfileModal").classList.add("open");
}
function closeEditProfile() { document.getElementById("editProfileModal").classList.remove("open"); }

async function saveProfile() {
  if (!me) return;
  var name = document.getElementById("editName").value.trim();
  var about = document.getElementById("editAbout").value.trim();
  var username = document.getElementById("editUsername").value.trim().replace(/^@/, "");
  try {
    await db.collection("users").doc(me.uid).set({ name: name, about: about, username: username }, { merge: true });
    if (auth.currentUser) await auth.currentUser.updateProfile({ displayName: name });
    showToast("Profile updated");
    closeEditProfile();
  } catch (e) { showToast("Update failed"); }
}

async function changeProfilePic(input) {
  var file = input.files && input.files[0];
  input.value = "";
  if (!file || !me) return;
  showToast("Uploading photo…");
  try {
    var path = "avatars/" + me.uid + "_" + Date.now();
    var ref = storage.ref(path);
    await ref.put(file);
    var url = await ref.getDownloadURL();
    await db.collection("users").doc(me.uid).set({ photoURL: url }, { merge: true });
    if (auth.currentUser) await auth.currentUser.updateProfile({ photoURL: url });
    showToast("Photo updated");
  } catch (e) { console.error(e); showToast("Photo upload failed"); }
}

function openSideMenu() { document.getElementById("sideMenu").classList.add("open"); }
function closeSideMenu() { document.getElementById("sideMenu").classList.remove("open"); }

/* ========== WebRTC Calls (Firestore signaling) ========== */
var pc = null;
var localStream = null;
var remoteStream = null;
var currentCallId = null;
var currentCallVideo = false;
var callRole = null;
var unsubCallDoc = null;
var unsubCallCandidates = null;
var unsubIncomingCalls = null;
var callTimerInterval = null;
var callStartedAt = 0;
var callPeerUid = null;
var iceServers = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
  ]
};

function showCallOverlay(peerUser, statusText, mode) {
  var overlay = document.getElementById("callOverlay");
  if (!overlay) return;
  overlay.classList.remove("hidden");
  document.getElementById("callPeerName").textContent = (peerUser && peerUser.name) || "User";
  document.getElementById("callStatusText").textContent = statusText || "Calling…";
  var av = document.getElementById("callPeerAvatar");
  if (peerUser && peerUser.photoURL) av.innerHTML = '<img src="' + escapeHtml(peerUser.photoURL) + '" alt="">';
  else av.textContent = initials((peerUser && peerUser.name) || "U");
  document.getElementById("callActionsOutgoing").classList.toggle("hidden", mode !== "outgoing");
  document.getElementById("callActionsIncoming").classList.toggle("hidden", mode !== "incoming");
  document.getElementById("callActionsActive").classList.toggle("hidden", mode !== "active");
  document.getElementById("callTimer").hidden = mode !== "active";
  var camBtn = document.getElementById("callCamBtn");
  if (camBtn) camBtn.style.display = currentCallVideo ? "flex" : "none";
}

function hideCallOverlay() {
  var overlay = document.getElementById("callOverlay");
  if (!overlay) return;
  overlay.classList.add("hidden");
  var remote = document.getElementById("callRemoteVideo");
  var local = document.getElementById("callLocalVideo");
  if (remote) { remote.srcObject = null; remote.classList.remove("has-stream"); }
  if (local) { local.srcObject = null; local.classList.remove("show"); }
  stopCallTimer();
}

function startCallTimer() {
  callStartedAt = Date.now();
  var el = document.getElementById("callTimer");
  if (el) el.hidden = false;
  stopCallTimer();
  callTimerInterval = setInterval(function () {
    var s = Math.floor((Date.now() - callStartedAt) / 1000);
    var m = Math.floor(s / 60);
    s = s % 60;
    if (el) el.textContent = (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
  }, 1000);
}
function stopCallTimer() {
  if (callTimerInterval) clearInterval(callTimerInterval);
  callTimerInterval = null;
}

function cleanupCallMedia() {
  if (localStream) {
    localStream.getTracks().forEach(function (t) { t.stop(); });
    localStream = null;
  }
  if (pc) {
    try { pc.close(); } catch (_) {}
    pc = null;
  }
  remoteStream = null;
  if (unsubCallDoc) { try { unsubCallDoc(); } catch (_) {} unsubCallDoc = null; }
  if (unsubCallCandidates) { try { unsubCallCandidates(); } catch (_) {} unsubCallCandidates = null; }
}

async function getLocalMedia(video) {
  return navigator.mediaDevices.getUserMedia({
    audio: true,
    video: video ? { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } } : false
  });
}

function createPeerConnection(callId) {
  pc = new RTCPeerConnection(iceServers);
  remoteStream = new MediaStream();
  var remoteVideo = document.getElementById("callRemoteVideo");
  if (remoteVideo) remoteVideo.srcObject = remoteStream;

  pc.ontrack = function (ev) {
    ev.streams[0].getTracks().forEach(function (track) {
      remoteStream.addTrack(track);
    });
    if (remoteVideo) {
      remoteVideo.classList.add("has-stream");
      remoteVideo.play().catch(function () {});
    }
  };

  pc.onicecandidate = function (ev) {
    if (!ev.candidate || !callId || !me) return;
    db.collection("calls").doc(callId).collection("candidates").add({
      candidate: ev.candidate.toJSON(),
      from: me.uid,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    }).catch(function () {});
  };

  pc.onconnectionstatechange = function () {
    if (!pc) return;
    if (pc.connectionState === "connected") {
      if (window._callLogMeta) {
        window._callLogMeta.answered = true;
        if (!window._callLogMeta.connectedAt) window._callLogMeta.connectedAt = Date.now();
      }
      var peer = allUsers.find(function (u) { return u.uid === callPeerUid; }) || { name: document.getElementById("callPeerName").textContent };
      showCallOverlay(peer, currentCallVideo ? "Video call" : "Connected", "active");
      startCallTimer();
    }
  };

  if (localStream) {
    localStream.getTracks().forEach(function (track) {
      pc.addTrack(track, localStream);
    });
  }
  return pc;
}

function listenCallCandidates(callId, myUid) {
  if (unsubCallCandidates) { try { unsubCallCandidates(); } catch (_) {} }
  unsubCallCandidates = db.collection("calls").doc(callId).collection("candidates")
    .onSnapshot(function (snap) {
      snap.docChanges().forEach(function (change) {
        if (change.type !== "added") return;
        var data = change.doc.data();
        if (!data || data.from === myUid || !data.candidate || !pc) return;
        pc.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(function () {});
      });
    });
}

async function startCall(video) {
  if (!me) return;
  var peer = chattingWith;
  if (!peer) {
    showToast("Open a 1-to-1 chat first");
    return;
  }
  if (currentCallId) {
    showToast("Already in a call");
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showToast("Calls not supported in this browser");
    return;
  }

  currentCallVideo = !!video;
  callRole = "caller";
  callPeerUid = peer.uid;
  window._callLogMeta = {
    peerUid: peer.uid,
    isVideo: !!video,
    role: "caller",
    answered: false,
    startedAt: Date.now(),
    connectedAt: 0,
    callId: null
  };
  window._callLogWritten = false;
  showCallOverlay(peer, video ? "Video calling…" : "Calling…", "outgoing");

  try {
    localStream = await getLocalMedia(video);
    var localVideo = document.getElementById("callLocalVideo");
    if (video && localVideo) {
      localVideo.srcObject = localStream;
      localVideo.classList.add("show");
      localVideo.play().catch(function () {});
    }

    var callRef = db.collection("calls").doc();
    currentCallId = callRef.id;
    if (window._callLogMeta) window._callLogMeta.callId = currentCallId;
    createPeerConnection(currentCallId);

    var offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: !!video });
    await pc.setLocalDescription(offer);

    await callRef.set({
      from: me.uid,
      to: peer.uid,
      type: video ? "video" : "audio",
      status: "ringing",
      offer: { type: offer.type, sdp: offer.sdp },
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    listenCallCandidates(currentCallId, me.uid);

    unsubCallDoc = callRef.onSnapshot(async function (snap) {
      if (!snap.exists) { endCall(true); return; }
      var data = snap.data();
      if (data.status === "ended" || data.status === "rejected") {
        showToast(data.status === "rejected" ? "Call declined" : "Call ended");
        endCall(true);
        return;
      }
      if (data.answer && pc && !pc.currentRemoteDescription) {
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
        } catch (e) { console.error(e); }
      }
    });
  } catch (e) {
    console.error(e);
    showToast(e.name === "NotAllowedError" ? "Microphone/camera permission denied" : "Could not start call");
    endCall(true);
  }
}

function listenIncomingCalls() {
  if (!me || !db) return;
  if (unsubIncomingCalls) { try { unsubIncomingCalls(); } catch (_) {} }
  unsubIncomingCalls = db.collection("calls")
    .where("to", "==", me.uid)
    .where("status", "==", "ringing")
    .onSnapshot(function (snap) {
      snap.docChanges().forEach(function (change) {
        if (change.type !== "added") return;
        if (currentCallId) return;
        var data = change.doc.data();
        var id = change.doc.id;
        var t = data.createdAt && data.createdAt.toMillis ? data.createdAt.toMillis() : 0;
        if (t && Date.now() - t > 60000) return;
        incomingCall(id, data);
      });
    }, function (err) { console.error("incoming calls", err); });
}

function incomingCall(callId, data) {
  currentCallId = callId;
  currentCallVideo = data.type === "video";
  callRole = "callee";
  callPeerUid = data.from;
  window._callLogMeta = {
    peerUid: data.from,
    isVideo: data.type === "video",
    role: "callee",
    answered: false,
    startedAt: Date.now(),
    connectedAt: 0,
    callId: callId
  };
  window._callLogWritten = false;
  var peer = allUsers.find(function (u) { return u.uid === data.from; }) || { uid: data.from, name: "Incoming call" };
  showCallOverlay(peer, currentCallVideo ? "Incoming video call…" : "Incoming call…", "incoming");
  window._pendingCallOffer = data.offer;
}

async function acceptCall() {
  if (!currentCallId || !window._pendingCallOffer) return;
  var callId = currentCallId;
  var offer = window._pendingCallOffer;
  try {
    localStream = await getLocalMedia(currentCallVideo);
    var localVideo = document.getElementById("callLocalVideo");
    if (currentCallVideo && localVideo) {
      localVideo.srcObject = localStream;
      localVideo.classList.add("show");
      localVideo.play().catch(function () {});
    }
    createPeerConnection(callId);
    await pc.setRemoteDescription(new RTCSessionDescription(offer));
    var answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await db.collection("calls").doc(callId).update({
      status: "active",
      answer: { type: answer.type, sdp: answer.sdp }
    });
    listenCallCandidates(callId, me.uid);
    if (window._callLogMeta) {
      window._callLogMeta.answered = true;
      window._callLogMeta.connectedAt = Date.now();
    }
    showCallOverlay(
      allUsers.find(function (u) { return u.uid === callPeerUid; }) || { name: "User" },
      currentCallVideo ? "Video call" : "Connected",
      "active"
    );
    startCallTimer();
    unsubCallDoc = db.collection("calls").doc(callId).onSnapshot(function (snap) {
      if (!snap.exists) { endCall(true); return; }
      var d = snap.data();
      if (d.status === "ended" || d.status === "rejected") endCall(true);
    });
  } catch (e) {
    console.error(e);
    showToast(e.name === "NotAllowedError" ? "Permission denied" : "Could not answer call");
    rejectCall();
  }
}

async function rejectCall() {
  if (currentCallId) {
    try { await db.collection("calls").doc(currentCallId).update({ status: "rejected" }); } catch (_) {}
  }
  await writeCallLogOnce("rejected");
  endCall(true, true);
}

async function endCall(silent, alreadyLogged) {
  var id = currentCallId;
  var meta = window._callLogMeta;
  if (id && !silent) {
    try { await db.collection("calls").doc(id).update({ status: "ended" }); } catch (_) {}
  }
  if (!alreadyLogged && meta && meta.peerUid && me) {
    var status = "cancelled";
    if (meta.answered) status = "ended";
    else if (silent && meta.role === "callee" && !meta.answered) status = "missed";
    else if (silent && meta.role === "caller" && !meta.answered) status = "cancelled";
    else if (meta.role === "callee" && !meta.answered) status = "missed";
    else status = meta.answered ? "ended" : "cancelled";
    try { await writeCallLogOnce(status); } catch (e) { console.warn(e); }
  }
  cleanupCallMedia();
  currentCallId = null;
  callRole = null;
  callPeerUid = null;
  window._pendingCallOffer = null;
  window._callLogMeta = null;
  window._callLogWritten = false;
  hideCallOverlay();
}

/** Write at most ONE call log message per call (shared across both devices). */
async function writeCallLogOnce(status) {
  if (!me || !db) return;
  if (window._callLogWritten) return;
  window._callLogWritten = true;

  var meta = window._callLogMeta;
  if (!meta || !meta.peerUid) return;

  var callId = currentCallId || meta.callId || null;
  var duration = 0;
  if (meta.answered && meta.connectedAt) {
    duration = Math.max(0, Math.round((Date.now() - meta.connectedAt) / 1000));
  }
  var isVideo = !!meta.isVideo;
  var kind = isVideo ? "Video call" : "Voice call";
  var text = kind;
  if (status === "missed") text = "Missed " + kind.toLowerCase();
  else if (status === "rejected") text = kind + " declined";
  else if (status === "cancelled") text = kind + " cancelled";
  else if (duration > 0) {
    var min = Math.floor(duration / 60), sec = duration % 60;
    text = kind + " · " + (min ? min + "m " : "") + sec + "s";
  } else if (status === "ended") {
    text = kind;
  }

  var peer = meta.peerUid;
  var fromUid = me.uid;
  // Prefer system-style: from = caller for consistency
  if (meta.role === "callee") {
    // keep from as me so bubble attribution is fine; type call is centered in UI
  }

  // Atomic claim on calls/{id}.chatLogWritten so only one device posts
  if (callId) {
    try {
      var claimed = await db.runTransaction(async function (tx) {
        var ref = db.collection("calls").doc(callId);
        var snap = await tx.get(ref);
        if (!snap.exists) return false;
        var d = snap.data() || {};
        if (d.chatLogWritten) return false;
        tx.update(ref, {
          chatLogWritten: true,
          chatLogStatus: status,
          chatLogDuration: duration,
          chatLogText: text
        });
        return true;
      });
      if (!claimed) {
        // Other device already wrote the chat log
        return;
      }
    } catch (e) {
      console.warn("call log claim", e);
      // fall through once — still guard with local flag
    }
  }

  var payload = {
    from: fromUid,
    to: peer,
    type: "call",
    callType: isVideo ? "video" : "audio",
    callStatus: status,
    duration: duration,
    text: text,
    callId: callId || "",
    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
    participants: [me.uid, peer].sort()
  };
  await db.collection("messages").add(payload);

  recentChats[peer] = { lastText: text, lastAt: Date.now() };
  try { localStorage.setItem("et_recent", JSON.stringify(recentChats)); } catch (_) {}
  if (typeof renderChatList === "function") renderChatList();
}

function toggleCallMute() {
  if (!localStream) return;
  var audio = localStream.getAudioTracks()[0];
  if (!audio) return;
  audio.enabled = !audio.enabled;
  var btn = document.getElementById("callMuteBtn");
  if (btn) {
    btn.classList.toggle("muted", !audio.enabled);
    btn.textContent = audio.enabled ? "🎤" : "🔇";
  }
}

function toggleCallCamera() {
  if (!localStream || !currentCallVideo) return;
  var video = localStream.getVideoTracks()[0];
  if (!video) return;
  video.enabled = !video.enabled;
  var btn = document.getElementById("callCamBtn");
  if (btn) btn.classList.toggle("muted", !video.enabled);
}

function onSearch() {
  if (currentTab === "chats") renderChatList();
  else if (currentTab === "contacts") renderContactsList();
}

/* ---------- Privacy ---------- */
function openPrivacySettings() {
  var p = (me && me.privacy) || {};
  try {
    var local = JSON.parse(localStorage.getItem("et_privacy") || "{}");
    p = Object.assign({}, local, p);
  } catch (_) {}
  document.getElementById("privacyLastSeen").value = p.lastSeen || "everyone";
  document.getElementById("privacyPhoto").value = p.photo || "everyone";
  document.getElementById("privacyAbout").value = p.about || "everyone";
  document.getElementById("privacyReadReceipts").checked = p.readReceipts !== false;
  document.getElementById("privacyShowOnline").checked = p.showOnline !== false;
  document.getElementById("privacySettingsModal").classList.add("open");
}
function closePrivacySettings() { document.getElementById("privacySettingsModal").classList.remove("open"); }

async function savePrivacyPrefs() {
  var privacy = {
    lastSeen: document.getElementById("privacyLastSeen").value,
    photo: document.getElementById("privacyPhoto").value,
    about: document.getElementById("privacyAbout").value,
    readReceipts: document.getElementById("privacyReadReceipts").checked,
    showOnline: document.getElementById("privacyShowOnline").checked
  };
  localStorage.setItem("et_privacy", JSON.stringify(privacy));
  if (me && db) {
    try {
      await db.collection("users").doc(me.uid).set({ privacy: privacy }, { merge: true });
      me.privacy = privacy;
    } catch (e) { console.error(e); }
  }
  showToast("Privacy updated");
}

/* ---------- Data & Storage ---------- */
function openDataSettings() {
  try {
    var d = JSON.parse(localStorage.getItem("et_data") || "{}");
    document.getElementById("dlPhotos").checked = d.photos !== false;
    document.getElementById("dlAudio").checked = d.audio !== false;
    document.getElementById("dlDocs").checked = !!d.docs;
    document.getElementById("dlCompress").checked = !!d.compress;
  } catch (_) {}
  var size = 0;
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      size += (localStorage.getItem(k) || "").length;
    }
  } catch (_) {}
  var kb = (size / 1024).toFixed(1);
  document.getElementById("cacheInfo").textContent = "Local cache size: ~" + kb + " KB";
  document.getElementById("dataSettingsModal").classList.add("open");
}
function closeDataSettings() { document.getElementById("dataSettingsModal").classList.remove("open"); }
function saveDataPrefs() {
  localStorage.setItem("et_data", JSON.stringify({
    photos: document.getElementById("dlPhotos").checked,
    audio: document.getElementById("dlAudio").checked,
    docs: document.getElementById("dlDocs").checked,
    compress: document.getElementById("dlCompress").checked
  }));
  showToast("Data settings saved");
}
function clearLocalCache() {
  var keep = ["et_theme", "et_chat_bg", "et_wallpaper", "et_custom_wall", "et_privacy", "et_data", "et_power", "et_lang", "et_folders", "et_notif"];
  var saved = {};
  keep.forEach(function (k) { saved[k] = localStorage.getItem(k); });
  localStorage.clear();
  Object.keys(saved).forEach(function (k) { if (saved[k] != null) localStorage.setItem(k, saved[k]); });
  unreadMap = {}; recentChats = {};
  showToast("Cache cleared");
  openDataSettings();
}

/* ---------- Chat Folders ---------- */
var chatFolders = [];
try { chatFolders = JSON.parse(localStorage.getItem("et_folders") || "[]"); } catch (_) {}

function openFoldersSettings() {
  renderFoldersList();
  document.getElementById("foldersSettingsModal").classList.add("open");
}
function closeFoldersSettings() { document.getElementById("foldersSettingsModal").classList.remove("open"); }
function renderFoldersList() {
  var el = document.getElementById("foldersList");
  if (!el) return;
  if (!chatFolders.length) {
    el.innerHTML = '<p class="muted small">No folders yet</p>';
    return;
  }
  el.innerHTML = chatFolders.map(function (f, i) {
    return '<div class="list-item" style="padding:10px 0">' +
      '<div class="meta"><span class="name">📁 ' + escapeHtml(f.name) + '</span>' +
      '<span class="preview">' + ((f.chats && f.chats.length) || 0) + ' chats</span></div>' +
      '<button class="icon-btn" onclick="deleteFolder(' + i + ')" title="Delete">🗑</button></div>';
  }).join("");
}
function createFolder() {
  var name = document.getElementById("newFolderName").value.trim();
  if (!name) { showToast("Enter a folder name"); return; }
  chatFolders.push({ name: name, chats: [] });
  localStorage.setItem("et_folders", JSON.stringify(chatFolders));
  document.getElementById("newFolderName").value = "";
  renderFoldersList();
  showToast("Folder created");
}
function deleteFolder(i) {
  chatFolders.splice(i, 1);
  localStorage.setItem("et_folders", JSON.stringify(chatFolders));
  renderFoldersList();
  showToast("Folder removed");
}

/* ---------- Devices / Power / Language ---------- */
function openDevicesSettings() {
  var info = navigator.userAgent || "Browser";
  var short = info.length > 60 ? info.slice(0, 57) + "…" : info;
  document.getElementById("deviceInfo").textContent = short;
  var started = localStorage.getItem("et_session_start");
  if (!started) {
    started = new Date().toISOString();
    localStorage.setItem("et_session_start", started);
  }
  document.getElementById("sessionStarted").textContent = new Date(started).toLocaleString();
  document.getElementById("devicesSettingsModal").classList.add("open");
}
function closeDevicesSettings() { document.getElementById("devicesSettingsModal").classList.remove("open"); }

function openPowerSettings() {
  document.getElementById("powerStatus").checked = !!powerPrefs.status;
  document.getElementById("powerPresence").checked = !!powerPrefs.presence;
  document.getElementById("powerAnim").checked = !!powerPrefs.anim;
  document.getElementById("powerSettingsModal").classList.add("open");
}
function closePowerSettings() { document.getElementById("powerSettingsModal").classList.remove("open"); }
function savePowerPrefs() {
  powerPrefs = {
    status: document.getElementById("powerStatus").checked,
    presence: document.getElementById("powerPresence").checked,
    anim: document.getElementById("powerAnim").checked
  };
  localStorage.setItem("et_power", JSON.stringify(powerPrefs));
  document.body.classList.toggle("reduce-motion", !!powerPrefs.anim);
  startPresenceHeartbeat();
  showToast("Power settings saved");
}

function openLanguageSettings() {
  var lang = localStorage.getItem("et_lang") || "en";
  document.getElementById("langSelect").value = lang;
  document.getElementById("languageSettingsModal").classList.add("open");
}
function closeLanguageSettings() { document.getElementById("languageSettingsModal").classList.remove("open"); }
function saveLanguage() {
  var lang = document.getElementById("langSelect").value;
  localStorage.setItem("et_lang", lang);
  var labels = { en: "English", fr: "Français", es: "Español", pt: "Português", ha: "Hausa", yo: "Yorùbá", ig: "Igbo" };
  var lab = document.getElementById("langLabel");
  if (lab) lab.textContent = labels[lang] || "English";
  showToast("Language preference saved");
}

/* ---------- Auth state ---------- */
if (auth) auth.onAuthStateChanged(async function (user) {
  applyThemePrefs();
  if (user) {
    await upsertUser(user);
    me = { uid: user.uid, name: user.displayName, email: user.email, photoURL: user.photoURL };
    document.getElementById("authView").classList.add("hidden");
    document.getElementById("mainApp").classList.remove("hidden");
    startListeners();
    startPresenceHeartbeat();
    listenIncomingCalls();
    // FCM: if permission already granted, refresh token
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      registerFcmToken().catch(function (e) { console.warn(e); });
    }
    updateProfileUI();
    switchTab("chats");
    if (!localStorage.getItem("et_session_start")) {
      localStorage.setItem("et_session_start", new Date().toISOString());
    }
  } else {
    if (presenceTimer) clearInterval(presenceTimer);
    if (unsubIncomingCalls) { try { unsubIncomingCalls(); } catch (_) {} unsubIncomingCalls = null; }
    if (currentCallId) endCall(true);
    document.getElementById("authView").classList.remove("hidden");
    document.getElementById("mainApp").classList.add("hidden");
    me = null;
  }
});

window.addEventListener("beforeunload", function () {
  setOnline(false);
  if (currentCallId) {
    try { db.collection("calls").doc(currentCallId).update({ status: "ended" }); } catch (_) {}
  }
});
document.addEventListener("visibilitychange", function () {
  if (document.visibilityState === "visible") setOnline(true);
  else setOnline(false);
});

// Back button also closes new modals
(function () {
  var extra = ["privacySettingsModal", "dataSettingsModal", "foldersSettingsModal", "devicesSettingsModal", "powerSettingsModal", "languageSettingsModal", "textStatusModal"];
  // handled via existing popstate which loops known modals — extend by patching close on open check in lock
})();


/* Expose handlers for HTML onclick/onsubmit */

function startEditMessage() {
  var id = _msgMenuId;
  closeMsgMenu();
  if (!id) return;
  var m = (_lastMsgsCache || []).find(function (x) { return x.id === id; });
  if (!m || m.deletedForEveryone || m.type === "call") { showToast("Can't edit this message"); return; }
  if (m.type && m.type !== "text") { showToast("Only text messages can be edited"); return; }
  editingMsgId = id;
  var input = document.getElementById("msgInput");
  if (input) { input.value = m.text || ""; autoResize(input); input.focus(); }
  var bar = document.getElementById("editBar");
  if (bar) bar.classList.remove("hidden");
}
function cancelEditMessage(silent) {
  editingMsgId = null;
  var bar = document.getElementById("editBar");
  if (bar) bar.classList.add("hidden");
  if (!silent) {
    var input = document.getElementById("msgInput");
    if (input) { input.value = ""; autoResize(input); }
  }
}
function toggleChatSearch() {
  var bar = document.getElementById("chatSearchBar");
  if (!bar) return;
  bar.classList.toggle("hidden");
  if (bar.classList.contains("hidden")) {
    chatSearchQuery = "";
    var inp = document.getElementById("chatSearchInput");
    if (inp) inp.value = "";
    renderMessages(_lastMsgsCache || []);
  } else {
    var inp2 = document.getElementById("chatSearchInput");
    if (inp2) inp2.focus();
  }
}
function onChatSearch() {
  var inp = document.getElementById("chatSearchInput");
  chatSearchQuery = (inp && inp.value || "").trim().toLowerCase();
  renderMessages(_lastMsgsCache || []);
}
function markMessagesRead(msgs) {
  if (!me || !db || !msgs) return;
  msgs.forEach(function (m) {
    if (!m.id || m.from === me.uid) return;
    if (m.status === "read" || m.type === "call") return;
    var ok = false;
    if (chattingWith && !m.groupId && (m.from === chattingWith.uid || m.to === chattingWith.uid)) ok = true;
    if (chattingGroup && m.groupId === chattingGroup.id) ok = true;
    if (!ok) return;
    db.collection("messages").doc(m.id).update({ status: "read", readAt: firebase.firestore.FieldValue.serverTimestamp() }).catch(function () {});
  });
}
function extractUrls(text) {
  if (!text) return [];
  return text.match(/https?:\/\/[^\s<]+/gi) || [];
}
function linkifyAndPreview(text) {
  var safe = escapeHtml(text || "");
  var urls = extractUrls(text || "");
  urls.forEach(function (u) {
    var eu = escapeHtml(u);
    safe = safe.split(eu).join('<a href="' + eu + '" target="_blank" rel="noopener" style="color:#53bdeb;text-decoration:underline">' + eu + "</a>");
  });
  return safe + urls.slice(0, 2).map(function (u) {
    var host = "";
    try { host = new URL(u).hostname; } catch (_) { host = u; }
    return '<a class="link-preview" href="' + escapeHtml(u) + '" target="_blank" rel="noopener"><div class="lp-host">' + escapeHtml(host) + '</div><div class="lp-url">' + escapeHtml(u.length > 80 ? u.slice(0, 77) + "…" : u) + "</div></a>";
  }).join("");
}
function maybeNotifyIncoming(m) {
  if (!notifEnabled || !me || !m || m.from === me.uid) return;
  if (document.visibilityState === "visible") {
    if (chattingWith && m.from === chattingWith.uid && !m.groupId) return;
    if (chattingGroup && m.groupId === chattingGroup.id) return;
  }
  var key = m.groupId ? ("g_" + m.groupId) : m.from;
  if (mutedChats.has(key) || blockedUsers.has(m.from)) return;
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  var who = (allUsers.find(function (u) { return u.uid === m.from; }) || {}).name || "Someone";
  var body = m.type === "image" ? "📷 Photo" : m.type === "audio" ? "🎤 Voice" : m.type === "call" ? (m.text || "Call") : (m.text || "New message");
  try {
    var n = new Notification(who, { body: String(body).slice(0, 120), tag: "et-" + (m.id || key) });
    setTimeout(function () { try { n.close(); } catch (_) {} }, 5000);
  } catch (_) {}
}
function requestAppNotifications() {
  enablePushNotifications();
}

function saveVapidAndEnablePush() {
  var el = document.getElementById("sdVapidKey");
  var key = (el && el.value || "").trim();
  if (!key) {
    showToast("Paste your Firebase Web Push key first");
    return;
  }
  // strip accidental quotes/spaces
  key = key.replace(/^["']|["']$/g, "").trim();
  FCM_VAPID_KEY = key;
  localStorage.setItem("et_vapid", key);
  window.FCM_VAPID_KEY = key;
  var hint = document.getElementById("pushStatusHint");
  if (hint) hint.textContent = "Saving key… requesting permission…";
  enablePushNotifications().then(function () {
    if (hint) {
      var t = localStorage.getItem("et_fcm_token");
      hint.textContent = t
        ? "Notifications are on for this device."
        : "Permission may be blocked, or the key is wrong. Check the key and try again.";
    }
  }).catch(function () {
    if (hint) hint.textContent = "Could not enable. Check the key and try again.";
  });
}


async function enablePushNotifications() {
  if (!("Notification" in window)) {
    showToast("Notifications not supported on this browser");
    return;
  }
  if (!window.isSecureContext) {
    showToast("Push needs HTTPS");
    return;
  }
  try {
    var perm = await Notification.requestPermission();
    notifEnabled = perm === "granted";
    localStorage.setItem("et_push", notifEnabled ? "1" : "0");
    if (!notifEnabled) {
      showToast("Notifications denied");
      return;
    }
    var token = await registerFcmToken();
    if (token) showToast("Push notifications enabled");
    else showToast("Permission OK — add VAPID key for full push (see README)");
  } catch (e) {
    console.error(e);
    showToast("Could not enable notifications");
  }
}

async function registerFcmToken() {
  if (!me) return null;
  var msg = messaging || window.messaging;
  if (!msg) {
    try { msg = firebase.messaging(); messaging = msg; window.messaging = msg; } catch (e) {
      console.warn(e);
      return null;
    }
  }
  // Register service worker
  var reg = null;
  try {
    reg = await navigator.serviceWorker.register("/firebase-messaging-sw.js");
    await navigator.serviceWorker.ready;
  } catch (e) {
    console.warn("SW register failed, trying relative", e);
    try {
      reg = await navigator.serviceWorker.register("firebase-messaging-sw.js");
      await navigator.serviceWorker.ready;
    } catch (e2) {
      console.error("SW failed", e2);
      showToast("Service worker failed — host firebase-messaging-sw.js at site root");
      return null;
    }
  }

  var vapid = FCM_VAPID_KEY || window.FCM_VAPID_KEY || localStorage.getItem("et_vapid") || "";
  if (!vapid) {
    console.warn("Missing FCM VAPID key");
    // Still allow foreground/local notifications
    setupForegroundFcm(msg);
    return null;
  }

  try {
    var token = await msg.getToken({
      vapidKey: vapid,
      serviceWorkerRegistration: reg
    });
    if (!token) return null;
    await saveFcmToken(token);
    setupForegroundFcm(msg);
    // refresh token on change
    try {
      msg.onTokenRefresh(async function () {
        try {
          var t2 = await msg.getToken({ vapidKey: vapid, serviceWorkerRegistration: reg });
          if (t2) await saveFcmToken(t2);
        } catch (_) {}
      });
    } catch (_) {}
    return token;
  } catch (e) {
    console.error("getToken", e);
    showToast("FCM token failed — check VAPID key");
    return null;
  }
}

async function saveFcmToken(token) {
  if (!me || !db || !token) return;
  try {
    await db.collection("users").doc(me.uid).set({
      fcmTokens: firebase.firestore.FieldValue.arrayUnion(token),
      fcmTokenUpdatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    localStorage.setItem("et_fcm_token", token);
  } catch (e) {
    console.error("save token", e);
  }
}

function setupForegroundFcm(msg) {
  if (!msg || msg.__etForeground) return;
  msg.__etForeground = true;
  try {
    msg.onMessage(function (payload) {
      var n = (payload && payload.notification) || {};
      var d = (payload && payload.data) || {};
      var title = n.title || d.title || "Easy Talkers";
      var body = n.body || d.body || "New message";
      // If user is already viewing that chat, skip banner
      if (d.chatUid && chattingWith && chattingWith.uid === d.chatUid) return;
      if (d.groupId && chattingGroup && chattingGroup.id === d.groupId) return;
      if ("Notification" in window && Notification.permission === "granted") {
        try {
          var note = new Notification(title, { body: body, tag: d.tag || "et-fg" });
          setTimeout(function () { try { note.close(); } catch (_) {} }, 5000);
        } catch (_) {
          showToast(title + ": " + body);
        }
      } else {
        showToast(title + ": " + body);
      }
    });
  } catch (e) { console.warn(e); }
}

function setFcmVapidKey(key) {
  if (!key) return;
  FCM_VAPID_KEY = key.trim();
  localStorage.setItem("et_vapid", FCM_VAPID_KEY);
  window.FCM_VAPID_KEY = FCM_VAPID_KEY;
  showToast("VAPID key saved");
  enablePushNotifications();
}

async function toggleBlockUser(uid) {
  if (!me || !uid) return;
  var was = blockedUsers.has(uid);
  if (was) blockedUsers.delete(uid); else blockedUsers.add(uid);
  try { localStorage.setItem("et_blocked", JSON.stringify(Array.from(blockedUsers))); } catch (_) {}
  try { await db.collection("users").doc(me.uid).set({ blocked: Array.from(blockedUsers) }, { merge: true }); } catch (e) { console.error(e); }
  showToast(was ? "User unblocked" : "User blocked");
  if (!was && chattingWith && chattingWith.uid === uid) closeChat();
  renderCurrentTab();
}
function togglePinChat(key) {
  if (pinnedChats.has(key)) pinnedChats.delete(key); else pinnedChats.add(key);
  try { localStorage.setItem("et_pinned", JSON.stringify(Array.from(pinnedChats))); } catch (_) {}
  showToast(pinnedChats.has(key) ? "Chat pinned" : "Chat unpinned");
  renderChatList();
}
function toggleMuteChat(key) {
  if (mutedChats.has(key)) mutedChats.delete(key); else mutedChats.add(key);
  try { localStorage.setItem("et_muted", JSON.stringify(Array.from(mutedChats))); } catch (_) {}
  showToast(mutedChats.has(key) ? "Chat muted" : "Chat unmuted");
  renderChatList();
}

window.doLogin = doLogin;
window.refreshHomeHero = refreshHomeHero;
window.openAllChatRooms = openAllChatRooms;
window.openAllStatuses = openAllStatuses;
window.joinStage = joinStage;
window.startEditMessage = startEditMessage;
window.cancelEditMessage = cancelEditMessage;
window.toggleChatSearch = toggleChatSearch;
window.onChatSearch = onChatSearch;
window.toggleBlockUser = toggleBlockUser;
window.togglePinChat = togglePinChat;
window.toggleMuteChat = toggleMuteChat;
window.requestAppNotifications = requestAppNotifications;
window.enablePushNotifications = enablePushNotifications;
window.registerFcmToken = registerFcmToken;
window.setFcmVapidKey = setFcmVapidKey;
window.saveVapidAndEnablePush = saveVapidAndEnablePush;
window.deleteMessageForMe = deleteMessageForMe;
window.deleteMessageForEveryone = deleteMessageForEveryone;
window.showMsgMenu = showMsgMenu;
window.closeMsgMenu = closeMsgMenu;
window.onMsgTap = onMsgTap;
window.doRegister = doRegister;
window.showLogin = showLogin;
window.showSignup = showSignup;
window.logout = logout;
window.openSideMenu = openSideMenu;
window.closeSideMenu = closeSideMenu;
window.openNewChat = openNewChat;
window.openCreateGroup = openCreateGroup;
window.startCall = startCall;
window.endCall = endCall;
window.acceptCall = acceptCall;
window.rejectCall = rejectCall;
window.switchTab = switchTab;
window.setChatFilter = setChatFilter;
window.openSettingsPage = openSettingsPage;
window.closeSettingsPage = closeSettingsPage;

applyThemePrefs();

