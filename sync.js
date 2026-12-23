// ---------- Account and saving ----------
// Two ways to run: signed in (SYNC), or the demo, which keeps its data in this browser.
const SYNC = !DEMO && Boolean(BOOT?.me);
const ME = SYNC ? BOOT.me : null;
const VIEWING = SYNC ? BOOT.viewing : null;   // name of the account being looked at, read only
const SITE = { name: "My Day", accent: "violet", tone: "night", lock: false, hidden: [], ...(DEMO ? {} : BOOT?.site) };
const PENDING = `pending-${ME?.id}`;          // changes the server has not confirmed yet

let rev = SYNC ? BOOT.rev : 0;
let savedText = SYNC && BOOT.state ? JSON.stringify(BOOT.state) : "";
let latest = null;        // text waiting to be saved
let locked = null;        // the same text encrypted, so a repeated try sends exactly the same
let sending = false, conflict = false, leaving = false, frozen = false, saveTimer = null;

async function api(method, path, body) {
  try { return await cloud.call(method, path, body); }
  catch (error) {
    if (error.status === 401) signInAgain();
    throw error;
  }
}
// Unsaved changes stay in PENDING until the next sign-in.
function signInAgain() {
  cloud.forget();
  location.href = "login.html";
}

function syncNote(text) {
  const node = document.getElementById("sync-note");
  if (node) node.textContent = text;
}

// A bar at the top of the page with a text and buttons.
function notice(text, ...buttons) {
  const bar = document.createElement("div");
  bar.className = "demo-note notice-bar";
  bar.setAttribute("role", "status");
  bar.append(text, ...buttons.map(([label, run]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.onclick = () => { bar.remove(); run(); };
    return button;
  }));
  document.querySelector(".content").prepend(bar);
}

const starter = () => ({ items: [], habits: ["Workout", "Reading", "Drink water"].map((name) => ({ name, days: {} })), reflections: {}, view: "day", english: true });

// null means: nothing stored yet, app.js then starts fresh.
function loadState() {
  if (!SYNC) return null;
  if (VIEWING) return BOOT.state ?? starter();
  let pending = null;
  try { pending = JSON.parse(localStorage.getItem(PENDING)); } catch { /* unreadable, ignore */ }
  if (pending && pending.text !== savedText) {
    latest = pending.text;
    if (pending.rev === rev) setTimeout(push);
    else showConflict();
    return JSON.parse(pending.text);
  }
  localStorage.removeItem(PENDING);
  return BOOT.state ?? starter();
}

function storeState(state) {
  if (!SYNC) { localStorage.setItem(STORE, JSON.stringify(state)); return; }
  if (VIEWING || frozen) return;
  const text = JSON.stringify(state);
  if (text === (latest ?? savedText)) return;
  latest = text;
  rememberPending();
  syncNote("Saving …");
  clearTimeout(saveTimer);
  if (leaving) push();
  else saveTimer = setTimeout(push, 500);
}
function rememberPending() {
  try { localStorage.setItem(PENDING, JSON.stringify({ rev, text: latest })); } catch { /* storage full: still saved online */ }
}

async function push() {
  if (sending || conflict || frozen || latest === null) return;
  sending = true;
  const text = latest;
  let retry = 0;
  try {
    if (locked?.text !== text) locked = { text, data: await cloud.lockState(text) };
    // keepalive lets a small save finish while the page closes; larger ones wait in PENDING.
    ({ rev } = await cloud.save(rev, locked.data, { keepalive: leaving && locked.data.length < 50000 }));
    savedText = text;
    if (latest === text) {
      latest = null;
      localStorage.removeItem(PENDING);
      syncNote("Saved");
    } else {
      rememberPending();
      retry = 100;
    }
  } catch (error) {
    if (error.status === 409) {
      rev = error.data.rev;
      showConflict();
    } else if (error.status === 401) signInAgain();
    else {
      syncNote(error.offline ? "Offline, will save later" : error.message);
      retry = error.offline ? 5000 : 30000;
    }
  }
  sending = false;
  if (retry) saveTimer = setTimeout(push, retry);
}

function showConflict() {
  conflict = true;
  syncNote("Not saved");
  notice("Your planner was also changed on another device. ",
    ["Load the other version", () => { frozen = true; localStorage.removeItem(PENDING); location.reload(); }],
    ["Keep this version", () => { conflict = false; rememberPending(); push(); }]);
}

