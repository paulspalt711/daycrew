// ---------- Habit tracker: one month as a grid, habits as rows, days as columns ----------
const HABIT_ICONS = ["💪", "🏃", "🧘", "🚶", "💧", "🥗", "🍎", "😴", "⏰", "📚", "✍️", "🎓", "🧠", "🗣️", "💻", "🎨", "🎸", "🧹", "🛏️", "🚿", "💊", "💰", "📵", "🚭", "🙏", "❤️", "☀️", "✨"];
const KNOWN_ICONS = { Sport: "💪", Workout: "💪", Reading: "📚", "Drink water": "💧" };

// Fills in what older or quickly added habits are missing.
function fixHabit(habit) {
  habit.id ??= newId();
  habit.icon ??= KNOWN_ICONS[habit.name] ?? "✨";
  habit.color ??= state.habits.indexOf(habit) < 0 ? state.habits.length % COLORS.length : state.habits.indexOf(habit) % COLORS.length;
  habit.goal ??= 7; // days per week
  return habit;
}
state.habits.forEach(fixHabit);

let habitMonth = todayKey().slice(0, 7);
let habitScroll = null;   // null: scroll to today on the next draw
let lastCell = null;      // the cell just clicked, to animate it and keep the focus

const monthDays = (month) => {
  const [y, m] = month.split("-").map(Number);
  return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${month}-${pad(i + 1)}`);
};
const doneShare = (key) => state.habits.length ? state.habits.filter((h) => h.days[key]).length / state.habits.length : 0;

function toggleHabit(habit, key) {
  habit.days[key] = !habit.days[key];
  if (!habit.days[key]) delete habit.days[key];
  const perfect = habit.days[key] && doneShare(key) === 1;
  commit();
  if (perfect) celebrate(key);
}

function celebrate(key) {
  const box = el("div", { className: "party", role: "status" }, el("b", { textContent: key === todayKey() ? "Perfect day! 🎉" : `Perfect ${fmt(key, { weekday: "long" })}! 🎉` }));
  for (let i = 0; i < 60; i++) {
    const bit = el("i");
    bit.style.cssText = `left:${Math.random() * 100}%;background:${COLORS[i % COLORS.length]};animation-delay:${Math.random() * 0.4}s;--turn:${Math.round(Math.random() * 900)}deg;--drift:${Math.round(Math.random() * 160 - 80)}px`;
    box.append(bit);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 2600);
}

// Share of habits done per day, as an area chart.
function habitChart(days) {
  const past = days.filter((key) => key <= todayKey());
  const values = past.map((key) => Math.round(doneShare(key) * 100));
  const x = (i) => i + 0.5;
  const line = values.map((v, i) => `${x(i)},${100 - v}`).join(" ");
  const plot = el("div", { className: "ht-plot" });
  if (past.length) {
    plot.innerHTML = `<svg viewBox="0 0 ${days.length} 100" preserveAspectRatio="none" aria-hidden="true">
      <polygon points="${x(0)},100 ${line} ${x(past.length - 1)},100" fill="var(--accent)" opacity="0.2"/>
      <polyline points="${line}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
  }
  const hits = el("div", { className: "ht-hits" }, ...days.map((key, i) => {
    const col = el("div");
    if (i >= past.length) return col;
    const dot = el("i");
    dot.style.top = `${100 - values[i]}%`;
    col.append(dot);
    return withTip(col, `${fmt(key, { weekday: "short", day: "numeric", month: "short" })}: ${values[i]}% done`);
  }));
  plot.append(hits);
  return el("section", { className: "panel ht-chart" }, el("h2", { textContent: "Daily progress" }),
    el("div", { className: "ht-frame" }, el("div", { className: "ht-axis" }, ...["100%", "50%", "0%"].map((t) => el("small", { textContent: t }))), plot),
    asTable(["Day", "Done"], past.map((key, i) => [fmt(key, { day: "numeric", month: "short" }), `${values[i]}%`])));
}

