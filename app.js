const HOUR = 64;          // Pixel pro Stunde im Zeitplan
const CAPACITY = 8 * 60;  // realistisches Tagespensum in Minuten
const COLORS = ["#6c5ce7", "#0ea5a4", "#f97362", "#f2a20c", "#3b82f6", "#64748b"];

const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, "0");
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateOf = (key) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (key, n) => { const d = dateOf(key); d.setDate(d.getDate() + n); return keyOf(d); };
const mondayOf = (key) => addDays(key, -((dateOf(key).getDay() + 6) % 7));
const todayKey = () => keyOf(new Date());
const fmt = (key, options) => dateOf(key).toLocaleDateString("en-GB", options);
const clock = (min) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
const minutes = (text) => { const [h, m] = text.split(":").map(Number); return h * 60 + m; };
const span = (min) => min < 60 ? `${min} min` : `${(min / 60).toLocaleString("en-GB", { maximumFractionDigits: 2 })} h`;
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// ---------- Speicher ----------
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

const state = SYNC ? loadState() : read(STORE, null);
state.notes ??= [{ id: "quick", title: "Quick note", body: state.note ?? "", updated: Date.now() }];
delete state.note;
state.goals ??= [];
state.links ??= [];
state.focus ??= {};   // Fokusminuten pro Tag
state.moods ??= {};   // Stimmung pro Tag, 1 bis 5
state.city ??= null;
if (!state.english) {
  // Übersetzt einmalig die deutschen Vorgaben, eigene Namen bleiben.
  const names = { "Lesen": "Reading", "Wasser trinken": "Drink water" };
  for (const habit of state.habits) habit.name = names[habit.name] ?? habit.name;
  for (const n of state.notes) if (n.id === "quick" && n.title === "Schnellnotiz") n.title = "Quick note";
  state.english = true;
}
for (const item of state.items) if (item.done) item.doneOn ??= item.date ?? todayKey();
const save = () => storeState(state);
let selected = todayKey();
let month = selected.slice(0, 7);

const onDay = (key) => state.items.filter((i) => i.date === key);
const commit = () => { save(); render(); };
const status = (item) => item.done ? "done" : item.doing ? "doing" : "open";

function nextDate(date, repeat) {
  do {
    date = addDays(date, repeat === "weekly" ? 7 : 1);
  } while (date < todayKey() || (repeat === "weekdays" && [0, 6].includes(dateOf(date).getDay())));
  return date;
}

// Einzige Stelle, die den Status ändert: merkt den Tag und legt Wiederholungen an.
function setStatus(item, value) {
  const done = value === "done";
  item.doing = value === "doing";
  if (done && !item.done) {
    item.doneOn = todayKey();
    if (item.repeat && item.date) {
      state.items.push({ ...item, id: newId(), date: nextDate(item.date, item.repeat), done: false, doing: false, doneOn: null,
        steps: (item.steps ?? []).map((s) => ({ ...s, done: false })) });
      item.repeat = "";
    }
  }
  if (!done) item.doneOn = null;
  item.done = done;
}

function doneBox(item) {
  const box = el("input", { type: "checkbox", checked: item.done, ariaLabel: `Mark ${item.title} as done` });
  box.onclick = (e) => e.stopPropagation();
  box.onchange = () => { setStatus(item, box.checked ? "done" : "open"); commit(); };
  return box;
}

function select(key) {
  selected = key;
  month = key.slice(0, 7);
  render();
}

// ---------- Kopfzeile ----------
function renderHeader() {
  const hour = new Date().getHours();
  $("greeting").textContent = hour < 11 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  $("title").textContent = fmt(selected, { weekday: "long", day: "numeric", month: "long" });
  const items = onDay(selected);
  const planned = items.reduce((sum, i) => sum + i.dur, 0);
  const done = items.filter((i) => i.done).length;
  $("load-label").textContent = planned > CAPACITY ? `${span(planned)} planned – that is too much` : `${span(planned)} of ${span(CAPACITY)} planned`;
  $("load-done").textContent = `${done}/${items.length} done`;
  $("load-bar").style.width = `${Math.min(100, (planned / CAPACITY) * 100)}%`;
  $("load-bar").classList.toggle("over", planned > CAPACITY);
}

