// ---------- Bereiche ----------
const ALL_PAGES = [["today", "Today"], ["habits", "Habits"], ["board", "Board"], ["notes", "Notes"], ["goals", "Goals"], ["weather", "Weather"], ["review", "Review"], ["settings", "Settings"]];
const PAGES = ALL_PAGES.filter(([id]) => id === "settings" ? !VIEWING : !SITE.hidden.includes(id));
const hasPage = (id) => PAGES.some(([name]) => name === id);
$("brand").textContent = SITE.name;
$("weather-chip").hidden = !hasPage("weather");
$("habits").closest(".panel").hidden = !hasPage("habits");

document.querySelectorAll("[data-icon]").forEach((node) => node.replaceWith(icon(node.dataset.icon)));
$("nav").append(...PAGES.map(([id, name], i) => el("a", { href: `#/${id}`, id: `nav-${id}`, title: `${name} (key ${i + 1})` }, icon(id), el("span", { textContent: name }))));

function go(id) {
  if (location.hash !== `#/${id}`) location.hash = `/${id}`;
  showPage(id);
}
function showPage(id) {
  if (id === "admin") id = "settings"; // the page's old name
  if (!hasPage(id)) id = "today";
  page = id;
  document.querySelectorAll("[data-page]").forEach((node) => { node.hidden = node.dataset.page !== id; });
  PAGES.forEach(([name]) => { $(`nav-${name}`).ariaCurrent = name === id ? "page" : null; });
  $("tip").hidden = true;
  // On phones the bottom bar scrolls; keep the current page in sight.
  const bar = $("nav"), link = $(`nav-${id}`);
  bar.scrollLeft += link.getBoundingClientRect().left - bar.getBoundingClientRect().left - (bar.clientWidth - link.offsetWidth) / 2;
  render();
  showTime();
}
addEventListener("hashchange", () => { if (location.hash.slice(2) !== page) showPage(location.hash.slice(2)); });

// ---------- Board ----------
let project = "";

function card(item) {
  const late = !item.done && item.date && item.date < todayKey();
  const meta = [
    item.project && el("span", { className: "tag", textContent: item.project }),
    item.date && el("small", { className: late ? "late" : "", textContent: (late ? "Overdue: " : "") + fmt(item.date, { day: "numeric", month: "short" }) }),
    el("small", { textContent: span(item.dur) + stepText(item) }),
  ].filter(Boolean);
  const node = el("li", { className: "card", draggable: true, onclick: () => openEditor(item) },
    el("button", { type: "button", className: "bare", textContent: item.title }),
    item.prio ? el("span", { className: "prio", textContent: "Important" }) : "",
    el("div", { className: "meta" }, ...meta));
  node.style.setProperty("--c", COLORS[item.color]);
  node.ondragstart = (e) => e.dataTransfer.setData("text/plain", item.id);
  return node;
}

pages.board = () => {
  const names = projectNames();
  if (!names.includes(project)) project = "";
  $("project-filter").replaceChildren(...(names.length ? ["", ...names] : []).map((name) =>
    el("button", { type: "button", textContent: name || "All", ariaPressed: String(name === project), onclick: () => { project = name; render(); } })));

  const items = state.items.filter((i) => !project || i.project === project);
  const since = addDays(todayKey(), -14);
  $("kanban").replaceChildren(...[["open", "Open"], ["doing", "In progress"], ["done", "Done"]].map(([id, name]) => {
    const list = items.filter((i) => status(i) === id && (id !== "done" || i.doneOn >= since))
      .sort((a, b) => (id === "done" ? b.doneOn.localeCompare(a.doneOn) : 0) || Boolean(b.prio) - Boolean(a.prio) || (a.date ?? "9").localeCompare(b.date ?? "9"));
    const column = el("section", { className: "lane" },
      el("h2", {}, name, el("small", { textContent: list.length })),
      el("ul", {}, ...(list.length ? list.map(card) : [el("li", { className: "empty", textContent: "Drag tasks here" })])));
    column.ondragover = (e) => { e.preventDefault(); column.classList.add("over"); };
    column.ondragleave = () => column.classList.remove("over");
    column.ondrop = (e) => {
      e.preventDefault();
      column.classList.remove("over");
      const item = state.items.find((i) => i.id === e.dataTransfer.getData("text/plain"));
      if (!item || status(item) === id) return;
      setStatus(item, id);
      commit();
    };
    return column;
  }), items.some((i) => i.done && i.doneOn < since) ? el("p", { className: "hint", textContent: "Finished tasks stay here for 14 days." }) : "");
};
$("board-form").onsubmit = (e) => {
  e.preventDefault();
  const text = $("board-new").value;
  if (addFromText(project && !text.includes("#") ? `${text} #${project.replace(/\s+/g, "-")}` : text)) e.target.reset();
};

