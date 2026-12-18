const firebaseConfig={apiKey:"AIzaSyAChqhvE2euGLd7ByhAo_nGFZdItIkKZqM",authDomain:"easy-talkers.firebaseapp.com",projectId:"easy-talkers",storageBucket:"easy-talkers.firebasestorage.app",messagingSenderId:"533433245977",appId:"1:533433245977:web:82ffe12e9296d116a3e588"};
let auth,db,storage;try{firebase.initializeApp(firebaseConfig);auth=firebase.auth();db=firebase.firestore();storage=firebase.storage();db.enablePersistence({synchronizeTabs:true}).catch(()=>{})}catch(e){console.error(e)}
let me=null,allUsers=[],groups=[],statuses=[],chattingWith=null,chattingGroup=null;
let unsubUsers,unsubGroups,unsubStatus,unsubChat,unsubInbox,currentTab="chats",chatFilter="all";
let unreadMap={},recentChats={},favorites=new Set(),viewedStatuses=new Set();
let statusQueue=[],statusIdx=0,statusTimer=null,statusBgPick="#16a34a";
try{unreadMap=JSON.parse(localStorage.getItem("et_unread")||"{}");recentChats=JSON.parse(localStorage.getItem("et_recent")||"{}");favorites=new Set(JSON.parse(localStorage.getItem("et_favorites")||"[]"));viewedStatuses=new Set(JSON.parse(localStorage.getItem("et_viewed_status")||"[]"))}catch(_){}
let appTheme=localStorage.getItem("et_theme")||"light",chatBgColor=localStorage.getItem("et_chat_bg")||"#e9f7ee",chatWallpaper=localStorage.getItem("et_wallpaper")||"none",customWallpaperData=localStorage.getItem("et_custom_wall")||"";
const $=id=>document.getElementById(id);
function showToast(m){const t=$("toast");t.textContent=m;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2600)}
function escapeHtml(s){return String(s||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}
function initials(n){if(!n)return"?";const p=n.trim().split(/\s+/);return((p[0][0]||"")+(p[1]?p[1][0]:"")).toUpperCase()}
function avatarHtml(u,size=""){if(u&&u.photoURL)return`<div class="avatar ${size}"><img src="${escapeHtml(u.photoURL)}"></div>`;return`<div class="avatar ${size}">${escapeHtml(initials(u&&(u.name||u.displayName)||"?"))}</div>`}
function timeAgo(ts){if(!ts)return"";const d=ts.toDate?ts.toDate():new Date(ts),s=(Date.now()-d)/1000;if(s<60)return"now";if(s<3600)return Math.floor(s/60)+"m";if(s<86400)return Math.floor(s/3600)+"h";return d.toLocaleDateString(undefined,{day:"numeric",month:"short"})}
function formatTime(ts){const d=ts&&ts.toDate?ts.toDate():new Date(ts||Date.now());return d.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}
function openModal(id){$(id).classList.add("open")}function closeModal(id){$(id).classList.remove("open")}
function openSideMenu(){$("sideMenu").classList.add("open")}function closeSideMenu(){$("sideMenu").classList.remove("open")}

/* Theme */
function applyThemePrefs(){document.body.classList.toggle("theme-dark",appTheme==="dark");document.body.classList.toggle("theme-light",appTheme!=="dark");
 $("btnDark")?.classList.toggle("active",appTheme==="dark");$("btnLight")?.classList.toggle("active",appTheme==="light");
 const m=$("msgs");if(m){m.style.backgroundColor=chatBgColor;m.classList.toggle("wall-dots",chatWallpaper==="dots");
  m.style.backgroundImage=chatWallpaper==="custom"&&customWallpaperData?`url(${customWallpaperData})`:"";m.style.backgroundSize="cover"}}
function setAppTheme(t){appTheme=t;localStorage.setItem("et_theme",t);applyThemePrefs()}
function setChatBgColor(c){chatBgColor=c;localStorage.setItem("et_chat_bg",c);applyThemePrefs()}
function setWallpaper(w){chatWallpaper=w;localStorage.setItem("et_wallpaper",w);applyThemePrefs()}
function setCustomWallpaper(i){const f=i.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{customWallpaperData=r.result;localStorage.setItem("et_custom_wall",customWallpaperData);setWallpaper("custom")};r.readAsDataURL(f)}
function openChatSettings(){buildColorGrids();applyThemePrefs();openModal("chatSettingsModal")}
function buildColorGrids(){const cols=["#e9f7ee","#0b141a","#d9fdd3","#e3f2fd","#fce4ec","#fff8e1","#1a1a2e","#16213e","#1b4332","#efeae2","#16a34a","#7c4dff"];
 $("chatBgColors").innerHTML=cols.map(c=>`<button class="color-swatch ${c===chatBgColor?'active':''}" style="background:${c}" onclick="setChatBgColor('${c}');buildColorGrids()"></button>`).join("");
 $("statusBgColors").innerHTML=cols.slice(9).concat(["#00a884","#e91e63","#34b7f1"]).map(c=>`<button class="color-swatch ${c===statusBgPick?'active':''}" style="background:${c}" onclick="statusBgPick='${c}';buildColorGrids()"></button>`).join("")}

/* Auth */
function showLogin(){$("loginForm").classList.remove("hidden");$("signupForm").classList.add("hidden");$("authTitle").textContent="Welcome Back"}
function showSignup(){$("loginForm").classList.add("hidden");$("signupForm").classList.remove("hidden");$("authTitle").textContent="Create Account"}
async function doLogin(){try{await auth.signInWithEmailAndPassword($("loginEmail").value.trim(),$("loginPass").value)}catch(e){$("loginMsg").textContent=e.message.replace("Firebase: ","")}}
async function doRegister(){const name=$("signupName").value.trim(),email=$("signupEmail").value.trim(),pass=$("signupPass").value;
 if(!name||!email||pass.length<6)return $("signupMsg").textContent="Fill all fields, password 6+";
 try{const c=await auth.createUserWithEmailAndPassword(email,pass);await c.user.updateProfile({displayName:name});
 await db.collection("users").doc(c.user.uid).set({uid:c.user.uid,name,email,photoURL:"",about:"Hey there! I am using Easy Talkers",username:"",online:true,createdAt:firebase.firestore.FieldValue.serverTimestamp(),lastSeen:firebase.firestore.FieldValue.serverTimestamp()},{merge:true})}
 catch(e){$("signupMsg").textContent=e.message.replace("Firebase: ","")}}
function logout(){[unsubUsers,unsubGroups,unsubStatus,unsubChat,unsubInbox].forEach(f=>f&&f());setOnline(false);auth.signOut()}
function setOnline(v){if(me)db.collection("users").doc(me.uid).set({online:v,lastSeen:firebase.firestore.FieldValue.serverTimestamp()},{merge:true}).catch(()=>{})}
async function upsertUser(u){const ref=db.collection("users").doc(u.uid),snap=await ref.get();
 const d={uid:u.uid,email:u.email||"",name:u.displayName||(u.email||"").split("@")[0],online:true,lastSeen:firebase.firestore.FieldValue.serverTimestamp()};
 if(!snap.exists)Object.assign(d,{photoURL:u.photoURL||"",about:"Hey there! I am using Easy Talkers",username:"",createdAt:firebase.firestore.FieldValue.serverTimestamp()});
 await ref.set(d,{merge:true})}
auth.onAuthStateChanged(async user=>{
 if(!user){$("authView").classList.remove("hidden");$("mainApp").classList.add("hidden");return}
 await upsertUser(user);$("authView").classList.add("hidden");$("mainApp").classList.remove("hidden");
 applyThemePrefs();buildColorGrids();buildEmoji();startListeners();renderStatusBar();switchTab("chats");
 setInterval(()=>{if(document.visibilityState==="visible")setOnline(true)},45000);
});

/* Listeners + viewers count */
function startListeners(){
 unsubUsers=db.collection("users").onSnapshot(s=>{allUsers=[];s.forEach(d=>allUsers.push({id:d.id,...d.data()}));
  me=allUsers.find(u=>u.uid===auth.currentUser.uid)||me;updateViewersBar();renderCurrentTab();updateProfileUI();renderStatusBar()});
 unsubGroups=db.collection("groups").where("members","array-contains",auth.currentUser.uid).onSnapshot(s=>{groups=[];s.forEach(d=>groups.push({id:d.id,...d.data()}));renderCurrentTab()});
 unsubStatus=db.collection("statuses").onSnapshot(s=>{const day=Date.now()-864e5;statuses=[];s.forEach(d=>{const x={id:d.id,...d.data()};const t=x.createdAt?.toMillis?x.createdAt.toMillis():Date.now();if(t>=day)statuses.push(x)});renderStatusBar()});
 unsubInbox=db.collection("messages").where("participants","array-contains",auth.currentUser.uid).onSnapshot(s=>{
  s.forEach(d=>{const m=d.data(),key=m.groupId?"g_"+m.groupId:(m.from===me?.uid?m.to:m.from);if(!key)return;
   const at=m.createdAt?.toMillis?m.createdAt.toMillis():Date.now();
   if(!recentChats[key]||at>=recentChats[key].lastAt)recentChats[key]={lastText:m.text||(m.type==="image"?"Photo":m.type==="file"?"File":"Message"),lastAt:at};
   const open=(chattingWith&&key===chattingWith.uid)||(chattingGroup&&key==="g_"+chattingGroup.id);
   if(m.from!==me?.uid&&!open&&at>(unreadMap[key]?.lastAt||0))unreadMap[key]={count:(unreadMap[key]?.count||0)+1,lastAt:at}});
  localStorage.setItem("et_recent",JSON.stringify(recentChats));localStorage.setItem("et_unread",JSON.stringify(unreadMap));
  updateUnreadBadge();if(currentTab==="chats")renderChatList()});
}
function updateViewersBar(){
 const online=allUsers.filter(u=>u.online).length;
 const statusViewerIds=new Set();statuses.forEach(s=>(s.viewers||[]).forEach(id=>statusViewerIds.add(id)));
 const viewers=Math.max(online,statusViewerIds.size);
 if($("viewersCount"))$("viewersCount").textContent=viewers.toLocaleString();
 if($("onlineCount"))$("onlineCount").textContent=online.toLocaleString();
 if($("heroViewers"))$("heroViewers").textContent=viewers.toLocaleString()+" watching";
}

/* Status bar, always viewable */
function renderStatusBar(){
 const el=$("statusScroll"),bar=$("statusBar");if(!el)return;if(bar)bar.style.display="block";
 if(!me){el.innerHTML=`<div class="status-item" onclick="openStatusMenu()"><div class="status-ring my-status"><div class="avatar">+</div><span class="status-add">+</span></div><span class="status-label">My Status</span></div>`;return}
 const by={};statuses.forEach(s=>{(by[s.uid]=by[s.uid]||[]).push(s)});
 Object.values(by).forEach(a=>a.sort((x,y)=>(x.createdAt?.toMillis?.()||0)-(y.createdAt?.toMillis?.()||0)));
 const mine=by[me.uid]||[],ids=new Set();mine.forEach(s=>(s.viewers||[]).forEach(id=>ids.add(id)));
 const vc=ids.size;
 $("statusViewersCount").textContent=`👁 ${vc} viewer${vc===1?"":"s"}`;
 $("myStatusViewers").textContent=`My status: 👁 ${vc}`;
 updateViewersBar();
 let html=`<div class="status-item" onclick='${mine.length?`openStatusViewer(${JSON.stringify(mine.map(s=>s.id))})`:"openStatusMenu()"}'>
  ${mine.length?`<span class="viewer-badge">👁 ${vc}</span>`:""}
  <div class="status-ring ${mine.length?"":"my-status"}">${avatarHtml(me)}${mine.length?"":'<span class="status-add">+</span>'}</div>
  <span class="status-label">My Status</span></div>`;
 if(mine.length)html+=`<div class="status-item" onclick="openStatusMenu()"><div class="status-ring my-status"><div class="avatar" style="background:#eef2ee;color:#111">+</div></div><span class="status-label">Add</span></div>`;
 Object.keys(by).forEach(uid=>{if(uid===me.uid)return;const u=allUsers.find(x=>x.uid===uid);if(!u)return;
  const list=by[uid],viewed=list.every(s=>viewedStatuses.has(s.id));
  html+=`<div class="status-item" onclick='openStatusViewer(${JSON.stringify(list.map(s=>s.id))})'><div class="status-ring ${viewed?"viewed":""}">${avatarHtml(u)}</div><span class="status-label">${escapeHtml((u.name||"User").split(" ")[0])}</span></div>`});
 el.innerHTML=html;
}
function openStatusMenu(){openModal("statusMenuModal")}
async function postTextStatus(){const text=$("textStatusInput").value.trim();if(!text)return showToast("Write something first");
 await db.collection("statuses").add({uid:me.uid,type:"text",url:"",text,bg:statusBgPick,viewers:[],createdAt:firebase.firestore.FieldValue.serverTimestamp()});
 closeModal("textStatusModal");showToast("Status posted")}
function compress(file,max=1280,q=.72){return new Promise((res,rej)=>{const img=new Image(),url=URL.createObjectURL(file);
 img.onload=()=>{let w=img.width,h=img.height;if(w>max||h>max){if(w>=h){h=Math.round(h*max/w);w=max}else{w=Math.round(w*max/h);h=max}}
 const c=document.createElement("canvas");c.width=w;c.height=h;c.getContext("2d").drawImage(img,0,0,w,h);c.toBlob(b=>b?res(b):rej(),"image/jpeg",q);URL.revokeObjectURL(url)};
 img.onerror=rej;img.src=url})}
async function uploadStatus(input){const f=input.files[0];input.value="";if(!f||!me)return;showToast("Uploading status…");
 let blob=f;try{blob=await compress(f)}catch(_){}
 let url=null;for(const p of[`status/${me.uid}/${Date.now()}.jpg`,`statuses/${me.uid}/${Date.now()}.jpg`]){
  try{const snap=await storage.ref(p).put(blob,{contentType:"image/jpeg"});url=await snap.ref.getDownloadURL();break}catch(e){console.warn(e)}}
 if(!url){const small=await compress(f,640,.55);url=await new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.readAsDataURL(small)});
  if(url.length>900000)return showToast("Image too large, Storage blocked")}
 await db.collection("statuses").add({uid:me.uid,type:"image",url,text:"",bg:"",viewers:[],createdAt:firebase.firestore.FieldValue.serverTimestamp()});
 showToast("Status posted")}