// ---------- Minikalender ----------
function renderMonth() {
  const first = `${month}-01`;
  $("month").textContent = fmt(first, { month: "long", year: "numeric" });
  const start = mondayOf(first);
  const cells = ["M", "T", "W", "T", "F", "S", "S"].map((d) => el("span", { textContent: d }));
  for (let i = 0; i < 42; i++) {
    const key = addDays(start, i);
    const button = el("button", { type: "button", textContent: dateOf(key).getDate(), ariaLabel: fmt(key, { day: "numeric", month: "long" }), onclick: () => { select(key); go("today"); } });
    button.classList.toggle("other", !key.startsWith(month));
    button.classList.toggle("today", key === todayKey());
    button.classList.toggle("selected", key === selected);
    button.classList.toggle("busy", onDay(key).length > 0);
    cells.push(button);
  }
  $("mini").replaceChildren(...cells);
}

// ---------- Zeitplan ----------
// Überlappende Blöcke nebeneinander anordnen.
function layout(items) {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.dur - a.dur);
  const result = [];
  let group = [], ends = [], groupEnd = 0;
  const close = () => { group.forEach((g) => (g.cols = ends.length)); group = []; ends = []; };
  for (const item of sorted) {
    if (item.start >= groupEnd) close();
    let col = ends.findIndex((end) => end <= item.start);
    if (col < 0) col = ends.length;
    ends[col] = item.start + item.dur;
    groupEnd = Math.max(groupEnd, ends[col]);
    const placed = { item, col };
    group.push(placed);
    result.push(placed);
  }
  close();
  return result;
}

function block({ item, col, cols }, from) {
  const grip = el("span", { className: "grip", title: "Change duration" });
  const node = el("div", { className: "block", draggable: true, onclick: (e) => { e.stopPropagation(); openEditor(item); } },
    doneBox(item),
    el("div", { className: "block-text" },
      el("button", { type: "button", className: "bare", textContent: (item.prio ? "! " : "") + item.title }),
      el("small", { textContent: `${clock(item.start)} – ${clock(item.start + item.dur)}${stepText(item)}` })),
    grip);
  node.classList.toggle("done", item.done);
  node.classList.toggle("short", item.dur < 45);
  const height = (dur) => `${(dur / 60) * HOUR - 3}px`;
  node.style.cssText = `--c:${COLORS[item.color]};top:${((item.start - from) / 60) * HOUR}px;height:${height(item.dur)};left:calc(${(col / cols) * 100}% + 2px);width:calc(${100 / cols}% - 4px)`;
  node.ondragstart = (e) => e.dataTransfer.setData("text/plain", item.id);

  // Untere Kante ziehen ändert die Dauer in 15-Minuten-Schritten.
  let startY = null, dur = item.dur;
  grip.onclick = (e) => e.stopPropagation();
  grip.onpointerdown = (e) => {
    e.preventDefault();
    node.draggable = false;
    startY = e.clientY;
    grip.setPointerCapture(e.pointerId);
  };
  grip.onpointermove = (e) => {
    if (startY === null) return;
    const raw = item.dur + ((e.clientY - startY) / HOUR) * 60;
    dur = Math.max(15, Math.min(1440 - item.start, Math.round(raw / 15) * 15));
    node.style.height = height(dur);
  };
  grip.onpointerup = grip.onpointercancel = () => {
    if (startY === null) return;
    startY = null;
    item.dur = dur;
    setTimeout(commit); // erst nach dem Klick neu zeichnen, sonst öffnet sich der Editor
  };
  return node;
}

function stepText(item) {
  const steps = item.steps ?? [];
  return steps.length ? ` · ${steps.filter((s) => s.done).length}/${steps.length} steps` : "";
}