// ---------- Notizen ----------
let noteId = "quick";
const note = () => state.notes.find((n) => n.id === noteId) ?? state.notes[0];

function renderNoteList() {
  const query = $("note-search").value.trim().toLowerCase();
  const list = state.notes.filter((n) => `${n.title} ${n.body}`.toLowerCase().includes(query)).sort((a, b) => b.updated - a.updated);
  $("note-list").replaceChildren(...list.map((n) => el("li", {}, el("button", {
    type: "button", ariaCurrent: n === note() ? "true" : null, onclick: () => { noteId = n.id; render(); },
  }, el("b", { textContent: n.title || "Untitled" }), el("small", { textContent: n.body.trim().split("\n")[0].slice(0, 60) || "Empty" })))),
  list.length ? "" : el("li", { className: "hint", textContent: "Nothing found." }));
  const words = note().body.trim() ? note().body.trim().split(/\s+/).length : 0;
  $("note-info").textContent = `${words} ${words === 1 ? "word" : "words"} · edited ${new Date(note().updated).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`;
}
pages.notes = () => {
  // Nur bei echter Änderung setzen, damit der Cursor beim Schreiben stehen bleibt.
  if ($("note-title").value !== note().title) $("note-title").value = note().title;
  if ($("note-body").value !== note().body) $("note-body").value = note().body;
  $("note-delete").hidden = note().id === "quick";
  renderNoteList();
};
function editNote(target, values) {
  Object.assign(target, values, { updated: Date.now() });
  save();
}
function newNote() {
  noteId = newId();
  state.notes.push({ id: noteId, title: "", body: "", updated: Date.now() });
  save();
  $("note-search").value = "";
  go("notes");
  $("note-title").focus();
}
$("note-title").oninput = () => { editNote(note(), { title: $("note-title").value }); renderNoteList(); };
$("note-body").oninput = () => {
  editNote(note(), { body: $("note-body").value });
  if (note().id === "quick") $("note").value = note().body;
  renderNoteList();
};
$("note-search").oninput = renderNoteList;
$("note-new").onclick = newNote;
$("note-delete").onclick = () => {
  if (!confirm(`Delete “${note().title || "Untitled"}”?`)) return;
  state.notes.splice(state.notes.indexOf(note()), 1);
  noteId = "quick";
  commit();
};
const quickNote = state.notes.find((n) => n.id === "quick");
$("note").value = quickNote.body;
$("note").oninput = () => editNote(quickNote, { body: $("note").value });

// ---------- Ziele ----------
let goal = null;
const num = (n) => n.toLocaleString("en-GB", { maximumFractionDigits: 2 });

