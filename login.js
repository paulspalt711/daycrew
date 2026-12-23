// Sign in, create the main account on the first start, or replace a temporary password.
const at = (id) => document.getElementById(id);
let mode = "login";

const call = (path, body) => cloud.call(body ? "POST" : "GET", path, body);

let info = null;
function show(wanted) {
  const needsCode = info.setup;
  mode = wanted ?? (info.setup ? "setup" : info.me?.mustChange ? "new" : "login");
  const texts = {
    setup: ["Create the main account", "This account runs the website: it adds the other accounts and changes the site. Choose a long password, as it also encrypts your data.", "Create account"],
    recover: ["Forgot your password?", "Main account: enter your recovery code and choose a new password. Everyone else: ask the main account for a new password.", "Set new password"],
    login: ["Welcome back", "Sign in to open your planner.", "Sign in"],
    new: [`Hi ${info.me?.name}!`, `Choose your own password. Good to know: ${info.me?.mainName} runs this website and can open your planner, including notes, diary and mood.`, "Save password"],
  }[mode];
  document.title = `${texts[0]} · ${info.site.name}`;
  at("lg-brand").textContent = info.site.name;
  [at("lg-title").textContent, at("lg-text").textContent, at("lg-submit").textContent] = texts;
  at("lg-code-row").hidden = !needsCode;
  at("lg-code").required = needsCode;
  const named = mode === "setup" || mode === "login";
  at("lg-name-row").hidden = !named;
  at("lg-name").required = named;
  at("lg-recovery-row").hidden = mode !== "recover";
  at("lg-recovery").required = mode === "recover";
  at("lg-password-label").textContent = mode === "login" ? "Password" : "Password, at least 10 characters";
  at("lg-forgot").hidden = !["login", "recover"].includes(mode);
  at("lg-forgot").textContent = mode === "recover" ? "Back to sign in" : "Forgot your password?";
  at("lg-note").textContent = "";
  at("lg-repeat-row").hidden = mode === "login";
  at("lg-repeat").required = mode !== "login";
  at("lg-password").minLength = mode === "login" ? 1 : 10;
  at("lg-password").autocomplete = mode === "login" ? "current-password" : "new-password";
  at("lg-password").value = at("lg-repeat").value = "";
  at("lg-form").hidden = false;
  at({ new: "lg-password", recover: "lg-recovery" }[mode] ?? "lg-name").focus();
}
at("lg-forgot").onclick = () => show(mode === "recover" ? "login" : "recover");

// Shown once, right after the main account was created or recovered.
function showRecovery(code) {
  at("lg-title").textContent = "Your recovery code";
  at("lg-text").textContent = "Everything is encrypted. If you forget your password, only this code gets you back in. Nobody else can help, so write it on paper and keep it safe.";
  at("lg-secret-code").textContent = code;
  at("lg-form").hidden = at("lg-forgot").hidden = true;
  at("lg-secret").hidden = false;
}
at("lg-secret-ok").onchange = () => { at("lg-secret-next").disabled = !at("lg-secret-ok").checked; };
at("lg-secret-next").onclick = () => location.replace("index.html");

async function start() {
  try {
    info = await call("site");
    info.site = { name: "My Day", accent: "violet", tone: "night", ...info.site };
    Object.assign(document.documentElement.dataset, { accent: info.site.accent, tone: info.site.tone });
    if (info.me && !info.me.mustChange) location.replace("index.html");
    else show();
  } catch (error) {
    at("lg-title").textContent = "Not ready";
    at("lg-text").textContent = error.message;
  }
}

at("lg-form").onsubmit = async (e) => {
  e.preventDefault();
  const password = at("lg-password").value;
  if (mode !== "login" && password !== at("lg-repeat").value) {
    at("lg-note").textContent = "The two passwords are not the same.";
    return;
  }
  at("lg-note").textContent = "";
  const label = at("lg-submit").textContent;
  at("lg-submit").disabled = true;
  at("lg-submit").textContent = "One moment …";
  try {
    let answer = {};
    if (mode === "new") await call("password", { password });
    else answer = await call(mode, { name: at("lg-name").value, password, code: at(mode === "recover" ? "lg-recovery" : "lg-code").value });
    if (answer.recovery) showRecovery(answer.recovery);
    else await start();
  } catch (error) {
    at("lg-note").textContent = error.message;
    at("lg-submit").textContent = label;
  }
  at("lg-submit").disabled = false;
};
start();