function column(key, from, to) {
  const node = el("div", { className: "column" });
  node.style.height = `${((to - from) / 60) * HOUR}px`;
  const timeAt = (e, step) => from + Math.floor((((e.clientY - node.getBoundingClientRect().top) / HOUR) * 60) / step) * step;
  node.onclick = (e) => openEditor({ date: key, start: Math.min(1425, timeAt(e, 30)), dur: 60 });
  node.ondragover = (e) => e.preventDefault();
  node.ondrop = (e) => {
    e.preventDefault();
    const item = state.items.find((i) => i.id === e.dataTransfer.getData("text/plain"));
    if (!item) return;
    item.date = key;
    item.start = Math.max(0, Math.min(1425, timeAt(e, 15)));
    commit();
  };
  node.append(...layout(onDay(key).filter((i) => i.start !== null)).map((p) => block(p, from)));
  if (key === todayKey()) {
    const d = new Date();
    const min = d.getHours() * 60 + d.getMinutes();
    if (min >= from && min <= to) {
      const line = el("div", { className: "now" });
      line.style.top = `${((min - from) / 60) * HOUR}px`;
      node.append(line);
    }
  }
  return node;
}

function renderTimeline() {
  const week = state.view === "week";
  const monday = mondayOf(selected);
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(monday, i));
  const shown = week ? days : [selected];

  $("view-day").classList.toggle("on", !week);
  $("view-week").classList.toggle("on", week);

  $("strip").replaceChildren(...days.map((key) => {
    const items = onDay(key);
    const button = el("button", { type: "button", onclick: () => select(key) },
      el("small", { textContent: fmt(key, { weekday: "short" }) }),
      el("b", { textContent: dateOf(key).getDate() }),
      dayWeather(key),
      el("span", { className: "dots" }, ...items.slice(0, 4).map((i) => {
        const dot = el("i");
        dot.style.background = COLORS[i.color];
        return dot;
      })));
    button.classList.toggle("selected", key === selected);
    button.classList.toggle("today", key === todayKey());
    return button;
  }));

  // Standard 7–22 Uhr, bei Bedarf länger.
  const timed = shown.flatMap(onDay).filter((i) => i.start !== null);
  const from = Math.floor(Math.min(420, ...timed.map((i) => i.start)) / 60) * 60;
  const to = Math.ceil(Math.max(1320, ...timed.map((i) => i.start + i.dur)) / 60) * 60;
  const hours = el("div", { className: "hours" });
  for (let m = from; m < to; m += 60) {
    hours.append(el("span", {}, clock(m), el("small", { textContent: week ? "" : hourTemp(selected, m / 60) })));
  }

  $("timeline").className = week ? "week" : "day";
  $("timeline").replaceChildren(hours, ...shown.map((key) => column(key, from, to)));
}

// ---------- Aufgabenlisten ----------
function taskRow(item) {
  const li = el("li", { draggable: true }, doneBox(item),
    el("button", { type: "button", className: "title", textContent: (item.prio ? "! " : "") + item.title, onclick: () => openEditor(item) }),
    el("small", { textContent: span(item.dur) }));
  li.classList.toggle("done", item.done);
  li.style.setProperty("--c", COLORS[item.color]);
  li.ondragstart = (e) => e.dataTransfer.setData("text/plain", item.id);
  return li;
}

function renderTasks() {
  const lists = {
    anytime: [onDay(selected).filter((i) => i.start === null), "Nothing open."],
    inbox: [state.items.filter((i) => !i.date && (!i.done || i.doneOn === todayKey())), "Empty. Everything is planned."],
  };
  for (const [id, [items, empty]] of Object.entries(lists)) {
    $(id).replaceChildren(...(items.length ? items.map(taskRow) : [el("li", { className: "empty", textContent: empty })]));
  }
}

document.querySelectorAll("[data-drop]").forEach((list) => {
  list.ondragover = (e) => e.preventDefault();
  list.ondrop = (e) => {
    e.preventDefault();
    const item = state.items.find((i) => i.id === e.dataTransfer.getData("text/plain"));
    if (!item) return;
    item.date = list.dataset.drop === "inbox" ? null : selected;
    item.start = null;
    commit();
  };
});

// ---------- Gewohnheiten ----------
function streak(habit) {
  let key = habit.days[todayKey()] ? todayKey() : addDays(todayKey(), -1);
  let count = 0;
  while (habit.days[key]) { count++; key = addDays(key, -1); }
  return count;
}

