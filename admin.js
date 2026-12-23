// ---------- Accounts and website settings: only for the main account, and the database checks it again ----------
let accounts = null, adminNote = "";

async function accountAction(method, path, body) {
  try {
    accounts = await api(method, path, body);
    adminNote = "";
  } catch (error) { adminNote = error.message; }
  render();
  return adminNote ? null : accounts;
}

function showSecret(heading, text, value) {
  $("pw-heading").textContent = heading;
  $("pw-text").textContent = text;
  $("pw-value").textContent = value;
  $("pw-copy").textContent = "Copy";
  $("password-dialog").showModal();
}
function showPassword(answer) {
  if (answer) showSecret(`Password for ${answer.name}`, "Pass this on in person. It is shown only once, and has to be replaced at the first sign-in.", answer.password);
}
$("pw-copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("pw-value").textContent); $("pw-copy").textContent = "Copied"; }
  catch { getSelection().selectAllChildren($("pw-value")); }
};
$("password-dialog").onclose = () => { $("pw-value").textContent = ""; };

function accountRow(account) {
  const seen = account.lastSeen ? `Last here ${new Date(account.lastSeen * 1000).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}` : "Never signed in";
  const row = el("li", {}, el("span", { className: "avatar", textContent: [...account.name][0].toUpperCase() }),
    el("span", { className: "ad-name" }, el("b", { textContent: account.name }), el("small", { textContent: account.main ? "Main account" : account.waiting ? "Waiting for first sign-in with the temporary password" : seen })));
  if (!account.main) {
    row.append(el("div", { className: "ad-buttons" },
      el("a", { className: "button", href: `index.html?view=${account.id}`, textContent: "Open planner", ariaLabel: `Open ${account.name}'s planner` }),
      el("button", { type: "button", textContent: "New password", onclick: async () => {
        if (confirm(`Give ${account.name} a new temporary password? The old one stops working.`)) showPassword(await accountAction("POST", "accounts/reset", { id: account.id }));
      } }),
      el("button", { type: "button", className: "danger", textContent: "Remove", onclick: () => {
        if (confirm(`Remove ${account.name} and everything in their planner? This cannot be undone.`)) accountAction("POST", "accounts/delete", { id: account.id });
      } })));
  }
  return row;
}

pages.settings = () => {
  if (!ME?.main) return;
  const free = accounts ? accounts.max - accounts.accounts.length : 0;
  $("ad-accounts").replaceChildren(...(accounts?.accounts ?? []).map(accountRow));
  $("ad-count").textContent = accounts ? ` ${accounts.accounts.length} of ${accounts.max}` : "";
  $("ad-new").hidden = !free;
  $("ad-note").textContent = adminNote;
  if (!accounts && !adminNote) accountAction("GET", "accounts");
};

$("ad-new").onsubmit = async (e) => {
  e.preventDefault();
  const answer = await accountAction("POST", "accounts", { name: $("ad-name").value });
  if (answer) e.target.reset();
  showPassword(answer);
};

// Website settings; LOOKS and ALL_PAGES come from workspace.js.
function buildSiteForm() {
  $("set-site").hidden = $("set-accounts").hidden = false;
  $("site-name").value = SITE.name;
  $("site-lock").checked = SITE.lock;
  $("site-accent").append(...swatches("accent", "site-accent", SITE.accent));
  $("site-tone").append(...swatches("tone", "site-tone", SITE.tone));
  $("site-pages").append(...ALL_PAGES.filter(([id]) => !["today", "settings"].includes(id)).map(([id, name]) =>
    el("label", { className: "check" }, el("input", { type: "checkbox", value: id, checked: !SITE.hidden.includes(id) }), name)));
}
$("site-form").onsubmit = async (e) => {
  e.preventDefault();
  const picked = (name) => document.querySelector(`[name=${name}]:checked`).value;
  try {
    await api("PUT", "settings", {
      name: $("site-name").value, lock: $("site-lock").checked, accent: picked("site-accent"), tone: picked("site-tone"),
      hidden: [...document.querySelectorAll("#site-pages input:not(:checked)")].map((box) => box.value),
    });
    delete state.look; // so the main account sees the new colors too
    save();
    await push();
    location.reload();
  } catch (error) { $("site-note").textContent = error.message; }
};