function openStatusViewer(ids){statusQueue=ids.map(id=>statuses.find(s=>s.id===id)).filter(Boolean);if(!statusQueue.length)return;
 statusIdx=0;$("statusViewer").classList.remove("hidden");showStatusSlide()}
function showStatusSlide(){if(statusIdx>=statusQueue.length)return closeStatusViewer();
 const s=statusQueue[statusIdx],u=allUsers.find(x=>x.uid===s.uid)||{name:"User"};
 viewedStatuses.add(s.id);localStorage.setItem("et_viewed_status",JSON.stringify([...viewedStatuses]));
 if(me&&s.uid!==me.uid)db.collection("statuses").doc(s.id).update({viewers:firebase.firestore.FieldValue.arrayUnion(me.uid)}).catch(()=>{});
 hideStatusViewers();
 $("svProgress").innerHTML=statusQueue.map((_,i)=>`<div class="bar"><div class="fill" id="svFill${i}" style="width:${i<statusIdx?100:0}%"></div></div>`).join("");
 $("svUser").innerHTML=avatarHtml(u,"small")+` <strong>${escapeHtml(u.name||"User")}</strong>`;
 const b=$("svBody");b.style.backgroundImage=s.url?`url(${s.url})`:"";b.style.backgroundColor=s.url?"#000":(s.bg||"#16a34a");
 b.innerHTML=s.url?"":`<div style="font-weight:700">${escapeHtml(s.text||"Status")}</div>`;
 const vb=$("svViewersBtn"),vc=(s.viewers||[]).length;
 vb.style.display=s.uid===me.uid?"inline-flex":"none";vb.textContent=`👁 ${vc} viewer${vc===1?"":"s"}`;
 const fill=$("svFill"+statusIdx);requestAnimationFrame(()=>{if(fill){fill.style.transition="width 5s linear";fill.style.width="100%"}});
 clearTimeout(statusTimer);statusTimer=setTimeout(()=>{statusIdx++;showStatusSlide()},5000);
 b.onclick=()=>{clearTimeout(statusTimer);statusIdx++;showStatusSlide()}}