function renderHabits() {
  $("habits").replaceChildren(...state.habits.map((habit, index) => {
    const week = el("div", { className: "week-dots" });
    for (let i = 6; i >= 0; i--) {
      const key = addDays(todayKey(), -i);
      const dot = el("button", {
        type: "button", textContent: fmt(key, { weekday: "narrow" }),
        ariaLabel: `${habit.name}, ${fmt(key, { weekday: "long" })}`, ariaPressed: String(Boolean(habit.days[key])),
        onclick: () => { toggleHabit(habit, key); },
      });
      week.append(dot);
    }
    const remove = el("button", { type: "button", className: "remove", textContent: "×", ariaLabel: `Delete ${habit.name}`,
      onclick: () => { if (confirm(`Delete “${habit.name}”?`)) { state.habits.splice(index, 1); commit(); } } });
    return el("li", {},
      el("div", { className: "habit-head" }, el("span", { textContent: `${habit.icon} ${habit.name}` }), el("small", { textContent: `${streak(habit)} ${streak(habit) === 1 ? "day" : "days"}` }), remove),
      week);
  }));
}

$("habit-form").onsubmit = (e) => {
  e.preventDefault();
  const name = $("habit-name").value.trim();
  if (name) state.habits.push(fixHabit({ name, days: {} }));
  e.target.reset();
  commit();
};

// ---------- Schnell erfassen: "tomorrow 14:00 Workout 45m #Fitness !" ----------
function addFromText(text) {
  const item = { id: newId(), date: null, start: null, dur: 30, color: state.items.length % COLORS.length, done: false, project: "", prio: false };
  const take = (pattern, use) => { text = text.replace(pattern, (...m) => { use(m); return " "; }); };
  take(/(?:^|\s)#([^\s#]+)/, (m) => { item.project = m[1].slice(0, 30); });
  take(/(?:^|\s)!(?=\s|$)/, () => { item.prio = true; });
  take(/(?:^|\s)(today|tomorrow|heute|morgen)(?=\s|$)/i, (m) => { item.date = ["today", "heute"].includes(m[1].toLowerCase()) ? todayKey() : addDays(todayKey(), 1); });
  take(/\b([01]?\d|2[0-3]):([0-5]\d)\b/, (m) => { item.start = Number(m[1]) * 60 + Number(m[2]); item.date ??= selected; });
  take(/\b(\d+(?:[.,]\d+)?)\s*(min|m|h)\b/i, (m) => {
    const value = parseFloat(m[1].replace(",", ".")) * (m[2].toLowerCase() === "h" ? 60 : 1);
    item.dur = Math.min(720, Math.max(15, Math.round(value)));
  });
  item.title = text.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!item.title) return false;
  state.items.push(item);
  commit();
  return true;
}
$("quick-form").onsubmit = (e) => {
  e.preventDefault();
  if (addFromText($("quick").value)) e.target.reset();
};

// ---------- Editor ----------
let editing = null;

$("f-colors").append(...COLORS.map((color, i) => {
  const input = el("input", { type: "radio", name: "color", value: i, ariaLabel: `Color ${i + 1}` });
  input.style.setProperty("--c", color);
  return input;
}));

let steps = [];
const projectNames = () => [...new Set(state.items.map((i) => i.project).filter(Boolean))].sort((a, b) => a.localeCompare(b, "en"));

function renderSteps() {
  $("f-steps").replaceChildren(...steps.map((step, index) => {
    const box = el("input", { type: "checkbox", checked: step.done, ariaLabel: step.text, onchange: () => { step.done = box.checked; } });
    return el("li", {}, box, el("span", { textContent: step.text }),
      el("button", { type: "button", className: "remove", textContent: "×", ariaLabel: "Delete step", onclick: () => { steps.splice(index, 1); renderSteps(); } }));
  }));
}
function addStep() {
  const text = $("f-step-new").value.trim();
  $("f-step-new").value = "";
  if (text) steps.push({ text, done: false });
  renderSteps();
}
$("f-step-new").onkeydown = (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  addStep();
};