function openGoal(target) {
  goal = target;
  $("g-title").value = target?.title ?? "";
  $("g-current").value = target?.current ?? 0;
  $("g-target").value = target?.target ?? 10;
  $("g-unit").value = target?.unit ?? "";
  $("g-due").value = target?.due ?? "";
  $("g-delete").hidden = !target;
  $("goal-dialog").showModal();
}
pages.goals = () => {
  const step = (g, n) => { g.current = Math.max(0, Math.round((g.current + n) * 100) / 100); commit(); };
  $("goals").replaceChildren(...state.goals.map((g) => {
    const share = Math.min(100, Math.round((g.current / g.target) * 100));
    const days = g.due ? Math.round((dateOf(g.due) - dateOf(todayKey())) / 86400000) : null;
    const due = share >= 100 ? "Done!" : days === null ? "No deadline" : days < 0 ? "Deadline passed" : days === 0 ? "Due today" : `${days} ${days === 1 ? "day" : "days"} left`;
    const fill = el("i");
    fill.style.width = `${share}%`;
    return el("section", { className: "panel goal" },
      el("button", { type: "button", className: "bare", textContent: g.title, onclick: () => openGoal(g) }),
      el("p", { className: "goal-value" }, el("b", { textContent: num(g.current) }), ` / ${num(g.target)} ${g.unit}`),
      el("div", { className: "bar" }, fill),
      el("div", { className: "goal-foot" }, el("small", { textContent: `${share}% · ${due}` }),
        el("button", { type: "button", className: "icon", textContent: "−", ariaLabel: `${g.title}: one less`, onclick: () => step(g, -1) }),
        el("button", { type: "button", className: "icon primary", textContent: "+", ariaLabel: `${g.title}: one more`, onclick: () => step(g, 1) })));
  }), state.goals.length ? "" : el("section", { className: "panel empty-page" }, icon("goals"), el("h2", { textContent: "No goals yet" }),
    el("p", { className: "hint", textContent: "Pick something you can count, such as reading 12 books or running 100 km." })));
  $("goals-owner").textContent = VIEWING ? `These are ${VIEWING}'s goals.` : SYNC ? "These are your own goals. Every account has its own." : "";
};
$("goal-new").onclick = () => openGoal(null);
$("g-cancel").onclick = () => $("goal-dialog").close();
$("g-delete").onclick = () => {
  state.goals.splice(state.goals.indexOf(goal), 1);
  $("goal-dialog").close();
  commit();
};
$("goal-form").onsubmit = () => {
  const values = { title: $("g-title").value.trim(), current: Number($("g-current").value), target: Number($("g-target").value), unit: $("g-unit").value.trim(), due: $("g-due").value };
  if (!values.title) return;
  if (goal) Object.assign(goal, values);
  else state.goals.push({ id: newId(), ...values });
  commit();
};

// ---------- Rückblick ----------
function barChart(title, days, values, format, empty) {
  const max = Math.max(...values);
  const body = max === 0 ? [el("p", { className: "hint", textContent: empty })] : [
    el("div", { className: "bars" }, ...days.map((key, i) => {
      const fill = el("i");
      fill.style.height = `${(values[i] / max) * 100}%`;
      return withTip(el("div", { className: "bar-col" },
        el("div", { className: "bar-slot" }, values[i] === max && values.indexOf(max) === i ? el("b", { textContent: format(max) }) : "", fill),
        el("small", { textContent: dateOf(key).getDate() })), `${fmt(key, { weekday: "long", day: "numeric", month: "long" })}: ${format(values[i])}`);
    })),
    asTable(["Day", title], days.map((key, i) => [fmt(key, { day: "numeric", month: "short" }), format(values[i])])),
  ];
  return el("section", { className: "panel" }, el("h2", {}, title, el("small", { textContent: " last 14 days" })), ...body);
}

pages.review = () => {
  const today = todayKey(), week = mondayOf(today);
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const doneOn = (key) => state.items.filter((i) => i.done && i.doneOn === key).length;
  const focusOn = (key) => Math.round(state.focus[key] ?? 0);
  const thisWeek = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const sum = (list, fn) => list.reduce((total, key) => total + fn(key), 0);
  const share = (key) => state.habits.length ? state.habits.filter((h) => h.days[key]).length / state.habits.length : 0;

  const best = Math.max(0, ...state.habits.map(streak));
  const start = addDays(week, -77);
  const cells = Array.from({ length: 84 }, (_, i) => addDays(start, i)).filter((key) => key <= today).map((key) => {
    const cell = el("i");
    cell.style.setProperty("--s", `${share(key) * 100}%`);
    return withTip(cell, `${fmt(key, { weekday: "short", day: "numeric", month: "short" })}: ${Math.round(share(key) * 100)}% of habits`);
  });
  const diary = [...new Set([...Object.keys(state.reflections), ...Object.keys(state.moods)])]
    .filter((key) => state.reflections[key] || state.moods[key]).sort().reverse();

  $("stats").replaceChildren(
    el("div", { className: "tiles" },
      tile("Done this week", sum(thisWeek, doneOn)), tile("Focus this week", span(sum(thisWeek, focusOn))),
      tile("Longest current streak", best === 1 ? "1 day" : `${best} days`),
      tile("Habits, 7 days", `${Math.round((sum(days.slice(7), share) / 7) * 100)}%`)),
    el("div", { className: "two-panels" },
      barChart("Finished tasks", days, days.map(doneOn), String, "Nothing ticked off yet. Finished tasks appear here."),
      barChart("Focus time", days, days.map(focusOn), span, "Start the focus timer to see your time here.")),
    el("section", { className: "panel" }, el("h2", {}, "Habits", el("small", { textContent: " last 12 weeks" })),
      el("div", { className: "heat" }, ...cells), el("p", { className: "hint", textContent: "The brighter the square, the more habits you did that day." })),
    el("section", { className: "panel" }, el("h2", { textContent: "Diary" }),
      el("ul", { className: "diary" }, ...(diary.length ? diary.map((key) => el("li", {},
        el("b", {}, state.moods[key] ? el("span", { title: MOODS[state.moods[key] - 1][1], textContent: `${MOODS[state.moods[key] - 1][0]} ` }) : "", fmt(key, { weekday: "short", day: "numeric", month: "long" })),
        el("p", { textContent: state.reflections[key] ?? "" })))
        : [el("li", { className: "hint", textContent: "Use “Wrap up day” to write your first entry." })]))));
};