function showStatusViewers(){clearTimeout(statusTimer);const s=statusQueue[statusIdx],v=s?.viewers||[];
 $("svViewersList").innerHTML=v.length?v.map(uid=>{const u=allUsers.find(x=>x.uid===uid)||{name:"User"};
 return`<div class="list-item">${avatarHtml(u,"small")}<div class="meta"><span class="name">${escapeHtml(u.name)}</span></div></div>`}).join("")
 :'<div style="padding:20px;text-align:center">No viewers yet</div>';$("svViewersPanel").classList.remove("hidden")}
function hideStatusViewers(){$("svViewersPanel")?.classList.add("hidden")}
function closeStatusViewer(){clearTimeout(statusTimer);hideStatusViewers();$("statusViewer").classList.add("hidden");renderStatusBar()}

/* Tabs / lists */
function switchTab(tab){currentTab=tab;document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));
 document.querySelectorAll(".view").forEach(v=>v.classList.remove("active"));
 $({chats:"viewChats",contacts:"viewContacts",settings:"viewSettings",profile:"viewProfile"}[tab]).classList.add("active");
 $("headerTitle").textContent={chats:"Easy Talkers",contacts:"Contacts",settings:"Settings",profile:"Profile"}[tab];
 $("filterBar").style.display=tab==="chats"?"flex":"none";renderCurrentTab();if(tab==="chats")renderStatusBar()}
