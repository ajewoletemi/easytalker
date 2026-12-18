/* Easy Talkers enhancement pack.
   Load AFTER js/app.js. Uses existing Firebase globals and app data. */
(() => {
  "use strict";
  const css = document.createElement("style");
  css.textContent = `
    .et-members-tools{display:flex;gap:8px;margin:0 0 10px}
    .et-members-tools input{flex:1;min-width:0;border:1px solid #e4ebe6;border-radius:10px;padding:9px 11px;font:inherit}
    .et-member-row{display:flex;align-items:center;gap:10px;padding:9px 4px;border-bottom:1px solid #f0f3f1}
    .et-member-row input{width:17px;height:17px;accent-color:#173f38}
    .et-member-row .avatar{width:34px;height:34px;border-radius:11px}
    .et-member-row span{font-size:12px}
    .et-members-count{font-size:11px;color:#74817b;margin:8px 0}
    .et-group-add{display:block;width:100%;margin-top:15px;border:0;border-radius:11px;background:#173f38;color:white;padding:11px;font-weight:650;font-size:12px}
    .et-notice{position:fixed;right:16px;top:16px;z-index:2000;background:#173f38;color:white;padding:10px 14px;border-radius:12px;font-size:12px;box-shadow:0 8px 24px #0002}
  `;
  document.head.appendChild(css);

  // Browser Back should not act as an app navigation control.
  // In-app buttons (including the chat header arrow) remain available.
  try {
    history.pushState({ etStay: true }, "", location.href);
    window.addEventListener("popstate", (event) => {
      event.stopImmediatePropagation();
      history.pushState({ etStay: true }, "", location.href);
    }, true);
  } catch (_) {}

  const originalGroupProfile = window.viewGroupProfile;
  window.viewGroupProfile = function (gid) {
    const g = (typeof groups !== "undefined" ? groups : []).find(x => x.id === gid);
    if (!g) return originalGroupProfile?.(gid);
    const memberNames = (g.members || []).map(uid => {
      const u = (typeof allUsers !== "undefined" ? allUsers : []).find(x => x.uid === uid);
      return u ? u.name : uid.slice(0, 6);
    }).join(", ");
    const title = document.getElementById("profileTitle");
    const body = document.getElementById("profileContent");
    if (!title || !body) return originalGroupProfile?.(gid);
    title.innerText = g.name || "Group";
    body.innerHTML = `
      <div style="text-align:center;padding:20px 16px 12px">
        <div class="avatar huge" style="margin:0 auto;background:#dcebe3;color:#173f38">👥</div>
        <h2 style="margin:14px 0 4px;font-size:18px">${safe(g.name || "Group")}</h2>
        <p class="muted" style="font-size:11px">${(g.members || []).length} members</p>
        <p style="margin-top:12px;font-size:12px;color:#74817b;text-align:left">${safe(memberNames)}</p>
        <button class="et-group-add" onclick="EasyTalkersUpgrade.openAddMembers('${gid}')">＋ Add members</button>
      </div>`;
    document.getElementById("profileDrawer").classList.add("active");
  };

  function safe(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    }[c]));
  }

  function ensureMemberModal() {
    if (document.getElementById("etAddMembersModal")) return;
    const modal = document.createElement("div");
    modal.id = "etAddMembersModal";
    modal.className = "modal";
    modal.innerHTML = `
      <div class="modal-content" style="max-height:82vh">
        <div class="modal-header">
          <span>Add group members</span>
          <button type="button" id="etCloseMembers" aria-label="Close" style="border:0;border-radius:10px;padding:7px 10px">✕</button>
        </div>
        <div class="modal-body p-16">
          <div class="et-members-tools"><input id="etMemberSearch" type="search" placeholder="Find a contact…"></div>
          <div class="et-members-count" id="etMemberCount"></div>
          <div id="etMemberChoices" style="max-height:48vh;overflow:auto"></div>
          <button class="et-group-add" id="etConfirmMembers">Add selected members</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    modal.querySelector("#etCloseMembers").addEventListener("click", () => modal.classList.remove("active"));
    modal.addEventListener("click", e => { if (e.target === modal) modal.classList.remove("active"); });
    modal.querySelector("#etMemberSearch").addEventListener("input", renderChoices);
    modal.querySelector("#etConfirmMembers").addEventListener("click", saveMembers);
  }

  let activeGroupId = null;
  function renderChoices() {
    const g = (typeof groups !== "undefined" ? groups : []).find(x => x.id === activeGroupId);
    if (!g) return;
    const q = (document.getElementById("etMemberSearch").value || "").toLowerCase();
    const existing = new Set(g.members || []);
    const candidates = (typeof allUsers !== "undefined" ? allUsers : []).filter(u =>
      u.uid !== (typeof me !== "undefined" ? me?.uid : null) && !existing.has(u.uid) &&
      ((u.name || "").toLowerCase().includes(q) || (u.email || "").toLowerCase().includes(q))
    );
    const list = document.getElementById("etMemberChoices");
    document.getElementById("etMemberCount").textContent =
      `${existing.size} current members · ${candidates.length} contacts available`;
    list.innerHTML = candidates.length ? candidates.map(u => `
      <label class="et-member-row">
        <input type="checkbox" value="${safe(u.uid)}">
        <div class="avatar">${u.photoURL ? `<img src="${safe(u.photoURL)}" alt="">` : safe((u.name || "U").slice(0,1).toUpperCase())}</div>
        <span><b>${safe(u.name || "User")}</b><br><small style="color:#74817b">${safe(u.email || "")}</small></span>
      </label>`).join("") : `<p style="padding:18px 4px;color:#74817b;font-size:12px">No new contacts match this search.</p>`;
  }

  async function saveMembers() {
    const button = document.getElementById("etConfirmMembers");
    const selected = [...document.querySelectorAll("#etMemberChoices input:checked")].map(x => x.value);
    if (!selected.length) { window.showToast?.("Select at least one contact"); return; }
    const group = (typeof groups !== "undefined" ? groups : []).find(x => x.id === activeGroupId);
    if (!group || typeof db === "undefined" || typeof me === "undefined") return;
    button.disabled = true;
    button.textContent = "Adding…";
    try {
      await db.collection("groups").doc(activeGroupId).update({
        members: firebase.firestore.FieldValue.arrayUnion(...selected),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      window.showToast?.(`${selected.length} member${selected.length === 1 ? "" : "s"} added`);
      document.getElementById("etAddMembersModal").classList.remove("active");
      window.viewGroupProfile?.(activeGroupId);
    } catch (error) {
      console.error("Could not add group members", error);
      window.showToast?.("Could not add members. Check Firestore group permissions.");
    } finally {
      button.disabled = false;
      button.textContent = "Add selected members";
    }
  }

  window.EasyTalkersUpgrade = {
    openAddMembers(gid) {
      activeGroupId = gid;
      ensureMemberModal();
      document.getElementById("etMemberSearch").value = "";
      renderChoices();
      document.getElementById("etAddMembersModal").classList.add("active");
    }
  };

  // Make unread totals visually clear and request browser notifications only after consent.
  document.addEventListener("DOMContentLoaded", () => {
    const settings = document.getElementById("settingsModal");
    if (settings && !document.getElementById("etNotifyButton")) {
      const area = settings.querySelector(".modal-body");
      if (area) {
        const row = document.createElement("div");
        row.className = "menu-item";
        row.id = "etNotifyButton";
        row.innerHTML = '<span class="icon">🔔</span> Enable message notifications';
        row.addEventListener("click", async () => {
          if (!("Notification" in window)) return window.showToast?.("Notifications are not supported here");
          const permission = await Notification.requestPermission();
          window.showToast?.(permission === "granted" ? "Notifications enabled" : "Notification permission not granted");
        });
        area.insertBefore(row, area.children[1] || null);
      }
    }
  });
})();