function habitGrid(days) {
  const today = todayKey();
  // Weeks run Monday to Sunday; every second one is tinted.
  const weeks = [];
  for (const key of days) {
    if (!weeks.length || dateOf(key).getDay() === 1) weeks.push([]);
    weeks.at(-1).push(key);
  }
  const tint = new Map(weeks.flatMap((week, i) => week.map((key) => [key, i % 2 ? " alt" : ""])));
  const dayCell = (key, ...content) => el("td", { className: `ht-day${tint.get(key)}${key === today ? " is-today" : ""}` }, ...content);

  const head = el("thead", {},
    el("tr", {}, el("th", { className: "ht-name" }), ...weeks.map((week, i) => el("th", { colSpan: week.length, className: `ht-week${i % 2 ? " alt" : ""}`, textContent: week.length > 2 ? `Week ${i + 1}` : "" })), el("th")),
    el("tr", {}, el("th", { className: "ht-name", textContent: "Habit" }),
      ...days.map((key) => el("th", { className: `ht-day${tint.get(key)}${key === today ? " is-today" : ""}` }, el("small", { textContent: fmt(key, { weekday: "narrow" }) }), String(dateOf(key).getDate()))),
      el("th", { className: "ht-progress", textContent: "Progress" })));

  const rows = state.habits.map((habit) => {
    const count = days.filter((key) => habit.days[key]).length;
    const goal = Math.max(1, Math.round((habit.goal / 7) * days.length));
    const share = Math.min(100, Math.round((count / goal) * 100));
    const fill = el("i");
    fill.style.width = `${share}%`;
    const row = el("tr", {},
      el("th", { className: "ht-name" }, el("button", { type: "button", className: "bare", title: "Edit habit", onclick: () => openHabit(habit) },
        el("span", { className: "ht-icon", textContent: habit.icon }), el("span", {}, habit.name, el("small", { textContent: streak(habit) ? `🔥 ${streak(habit)}` : `${habit.goal}× a week` })))),
      ...days.map((key) => {
        const on = Boolean(habit.days[key]);
        const button = el("button", { type: "button", className: "ht-box", textContent: on ? "✓" : "", disabled: key > today, ariaPressed: String(on),
          ariaLabel: `${habit.name}, ${fmt(key, { day: "numeric", month: "long" })}`,
          onclick: () => { lastCell = `${habit.id} ${key}`; toggleHabit(habit, key); } });
        button.dataset.cell = `${habit.id} ${key}`;
        return dayCell(key, button);
      }),
      el("td", { className: "ht-progress" }, el("div", { className: "ht-bar-text" }, el("b", { textContent: `${share}%` }), el("small", { textContent: `${count}/${goal}` })), el("div", { className: "bar" }, fill)));
    row.style.setProperty("--c", COLORS[habit.color]);
    return row;
  });

  const foot = el("tfoot", {},
    el("tr", {}, el("th", { className: "ht-name", textContent: "Done" }), ...days.map((key) => {
      const share = Math.round(doneShare(key) * 100);
      const fill = el("i");
      fill.style.height = `${share}%`;
      return dayCell(key, key > today ? "" : el("div", { className: `ht-daily${share === 100 ? " full" : ""}`, title: `${share}%` }, fill));
    }), el("td")),
    el("tr", {}, el("th", { className: "ht-name", textContent: "Mood" }), ...days.map((key) => {
      const mood = state.moods[key];
      const button = el("button", { type: "button", className: "ht-mood", disabled: key > today, textContent: mood ? MOODS[mood - 1][0] : "·",
        ariaLabel: `Mood, ${fmt(key, { day: "numeric", month: "long" })}: ${mood ? MOODS[mood - 1][1] : "not set"}`,
        onclick: () => {
          // Click through: great, good, okay, meh, bad, empty.
          if (!mood) state.moods[key] = 5;
          else if (mood > 1) state.moods[key] = mood - 1;
          else delete state.moods[key];
          lastCell = `mood ${key}`;
          commit();
        } });
      button.dataset.cell = `mood ${key}`;
      return dayCell(key, button);
    }), el("td")));

  return el("div", { className: "ht-scroll", id: "ht-scroll" }, el("table", { className: "ht" }, head, el("tbody", {}, ...rows), foot));
}

