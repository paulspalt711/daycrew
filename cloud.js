// ---------- Database connection and encryption ----------
// Everything is encrypted here, in the browser. The database only gets locked data:
// - Each account has a random key that encrypts its planner (AES-256-GCM).
// - That key is stored locked: with the account's password, with the main account's key,
//   and for the main account also with the recovery code.
// - The password never leaves the browser. One half of what is derived from it proves the sign-in,
//   the other half opens the key.
const cloud = (() => {
  const ITERATIONS = 300000, MIN_PASSWORD = 10, STORE = "planner-session";
  const url = CONFIG.url.trim().replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
  const key = CONFIG.key.trim();

  // Something is wrong with config.js: a text for the page, otherwise "".
  const problem = !url || !key ? "This website is not connected to its database yet. Fill in config.js."
    : key.startsWith("sb_secret_") || isServiceKey(key) ? "config.js contains the secret key. Replace it with the publishable key, and create a new secret key in Supabase, as the old one may have been seen."
    : "";
  function isServiceKey(text) {
    try { return JSON.parse(atob(text.split(".")[1])).role === "service_role"; } catch { return false; }
  }

  // ----- Session: which account, proof for the database, and the account's key
  let session = null;
  let temporary = "";  // the temporary password, until it is replaced
  try { session = JSON.parse(localStorage.getItem(STORE)); } catch { /* unreadable: sign in again */ }
  const keep = (id, token, raw) => { session = { id, token, key: base64(raw) }; localStorage.setItem(STORE, JSON.stringify(session)); };
  const forget = () => { session = null; localStorage.removeItem(STORE); };
  const ownKey = () => bytes(session.key);

  // ----- Encryption
  const random = (n) => crypto.getRandomValues(new Uint8Array(n));
  const utf8 = (text) => new TextEncoder().encode(text);
  const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  function base64(data) {
    let text = "";
    for (let i = 0; i < data.length; i += 32768) text += String.fromCharCode(...data.subarray(i, i + 32768));
    return btoa(text);
  }
  const aes = (raw, use) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, [use]);
  // The label ties the result to its place, so entries cannot be swapped around.
  async function seal(raw, data, label) {
    const iv = random(12);
    const locked = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: utf8(label) }, await aes(raw, "encrypt"), data));
    const all = new Uint8Array(12 + locked.length);
    all.set(iv);
    all.set(locked, 12);
    return base64(all);
  }
  async function unseal(raw, text, label) {
    const all = bytes(text);
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.subarray(0, 12), additionalData: utf8(label) }, await aes(raw, "decrypt"), all.subarray(12)));
  }
  const halves = (data) => ({ auth: base64(data.subarray(0, 32)), lock: data.subarray(32) });
  async function fromPassword(password, salt) {
    const material = await crypto.subtle.importKey("raw", utf8(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
    return halves(new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-512", salt: bytes(salt), iterations: ITERATIONS }, material, 512)));
  }
  const fromCode = async (code) => halves(new Uint8Array(await crypto.subtle.digest("SHA-512", utf8(`recovery:${code.toLowerCase().replace(/[^a-z0-9]/g, "")}`))));
  function randomWords(groups) {
    const letters = "abcdefghjkmnpqrstuvwxyz23456789";  // 31, without look-alikes
    const pick = () => { for (;;) { const [n] = random(1); if (n < 248) return letters[n % 31]; } };
    return Array.from({ length: groups }, () => pick() + pick() + pick() + pick()).join("-");
  }
  async function lockWithPassword(id, password, raw) {
    const salt = base64(random(16));
    const { auth, lock } = await fromPassword(password, salt);
    return { salt, auth, keyPassword: await seal(lock, raw, `password:${id}`) };
  }
  async function newRecovery(id, raw) {
    const code = randomWords(6);
    const { auth, lock } = await fromCode(code);
    return { code, auth, keyRecovery: await seal(lock, raw, `recovery:${id}`) };
  }

  // ----- Database
  const failure = (message, status = 0, data = {}) => Object.assign(new Error(message), { status, data });
  async function ask(action, data = {}, options = {}) {
    if (problem) throw failure(problem);
    let response;
    try {
      response = await fetch(`${url}/rest/v1/rpc/planner`, {
        method: "POST", headers: { apikey: key, "Content-Type": "application/json" },
        body: JSON.stringify({ action, data, token: session?.token ?? "" }), ...options });
    } catch { throw Object.assign(failure("The database could not be reached. Check your internet connection."), { offline: true }); }
    const answer = await response.json().catch(() => null);
    if (response.status === 404) throw failure("The database is not set up yet. Run datenbank.sql in Supabase.");
    if (response.status === 401 || response.status === 403) throw failure("The database refused the key in config.js.");
    if (!response.ok || !answer) throw failure("The database did not answer. If nobody was here for a week it may be paused: the owner can resume it in Supabase.");
    if (answer.status !== 200) throw failure(answer.error, answer.status, answer);
    return answer;
  }

  const tidy = (text) => String(text ?? "").trim().replace(/\s+/g, " ");
  const newToken = () => base64(random(32));
  function strong(password) {
    if (password.length < MIN_PASSWORD) throw failure(`The password needs at least ${MIN_PASSWORD} characters.`, 400);
  }
  async function passwordOf(name, password) {
    const { salt } = await ask("salt", { name });
    return fromPassword(password, salt);
  }

  const routes = {
    "GET site": () => ask("site"),
    async "POST setup"({ name, password, code }) {
      strong(password);
      const id = crypto.randomUUID(), raw = random(32), token = newToken(), recovery = await newRecovery(id, raw);
      await ask("setup", { id, name: tidy(name), code, token, ...await lockWithPassword(id, password, raw), keyRecovery: recovery.keyRecovery, recoveryAuth: recovery.auth });
      keep(id, token, raw);
      return { recovery: recovery.code };
    },
    async "POST login"({ name, password }) {
      name = tidy(name);
      const { auth, lock } = await passwordOf(name, password), token = newToken();
      const found = await ask("login", { name, auth, token });
      const raw = await unseal(lock, found.keyPassword, `password:${found.id}`);
      keep(found.id, token, raw);
      if (found.mustChange) {  // only for this moment: closing the page means signing in again
        localStorage.removeItem(STORE);
        temporary = password;
      }
      return { mustChange: found.mustChange };
    },
    async "POST recover"({ code, password }) {
      strong(password);
      const { auth, lock } = await fromCode(code);
      const { id, keyRecovery } = await ask("recover", { recoveryAuth: auth });
      const raw = await unseal(lock, keyRecovery, `recovery:${id}`), token = newToken(), recovery = await newRecovery(id, raw);
      await ask("recover-finish", { recoveryAuth: auth, token, ...await lockWithPassword(id, password, raw), keyRecovery: recovery.keyRecovery, newRecoveryAuth: recovery.auth });
      keep(id, token, raw);
      return { recovery: recovery.code };
    },
    async "POST logout"() {
      await ask("logout");
      forget();
      return {};
    },
    async "POST password"({ name, current, password }) {
      strong(password);
      if (password === (current ?? temporary)) throw failure("Please choose a password you have not used here yet.", 400);
      const { id } = session, raw = ownKey(), token = newToken();
      const currentAuth = current === undefined ? null : (await passwordOf(name, current)).auth;
      await ask("password", { currentAuth, token, ...await lockWithPassword(id, password, raw) });
      keep(id, token, raw);
      temporary = "";
      return {};
    },
    "GET rev": () => ask("rev"),
    "PUT state": async ({ rev, state }) => save(rev, await lockState(JSON.stringify(state))),

    // Main account
    async "POST recovery-code"({ name, current }) {
      const recovery = await newRecovery(session.id, ownKey());
      await ask("recovery-code", { currentAuth: (await passwordOf(name, current)).auth, keyRecovery: recovery.keyRecovery, recoveryAuth: recovery.auth });
      return { recovery: recovery.code };
    },
    "GET accounts": () => ask("accounts"),
    async "POST accounts"({ name }) {
      name = tidy(name);
      const id = crypto.randomUUID(), raw = random(32), password = randomWords(3);
      return { ...await ask("account-add", { id, name, ...await lockWithPassword(id, password, raw), keyMain: await seal(ownKey(), raw, `main:${id}`) }), name, password };
    },
    async "POST accounts/reset"({ id }) {
      const account = (await ask("accounts")).accounts.find((one) => one.id === id && !one.main);
      if (!account) throw failure("This account does not exist.", 404);
      const raw = await unseal(ownKey(), account.keyMain, `main:${id}`), password = randomWords(3);
      return { ...await ask("account-reset", { id, ...await lockWithPassword(id, password, raw) }), name: account.name, password };
    },
    "POST accounts/delete": ({ id }) => ask("account-delete", { id }),
    "PUT settings": (settings) => ask("settings", { ...settings, name: tidy(settings.name) }),
  };

  const lockState = (text) => seal(ownKey(), utf8(text), `state:${session.id}`);
  const save = (rev, locked, options) => ask("save", { rev, state: locked }, options);

  // Everything the page needs at the start. view: id of the account the main account wants to look at.
  async function open(view) {
    const data = await ask("open", { view });
    const raw = data.viewing ? await unseal(ownKey(), data.viewing.keyMain, `main:${data.viewing.id}`) : ownKey();
    const state = data.state && JSON.parse(new TextDecoder().decode(await unseal(raw, data.state, `state:${data.viewing?.id ?? session.id}`)));
    return { site: data.site, me: data.me, viewing: data.viewing?.name ?? null, rev: data.rev, state };
  }

  return { problem, open, save, lockState, forget, signedIn: () => Boolean(session), call: (method, path, body = {}) => routes[`${method} ${path}`](body) };
})();