// Replaces everything, used by Restore and when moving a local planner into the account.
async function replaceState(data) {
  if (SYNC) {
    clearTimeout(saveTimer);
    while (sending) await new Promise((done) => setTimeout(done, 50));
    frozen = true;
    try { await api("PUT", "state", { rev, state: data }); }
    catch (error) { frozen = false; throw error; }
    localStorage.removeItem(PENDING);
  } else localStorage.setItem(STORE, JSON.stringify(data));
  location.reload();
}

async function signOut() {
  await push();
  if (latest !== null && !confirm("Your last changes are not saved yet. Sign out anyway and lose them?")) return;
  try { await api("POST", "logout", {}); } catch (error) { alert(error.message); return; }
  frozen = true;
  localStorage.removeItem(PENDING);
  localStorage.removeItem(WEATHER_STORE);
  localStorage.removeItem("weather-view");
  location.href = "login.html";
}

if (SYNC) {
  addEventListener("pagehide", () => { leaving = true; push(); });
  addEventListener("pageshow", (e) => {
    leaving = false;
    if (e.persisted && !cloud.signedIn()) location.reload(); // back button after signing out
  });
  // Coming back to this tab: fetch what was changed on another device meanwhile.
  addEventListener("visibilitychange", async () => {
    if (document.hidden) { push(); return; } // phones often close a page without another word
    if (VIEWING || latest !== null || sending) return;
    try {
      const now = await api("GET", "rev");
      if (now.rev !== rev && latest === null && !sending && !interval && !document.querySelector("dialog[open]")) location.reload();
    } catch { /* offline, try again next time */ }
  });

  document.getElementById("open-account").hidden = false;
  document.getElementById("account-tools").append(document.querySelector(".side-foot"));
  document.getElementById("account-initial").textContent = [...ME.name][0].toUpperCase();
  document.getElementById("account-label").textContent = document.getElementById("account-name").textContent = ME.name;
  document.getElementById("account-info").textContent = ME.main ? "Main account"
    : `${ME.mainName} runs this website and can open your planner. ${ME.viewedAt ? `Last opened: ${new Date(ME.viewedAt * 1000).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}.` : "Not opened so far."}`;
  document.getElementById("open-account").onclick = () => document.getElementById("account").showModal();
  document.getElementById("account-close").onclick = () => document.getElementById("account").close();
  document.getElementById("sign-out").onclick = signOut;
  document.getElementById("recovery-form").hidden = !ME.main || Boolean(VIEWING);
  document.getElementById("recovery-form").onsubmit = async (e) => {
    e.preventDefault();
    const note = document.getElementById("recovery-note");
    try {
      const { recovery } = await api("POST", "recovery-code", { name: ME.name, current: document.getElementById("r-current").value });
      e.target.reset();
      note.textContent = "The old code no longer works.";
      showSecret("Your new recovery code", "Write it on paper and keep it safe. It is shown only once.", recovery);
    } catch (error) { note.textContent = error.message; }
  };
  document.getElementById("password-form").onsubmit = async (e) => {
    e.preventDefault();
    const note = document.getElementById("password-note");
    try {
      await api("POST", "password", { name: ME.name, current: document.getElementById("p-current").value, password: document.getElementById("p-new").value });
      e.target.reset();
      note.textContent = "Password changed. Other devices were signed out.";
    } catch (error) { note.textContent = error.message; }
  };
}

// Looking at someone else's planner: moving around works, changing does not.
if (VIEWING) {
  document.documentElement.dataset.viewing = "";
  notice(`You are looking at ${VIEWING}'s planner. You cannot change anything here. `, ["Back to my account", () => { location.href = "index.html#/admin"; }]);
  const ALLOWED = "#nav, .side-month, .strip, #prev, #next, #goto-today, .ht-nav, #note-list, #note-search, #project-filter, summary, a, .notice-bar, #open-account, #account";
  for (const type of ["click", "submit", "dragstart", "drop"]) {
    addEventListener(type, (e) => {
      if (e.target.closest?.(ALLOWED)) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
  }
  for (const id of ["note", "note-title", "note-body"]) document.getElementById(id).readOnly = true;
}