pages.habits = () => {
  const days = monthDays(habitMonth), today = todayKey();
  const past = days.filter((key) => key <= today);
  $("habit-month").textContent = fmt(days[0], { month: "long", year: "numeric" });
  $("habit-next").disabled = habitMonth >= today.slice(0, 7);

  if (!state.habits.length) {
    $("tracker").replaceChildren(el("section", { className: "panel empty-page" }, icon("habits"), el("h2", { textContent: "Start your first habit" }),
      el("p", { className: "hint", textContent: "Pick something small you want to do often, like drinking water or reading 10 pages." })));
    return;
  }

  const counts = state.habits.map((habit) => ({ habit, count: days.filter((key) => habit.days[key]).length, goal: Math.max(1, Math.round((habit.goal / 7) * days.length)) }));
  const total = counts.reduce((sum, c) => sum + Math.min(c.count, c.goal), 0), goal = counts.reduce((sum, c) => sum + c.goal, 0);
  const share = Math.round((total / goal) * 100);
  const ring = el("div", { className: "ring" }, el("span", { textContent: `${share}%` }));
  ring.style.setProperty("--p", `${share}%`);
  const doneToday = state.habits.filter((h) => h.days[today]).length;
  const top = [...counts].sort((a, b) => b.count / b.goal - a.count / a.goal).slice(0, 5);

  const before = $("ht-scroll")?.scrollLeft;
  $("tracker").replaceChildren(
    el("div", { className: "ht-top" },
      el("section", { className: "panel ht-ring" }, el("h2", { textContent: "Month goal" }), ring, el("small", { textContent: `${total} of ${goal} check-ins` })),
      habitChart(days),
      el("section", { className: "panel" }, el("h2", { textContent: "Top habits" }), el("ol", { className: "ht-rank" }, ...top.map((c) =>
        el("li", {}, el("span", { textContent: `${c.habit.icon} ${c.habit.name}` }), el("b", { textContent: `${Math.min(100, Math.round((c.count / c.goal) * 100))}%` })))))),
    el("div", { className: "tiles" },
      tile("Today", `${doneToday}/${state.habits.length}`),
      tile("Perfect days", past.filter((key) => doneShare(key) === 1).length),
      tile("Best streak now", `🔥 ${Math.max(0, ...state.habits.map(streak))}`),
      tile("Daily average", `${past.length ? Math.round((past.reduce((sum, key) => sum + doneShare(key), 0) / past.length) * 100) : 0}%`)),
    el("section", { className: "panel ht-panel" }, habitGrid(days)));

  // Keep the scroll position while ticking; start at today when the month opens.
  const scroller = $("ht-scroll");
  if (habitScroll === null) {
    const now = scroller.querySelector("th.is-today");
    scroller.scrollLeft = now ? now.offsetLeft + now.offsetWidth * 2 - scroller.clientWidth : 0;
    habitScroll = true;
  } else scroller.scrollLeft = before ?? 0;
  if (lastCell) {
    const cell = [...document.querySelectorAll("[data-cell]")].find((node) => node.dataset.cell === lastCell);
    cell?.classList.add("pop");
    cell?.focus({ preventScroll: true });
    lastCell = null;
  }
};

function moveHabitMonth(step) {
  const d = dateOf(`${habitMonth}-01`);
  d.setMonth(d.getMonth() + step);
  habitMonth = keyOf(d).slice(0, 7);
  habitScroll = null;
  render();
}
$("habit-prev").onclick = () => moveHabitMonth(-1);
$("habit-next").onclick = () => moveHabitMonth(1);

// ---------- Add and edit habits ----------
let editedHabit = null;
$("h-icons").append(...HABIT_ICONS.map((face) => el("label", {}, el("input", { type: "radio", name: "h-icon", value: face, ariaLabel: face }), el("span", { textContent: face }))));
$("h-colors").append(...COLORS.map((color, i) => {
  const input = el("input", { type: "radio", name: "h-color", value: i, ariaLabel: `Color ${i + 1}` });
  input.style.setProperty("--c", color);
  return input;
}));

function openHabit(habit) {
  editedHabit = habit;
  $("h-heading").textContent = habit ? "Edit habit" : "New habit";
  $("h-name").value = habit?.name ?? "";
  $("h-goal").value = habit?.goal ?? 7;
  const face = habit?.icon ?? "✨";
  document.querySelectorAll("[name=h-icon]").forEach((r) => { r.checked = r.value === face; });
  document.querySelector(`[name=h-color][value="${habit?.color ?? state.habits.length % COLORS.length}"]`).checked = true;
  $("h-delete").hidden = !habit;
  $("habit-dialog").showModal();
}
$("habit-new").onclick = () => openHabit(null);
$("h-cancel").onclick = () => $("habit-dialog").close();
$("h-delete").onclick = () => {
  if (!confirm(`Delete “${editedHabit.name}” and all its check-ins?`)) return;
  state.habits.splice(state.habits.indexOf(editedHabit), 1);
  $("habit-dialog").close();
  commit();
};
$("h-form").onsubmit = () => {
  const values = {
    name: $("h-name").value.trim(), goal: Number($("h-goal").value),
    icon: document.querySelector("[name=h-icon]:checked")?.value ?? editedHabit?.icon ?? "✨",
    color: Number(document.querySelector("[name=h-color]:checked").value),
  };
  if (!values.name) return;
  if (editedHabit) Object.assign(editedHabit, values);
  else state.habits.push(fixHabit({ ...values, days: {} }));
  commit();
};