function openEditor(item) {
  editing = item;
  steps = (item.steps ?? []).map((s) => ({ ...s }));
  $("f-step-new").value = "";
  renderSteps();
  $("f-status").value = status(item);
  $("f-repeat").value = item.repeat ?? "";
  $("f-project").value = item.project ?? "";
  $("f-prio").checked = Boolean(item.prio);
  $("project-names").replaceChildren(...projectNames().map((name) => el("option", { value: name })));
  const exists = Boolean(item.id);
  $("edit-heading").textContent = exists ? "Edit block" : "New block";
  $("f-title").value = item.title ?? "";
  $("f-date").value = item.date ?? "";
  $("f-start").value = item.start == null ? "" : clock(item.start);
  const dur = String(item.dur ?? 60);
  if (![...$("f-dur").options].some((o) => o.value === dur)) $("f-dur").add(new Option(span(Number(dur)), dur));
  $("f-dur").value = dur;
  document.querySelector(`[name=color][value="${item.color ?? 0}"]`).checked = true;
  $("f-delete").hidden = $("f-focus").hidden = !exists;
  $("editor").showModal();
}

$("edit-form").onsubmit = () => {
  const title = $("f-title").value.trim();
  if (!title) return;
  const date = $("f-date").value || null;
  const values = {
    title, date,
    start: date && $("f-start").value ? minutes($("f-start").value) : null,
    dur: Number($("f-dur").value),
    color: Number(document.querySelector("[name=color]:checked").value),
    repeat: $("f-repeat").value,
    project: $("f-project").value.trim(),
    prio: $("f-prio").checked,
  };
  addStep(); // noch nicht bestätigten Schritt übernehmen
  values.steps = steps;
  if (!editing.id) {
    editing = { id: newId(), done: false };
    state.items.push(editing);
  }
  Object.assign(editing, values);
  setStatus(editing, $("f-status").value);
  commit();
};
$("f-cancel").onclick = () => $("editor").close();
$("f-delete").onclick = () => {
  state.items.splice(state.items.indexOf(editing), 1);
  $("editor").close();
  commit();
};
$("f-focus").onclick = () => {
  $("editor").close();
  $("focus-title").textContent = editing.title;
  resetTimer();
  startTimer();
};

// ---------- Tag planen und Tagesabschluss ----------
let ritualItems = [];
const MOODS = [["😞", "Bad"], ["🙁", "Meh"], ["😐", "Okay"], ["🙂", "Good"], ["😄", "Great"]];
$("moods").append(...MOODS.map(([face, name], i) =>
  el("label", { title: name }, el("input", { type: "radio", name: "mood", value: i + 1, ariaLabel: name }), el("span", { textContent: face }))));

function openRitual(kind) {
  const planning = kind === "plan";
  const today = todayKey();
  go("today");
  select(today);
  ritualItems = state.items.filter((i) => !i.done && (planning ? !i.date || i.date < today : i.date === today));
  $("ritual-title").textContent = planning ? "What will you do today?" : "Wrap up your day";
  const done = onDay(today).filter((i) => i.done);
  $("ritual-text").textContent = planning
    ? (ritualItems.length ? "Pick from your inbox and unfinished tasks. Less is more." : "Nothing open. Use Quick add to add tasks.")
    : `${done.length} done (${span(done.reduce((s, i) => s + i.dur, 0))}). Open tasks you leave ticked move to tomorrow.`;
  $("ritual-list").replaceChildren(...ritualItems.map((item) =>
    el("li", {}, el("label", {}, el("input", { type: "checkbox", value: item.id, checked: !planning }), `${item.title} · ${span(item.dur)}`))));
  $("reflect-part").hidden = planning;
  document.querySelectorAll("[name=mood]").forEach((r) => { r.checked = Number(r.value) === state.moods[today]; });
  $("reflect").value = state.reflections[today] ?? "";
  $("ritual-ok").textContent = planning ? "Add to today" : "Finish day";
  $("ritual").dataset.kind = kind;
  $("ritual").returnValue = "";
  $("ritual").showModal();
}