function setChatFilter(f){chatFilter=f;document.querySelectorAll(".chip").forEach(b=>b.classList.toggle("active",b.dataset.filter===f));renderChatList()}
function onSearch(){renderCurrentTab()}
function renderCurrentTab(){if(currentTab==="chats"){renderChatList();renderStatusBar()}else if(currentTab==="contacts")renderContactsList();else if(currentTab==="profile")updateProfileUI()}
function updateUnreadBadge(){const t=Object.values(unreadMap).reduce((a,x)=>a+(x.count||0),0),b=$("chatsBadge");b.hidden=!t;b.textContent=t>99?"99+":t}
function renderChatList(){const list=$("chatList");if(!list||!me)return;const q=($("searchInput").value||"").toLowerCase();let items=[];
 Object.keys(recentChats).forEach(k=>{if(k.startsWith("g_"))return;const u=allUsers.find(x=>x.uid===k);if(!u||u.uid===me.uid)return;
  const un=unreadMap[k]?.count||0;if(chatFilter==="unread"&&!un)return;if(chatFilter==="groups")return;if(q&&!u.name.toLowerCase().includes(q))return;
  items.push({type:"user",u,last:recentChats[k].lastText,at:recentChats[k].lastAt,un})});
 groups.forEach(g=>{const k="g_"+g.id,un=unreadMap[k]?.count||0;if(chatFilter==="unread"&&!un)return;if(q&&!g.name.toLowerCase().includes(q))return;
  items.push({type:"group",g,last:recentChats[k]?.lastText||"Group chat",at:recentChats[k]?.lastAt||0,un})});
 if(chatFilter==="all"&&!q)allUsers.forEach(u=>{if(u.uid!==me.uid&&!recentChats[u.uid])items.push({type:"user",u,last:u.about||"Tap to chat",at:u.lastSeen?.toMillis?.()||0,un:0})});
 items.sort((a,b)=>b.at-a.at);
 list.innerHTML=items.length?items.map(it=>it.type==="group"
  ?`<div class="list-item" onclick="openGroupChat('${it.g.id}')"><div class="avatar">${initials(it.g.name)}</div><div class="meta"><div class="name-row"><span class="name">👥 ${escapeHtml(it.g.name)}</span><span class="time">${timeAgo(it.at)}</span></div><div class="preview"><span>${escapeHtml(it.last)}</span>${it.un?`<span class="unread-badge">${it.un}</span>`:""}</div></div></div>`
  :`<div class="list-item" onclick="openUserChat('${it.u.uid}')">${avatarHtml(it.u)}${it.u.online?'<span class="online-dot"></span>':""}<div class="meta"><div class="name-row"><span class="name">${escapeHtml(it.u.name)}</span><span class="time">${timeAgo(it.at)}</span></div><div class="preview"><span>${escapeHtml(it.last)}</span>${it.un?`<span class="unread-badge">${it.un}</span>`:""}</div></div></div>`).join("")
  :'<div style="padding:36px;text-align:center;color:#888">No conversations yet</div>'}
