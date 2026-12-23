// Loads and decrypts the planner first, then starts the page. Without a sign-in it goes to login.html.
let BOOT = null;

(async () => {
  const query = new URLSearchParams(location.search);
  if (!query.has("demo")) {
    if (!cloud.signedIn()) { location.replace("login.html"); return; }
    try {
      BOOT = await cloud.open(query.get("view"));
    } catch (error) {
      if (error.status === 401) { cloud.forget(); location.replace("login.html"); return; }
      const box = document.getElementById("loading"), again = document.createElement("button");
      again.type = "button";
      again.textContent = "Try again";
      again.onclick = () => location.reload();
      box.replaceChildren(error.name === "OperationError" ? "Your planner could not be decrypted. " : `${error.message} `, again);
      return;
    }
  }
  const names = ["demo", "sync", "app", "weather", "habits", "admin", "workspace"];
  for (const name of names) {
    const script = document.createElement("script");
    script.src = `${name}.js?v=2`;  // raise the number here and in index.html after every change
    script.async = false;  // keep this order
    if (name === names.at(-1)) script.onload = () => document.getElementById("loading").remove();
    document.body.append(script);
  }
})();