$("ritual").onclose = () => {
  if ($("ritual").returnValue !== "ok") return;
  const planning = $("ritual").dataset.kind === "plan";
  const ids = [...document.querySelectorAll("#ritual-list input:checked")].map((i) => i.value);
  for (const item of ritualItems.filter((i) => ids.includes(i.id))) {
    item.date = planning ? todayKey() : addDays(todayKey(), 1);
    item.start = null;
  }
  if (!planning) {
    state.reflections[todayKey()] = $("reflect").value.trim();
    const mood = document.querySelector("[name=mood]:checked");
    if (mood) state.moods[todayKey()] = Number(mood.value);
  }
  commit();
};

// ---------- Fokus-Timer ----------
let length = 25 * 60000, remaining = length, endTime = 0, startedAt = 0, interval = null;

function showTime() {
  const s = Math.ceil(remaining / 1000);
  const text = `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
  $("timer").textContent = text;
  $("ring").style.setProperty("--p", `${(1 - remaining / length) * 100}%`);
  $("mini-timer").hidden = !interval || page === "today";
  $("mini-timer").textContent = `${text} · ${$("focus-title").textContent}`;
  document.title = interval ? `${text} · Focus` : SITE.name;
}
function stopTimer(label) {
  if (interval) {
    const spent = (Math.min(Date.now(), endTime) - startedAt) / 60000;
    state.focus[todayKey()] = (state.focus[todayKey()] ?? 0) + spent;
    save();
  }
  clearInterval(interval);
  interval = null;
  $("timer-toggle").textContent = label;
  showTime();
}
// Zwei kurze Töne, wenn die Zeit um ist.
function chime() {
  try {
    const audio = new AudioContext();
    [660, 880].forEach((pitch, i) => {
      const tone = audio.createOscillator(), volume = audio.createGain(), at = audio.currentTime + i * 0.25;
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0.15, at);
      volume.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
      tone.connect(volume).connect(audio.destination);
      tone.start(at);
      tone.stop(at + 0.5);
    });
  } catch { /* ohne Ton weiter */ }
}
function tick() {
  remaining = Math.max(0, endTime - Date.now());
  showTime();
  if (remaining) return;
  stopTimer("Done!");
  chime();
  render();
}
function startTimer() {
  if (!remaining) remaining = length;
  startedAt = Date.now();
  endTime = startedAt + remaining;
  interval = setInterval(tick, 250);
  $("timer-toggle").textContent = "Pause";
}
function resetTimer() {
  stopTimer("Start");
  remaining = length;
  showTime();
}
addEventListener("pagehide", () => { if (interval) { remaining = Math.max(0, endTime - Date.now()); stopTimer("Resume"); } });
$("timer-toggle").onclick = $("mini-timer").onclick = () => {
  if (!interval) return startTimer();
  tick();
  if (interval) stopTimer("Resume");
};
$("timer-reset").onclick = () => { $("focus-title").textContent = "Open focus"; resetTimer(); };
$("timer-length").onclick = () => {
  length = length === 25 * 60000 ? 50 * 60000 : 25 * 60000;
  $("timer-length").textContent = `${length / 60000} min`;
  resetTimer();
};

// ---------- Navigation ----------
function setView(view) { state.view = view; commit(); }
function moveMonth(step) {
  const d = dateOf(`${month}-01`);
  d.setMonth(d.getMonth() + step);
  month = keyOf(d).slice(0, 7);
  renderMonth();
}
$("view-day").onclick = () => setView("day");
$("view-week").onclick = () => setView("week");
$("prev").onclick = () => select(addDays(selected, state.view === "week" ? -7 : -1));
$("next").onclick = () => select(addDays(selected, state.view === "week" ? 7 : 1));
$("goto-today").onclick = () => select(todayKey());
$("month-prev").onclick = () => moveMonth(-1);
$("month-next").onclick = () => moveMonth(1);
$("new").onclick = () => openEditor({ date: selected, start: 540, dur: 60 });
$("plan").onclick = () => openRitual("plan");
$("shutdown").onclick = () => openRitual("shutdown");

// ---------- Darstellung ----------
// weather.js und workspace.js tragen hier ihre Bereiche ein; workspace.js startet die App.
const pages = {};
let page = "today";

function render() {
  renderHeader();
  renderMonth();
  renderTimeline();
  renderTasks();
  renderHabits();
  renderLinks();
  renderChip();
  pages[page]?.();
}