function renderContactsList(){const q=($("searchInput").value||"").toLowerCase();
 const users=allUsers.filter(u=>u.uid!==me.uid&&(!q||u.name.toLowerCase().includes(q))).sort((a,b)=>(b.online-a.online)||((b.lastSeen?.toMillis?.()||0)-(a.lastSeen?.toMillis?.()||0)));
 $("contactsList").innerHTML=users.map(u=>`<div class="list-item" onclick="openUserChat('${u.uid}')">${avatarHtml(u)}${u.online?'<span class="online-dot"></span>':""}<div class="meta"><span class="name">${escapeHtml(u.name)}</span><div class="preview">${u.online?"online":"last seen "+timeAgo(u.lastSeen)}</div></div></div>`).join("")}

/* Chat */
function openUserChat(uid){chattingWith=allUsers.find(u=>u.uid===uid);chattingGroup=null;if(!chattingWith)return;
 unreadMap[uid]={count:0,lastAt:Date.now()};localStorage.setItem("et_unread",JSON.stringify(unreadMap));updateUnreadBadge();
 $("chatName").textContent=chattingWith.name;$("chatSub").textContent=chattingWith.online?"online":"last seen "+timeAgo(chattingWith.lastSeen);
 $("chatAvatar").outerHTML=avatarHtml(chattingWith,"small").replace('class="avatar small"','class="avatar small" id="chatAvatar"');
 showChat();listenMessages()}