// ---------- Lesezeichen ----------
function webUrl(text) {
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
    return ["http:", "https:"].includes(url.protocol) && url.hostname.includes(".") ? url : null;
  } catch { return null; }
}
function renderLinks() {
  $("links").replaceChildren(...state.links.map((text, index) => {
    const url = webUrl(text);
    if (!url) return "";
    return el("li", {}, el("a", { href: url.href, target: "_blank", rel: "noopener noreferrer", textContent: url.hostname.replace(/^www\./, "") + (url.pathname === "/" ? "" : url.pathname) }),
      el("button", { type: "button", className: "remove", textContent: "×", ariaLabel: `Delete ${url.hostname}`, onclick: () => { state.links.splice(index, 1); commit(); } }));
  }));
}
$("link-url").oninput = () => $("link-url").setCustomValidity("");
$("link-form").onsubmit = (e) => {
  e.preventDefault();
  const url = webUrl($("link-url").value.trim());
  if (!url) {
    $("link-url").setCustomValidity("Please enter a web address, for example wikipedia.org.");
    $("link-url").reportValidity();
    return;
  }
  state.links.push(url.href);
  e.target.reset();
  commit();
};

// ---------- Suche und Befehle ----------
let hits = [], active = 0;

const commands = () => [
  ...PAGES.map(([id, name]) => ({ name, kind: "Page", run: () => go(id) })),
  { name: "New block", kind: "Command", run: () => openEditor({ date: selected, start: 540, dur: 60 }) },
  { page: "habits", name: "New habit", kind: "Command", run: () => { go("habits"); openHabit(null); } },
  { page: "notes", name: "New note", kind: "Command", run: newNote },
  { page: "goals", name: "New goal", kind: "Command", run: () => { go("goals"); openGoal(null); } },
  { name: "Plan my day", kind: "Command", run: () => openRitual("plan") },
  { name: "Wrap up day", kind: "Command", run: () => openRitual("shutdown") },
  { name: interval ? "Pause focus" : "Start focus", kind: "Command", run: () => $("timer-toggle").click() },
  ...(SITE.lock ? [] : [{ name: "Change colors", kind: "Command", run: () => go("settings") }]),
  { name: "Back up data", kind: "Command", run: exportData },
  { name: "Restore data", kind: "Command", run: () => $("import-file").click() },
].filter((c) => !c.page || hasPage(c.page));
function renderPalette() {
  const query = $("palette-input").value.trim().toLowerCase();
  const all = commands();
  if (query) {
    all.push(...state.items.map((i) => ({ name: i.title, kind: i.date ? fmt(i.date, { day: "numeric", month: "short" }) : "Inbox", run: () => openEditor(i) })),
      ...(hasPage("notes") ? state.notes : []).map((n) => ({ name: n.title || "Untitled", text: n.body, kind: "Note", run: () => { noteId = n.id; go("notes"); } })),
      ...(hasPage("goals") ? state.goals : []).map((g) => ({ name: g.title, kind: "Goal", run: () => { go("goals"); openGoal(g); } })));
  }
  hits = all.filter((h) => `${h.name} ${h.text ?? ""}`.toLowerCase().includes(query)).slice(0, 12);
  if (query) hits.push({ name: `Add “${$("palette-input").value.trim()}” as a task`, kind: "New", run: () => addFromText($("palette-input").value) });
  active = Math.min(active, hits.length - 1);
  $("palette-list").replaceChildren(...hits.map((hit, i) => el("li", {}, el("button", {
    type: "button", tabIndex: -1, ariaCurrent: i === active ? "true" : null, onclick: () => runHit(hit),
  }, el("span", { textContent: hit.name }), el("small", { textContent: hit.kind })))));
}
function runHit(hit) { $("palette").close(); hit.run(); }
function openPalette() {
  if (VIEWING || document.querySelector("dialog[open]")) return;
  $("palette-input").value = "";
  active = 0;
  renderPalette();
  $("palette").showModal();
}
$("open-palette").onclick = openPalette;
$("palette-input").oninput = () => { active = 0; renderPalette(); };
$("palette").onclick = (e) => { if (e.target === $("palette")) $("palette").close(); };
$("palette").onkeydown = (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    active = (active + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length;
    renderPalette();
    $("palette-list").children[active].scrollIntoView({ block: "nearest" });
  } else if (e.key === "Enter") {
    e.preventDefault();
    runHit(hits[active]);
  }
};
addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    openPalette();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]") || e.target.closest("input, textarea, select")) return;
  if (PAGES[Number(e.key) - 1]) go(PAGES[Number(e.key) - 1][0]);
  else if (!VIEWING && e.key.toLowerCase() === "n") { e.preventDefault(); openEditor({ date: selected, start: 540, dur: 60 }); }
});