function openGroupChat(id){chattingGroup=groups.find(g=>g.id===id);chattingWith=null;if(!chattingGroup)return;
 const k="g_"+id;unreadMap[k]={count:0,lastAt:Date.now()};updateUnreadBadge();
 $("chatName").textContent=chattingGroup.name;$("chatSub").textContent=(chattingGroup.members||[]).length+" members";
 showChat();listenMessages()}
function showChat(){$("emptyState").classList.add("hidden");$("chatView").classList.remove("hidden");$("rightPanel").classList.add("open");applyThemePrefs()}
function closeChat(){$("rightPanel").classList.remove("open");$("chatView").classList.add("hidden");$("emptyState").classList.remove("hidden");if(unsubChat)unsubChat()}
function listenMessages(){if(unsubChat)unsubChat();
 let q=db.collection("messages").orderBy("createdAt","asc");
 q=chattingGroup?q.where("groupId","==",chattingGroup.id):q.where("participants","array-contains",me.uid);
 unsubChat=q.onSnapshot(s=>{let html="";s.forEach(d=>{const m=d.data();
   if(!chattingGroup&&!(m.participants||[]).includes(chattingWith.uid))return;
   if(chattingGroup&&m.groupId!==chattingGroup.id)return;
   const out=m.from===me.uid,sender=allUsers.find(u=>u.uid===m.from);
   html+=`<div class="bubble ${out?"out":"in"}">${chattingGroup&&!out?`<div style="font-size:11px;font-weight:800;color:#16a34a">${escapeHtml(sender?.name||"User")}</div>`:""}
   ${m.type==="image"&&m.url?`<img src="${escapeHtml(m.url)}">`:escapeHtml(m.text||"")}
   <span class="time">${formatTime(m.createdAt)}${out?" ✓✓":""}</span></div>`});
  $("msgs").innerHTML=html||'<div style="text-align:center;color:#888;padding:30px">Say hello 👋</div>';
  $("msgs").scrollTop=$("msgs").scrollHeight})}
async function sendMessage(){const text=$("msgInput").value.trim();if(!text||(!chattingWith&&!chattingGroup))return;$("msgInput").value="";autoResize($("msgInput"));
 await db.collection("messages").add({text,type:"text",from:me.uid,to:chattingWith?chattingWith.uid:null,groupId:chattingGroup?chattingGroup.id:null,
 participants:chattingGroup?chattingGroup.members:[me.uid,chattingWith.uid],createdAt:firebase.firestore.FieldValue.serverTimestamp()})}
function autoResize(el){el.style.height="auto";el.style.height=Math.min(el.scrollHeight,100)+"px";const has=el.value.trim();$("sendBtn").classList.toggle("hidden",!has);$("micBtn").classList.toggle("hidden",!!has)}
function handleKey(e){if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendMessage()}}
function toggleAttachMenu(){$("attachMenu").classList.toggle("hidden")}
function toggleEmoji(){$("emojiPanel").classList.toggle("hidden")}
function buildEmoji(){$("emojiGrid").innerHTML=["😀","😂","😍","🥰","😎","🤔","😭","🔥","❤️","👍","🙏","🎉","💯","👀","😴","🤣"].map(e=>`<button onclick="msgInput.value+='${e}';autoResize(msgInput)">${e}</button>`).join("")}
function pickAttachment(t){toggleAttachMenu();(t==="camera"?$("camInput"):t==="document"?$("docInput"):$("fileInput")).click()}
async function handleFile(input){const f=input.files[0];input.value="";if(!f||(!chattingWith&&!chattingGroup))return;showToast("Uploading…");
 let blob=f;if(f.type.startsWith("image/"))try{blob=await compress(f,1280,.75)}catch(_){}
 const snap=await storage.ref(`chat/${me.uid}/${Date.now()}_${f.name}`).put(blob);const url=await snap.ref.getDownloadURL();
 await db.collection("messages").add({text:f.name,type:f.type.startsWith("image/")?"image":"file",url,from:me.uid,to:chattingWith?chattingWith.uid:null,
 groupId:chattingGroup?chattingGroup.id:null,participants:chattingGroup?chattingGroup.members:[me.uid,chattingWith.uid],createdAt:firebase.firestore.FieldValue.serverTimestamp()})}