// ---------- Daten sichern und laden ----------
function exportData() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: "application/json" }));
  el("a", { href: url, download: `my-day-${todayKey()}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$("export").onclick = exportData;
$("import").onclick = () => $("import-file").click();
$("import-file").onchange = async () => {
  const [file] = $("import-file").files;
  $("import-file").value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.items) || !Array.isArray(data.habits) || !data.notes?.some((n) => n.id === "quick")) throw new Error();
    if (!confirm("Replace everything here with this backup?")) return;
    if (interval) stopTimer("Resume"); // sonst überschreibt der Timer beim Neuladen die Sicherung
    await replaceState(data);
  } catch (error) {
    alert(error.status ? error.message : "This file is not a valid backup.");
  }
};

// ---------- Colors ----------
const LOOKS = {
  accent: [["violet", "Violet", "#8b7cf6"], ["blue", "Blue", "#6ea8ff"], ["green", "Green", "#4cc38a"], ["orange", "Orange", "#ff9f5a"], ["pink", "Pink", "#f07ab8"]],
  tone: [["night", "Night", "#181724"], ["black", "Black", "#000000"], ["slate", "Slate", "#273140"]],
};
// Own colors win over the website's, unless the main account fixed them for everyone.
const applyLook = () => Object.assign(document.documentElement.dataset, { accent: SITE.accent, tone: SITE.tone }, SITE.lock ? {} : state.look);
function swatches(part, group, chosen, onchange = null) {
  return LOOKS[part].map(([id, name, color]) => {
    const input = el("input", { type: "radio", name: group, value: id, checked: chosen === id, onchange: onchange && (() => onchange(id)) });
    input.style.setProperty("--c", color);
    return el("label", { className: "swatch" }, input, name);
  });
}
for (const part of Object.keys(LOOKS)) {
  $(`look-${part}`).append(...swatches(part, `look-${part}`, state.look?.[part] ?? SITE[part], (id) => { state.look = { ...state.look, [part]: id }; applyLook(); save(); }));
}
$("set-look").hidden = SITE.lock;
applyLook();

// ---------- Start ----------
save();
showPage(location.hash.slice(2));
const nowLine = document.querySelector(".now");
if (nowLine) $("scroll").scrollTop = nowLine.offsetTop - 160;
loadWeather();
if (ME?.main && !VIEWING) buildSiteForm();
setInterval(() => { renderHeader(); renderTimeline(); loadWeather(); }, 60000);