function startCall(video){const name=chattingGroup?chattingGroup.name:chattingWith?.name||"User";
 $("callTitle").textContent=video?"Video Call":"Voice Call";$("callName").textContent=name;$("callStatus").textContent="Calling…";openModal("callModal");
 setTimeout(()=>$("callStatus").textContent="Connected • 00:01",1200)}
function endCall(){closeModal("callModal");showToast("Call ended")}

/* Groups / profile */
function openNewChat(){$("newChatList").innerHTML=allUsers.filter(u=>u.uid!==me.uid).map(u=>`<div class="list-item" onclick="closeModal('newChatModal');openUserChat('${u.uid}')">${avatarHtml(u)}<div class="meta"><span class="name">${escapeHtml(u.name)}</span></div></div>`).join("");openModal("newChatModal")}
function openCreateGroup(){$("memberPickList").innerHTML=allUsers.filter(u=>u.uid!==me.uid).map(u=>`<label class="pick-item"><input type="checkbox" value="${u.uid}">${avatarHtml(u,"small")}<span>${escapeHtml(u.name)}</span></label>`).join("");openModal("createGroupModal")}
async function createGroup(){const name=$("groupNameInput").value.trim();if(!name)return showToast("Enter group name");
 const members=[me.uid,...[...document.querySelectorAll("#memberPickList input:checked")].map(x=>x.value)];
 const ref=await db.collection("groups").add({name,members,admin:me.uid,createdAt:firebase.firestore.FieldValue.serverTimestamp()});
 closeModal("createGroupModal");showToast("Group created")}
function updateProfileUI(){if(!me)return;$("profileName").textContent=(me.name||"User")+" ✓";$("profileUsername").textContent=me.username?"@"+me.username:"@"+(me.email||"").split("@")[0];
 $("profileAbout").textContent=me.about||"";$("profileStatus").textContent=me.online?"online":"offline";
 $("profileAvatar").outerHTML=avatarHtml(me,"huge").replace('class="avatar huge"','class="avatar huge" id="profileAvatar" onclick="profilePicInput.click()"');
 $("menuName").textContent=me.name||"";$("menuEmail").textContent=me.email||"";
 $("menuAvatar").outerHTML=avatarHtml(me,"big").replace('class="avatar big"','class="avatar big" id="menuAvatar"');
 $("navProfileAvatar").textContent=initials(me.name)}
function openEditProfile(){if(!me)return;$("editName").value=me.name||"";$("editAbout").value=me.about||"";$("editUsername").value=me.username||"";
 $("editAvatar").outerHTML=avatarHtml(me,"huge").replace('class="avatar huge"','class="avatar huge" id="editAvatar" onclick="profilePicInput.click()"');openModal("editProfileModal")}
async function saveProfile(){await db.collection("users").doc(me.uid).set({name:$("editName").value.trim(),about:$("editAbout").value.trim(),username:$("editUsername").value.trim()},{merge:true});
 closeModal("editProfileModal");showToast("Profile saved")}
async function changeProfilePic(input){const f=input.files[0];input.value="";if(!f)return;showToast("Uploading photo…");
 let blob=f;try{blob=await compress(f,640,.75)}catch(_){}
 const snap=await storage.ref(`profiles/${me.uid}/${Date.now()}.jpg`).put(blob,{contentType:"image/jpeg"});
 const url=await snap.ref.getDownloadURL();await db.collection("users").doc(me.uid).set({photoURL:url},{merge:true});showToast("Photo updated")}
window.addEventListener("beforeunload",()=>setOnline(false));
applyThemePrefs();
