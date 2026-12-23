// Demo mode: index.html?demo shows sample data under its own storage keys,
// so the real planner is never touched. The sample data is rebuilt on every load.
const DEMO = new URLSearchParams(location.search).has("demo");
const STORE = "planner-demo";
const WEATHER_STORE = DEMO ? "weather-demo" : BOOT?.viewing ? "weather-view" : `weather-${BOOT.me.id}`;

if (DEMO) {
  const day = (offset) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  };
  let count = 0;
  const task = (title, date, start, dur, color, more = {}) => ({ id: `demo${count++}`, title, date, start, dur, color, done: false, project: "", prio: false, steps: [], repeat: "", ...more });
  const at = (h, m = 0) => h * 60 + m;
  const done = (offset) => ({ done: true, doneOn: day(offset) });

  const items = [
    task("Morning routine", day(0), at(7, 30), 45, 1, { ...done(0) }),
    task("Study maths", day(0), at(9), 90, 0, { project: "School", prio: true, doing: true,
      steps: [{ text: "Read chapter 4", done: true }, { text: "Exercises 1 to 10", done: false }, { text: "Check answers", done: false }] }),
    task("Answer messages", day(0), at(11), 30, 3, { repeat: "daily" }),
    task("Lunch", day(0), at(12, 30), 60, 5),
    task("Work on website", day(0), at(14), 120, 4, { project: "Website" }),
    task("Call grandma", day(0), at(15), 30, 2),
    task("Workout", day(0), at(18), 60, 1, { project: "Fitness" }),
    task("Tidy desk", day(0), null, 15, 3),
    task("Study vocabulary", day(1), at(10), 45, 0, { project: "School", repeat: "weekdays" }),
    task("Meet friends", day(1), at(16), 120, 2),
    task("Run 5 km", day(2), at(9, 30), 45, 1, { project: "Fitness" }),
    task("Plan the week", day(-1), at(17), 45, 5, { ...done(-1) }),
    task("Return library books", day(-2), null, 30, 2),
    task("Buy a birthday present", null, null, 45, 2, { prio: true }),
    task("Pick a new book", null, null, 15, 0),
  ];
  const finished = ["Homework", "Workout", "Groceries", "Clean kitchen"];
  const focus = {}, sport = {}, reading = {}, water = {}, early = {}, walk = {}, phone = {}, bed = {}, moods = {};
  for (let i = 1; i <= 83; i++) {
    if (i % 3) sport[day(-i)] = true;
    if (i % 5 > 1 || i < 6) reading[day(-i)] = true;
    if (i % 4) water[day(-i)] = true;
    if (i % 7 > 1 || i < 4) early[day(-i)] = true;
    if (i % 2 || i % 6 === 0) walk[day(-i)] = true;
    if (i % 5 !== 3) phone[day(-i)] = true;
    if (i % 9) bed[day(-i)] = true;
    if (i < 40) moods[day(-i)] = [5, 4, 4, 3, 5, 2, 4][i % 7];
    if (i > 13) continue;
    focus[day(-i)] = [50, 75, 25, 100, 0, 50, 125][i % 7];
    for (let n = 0; n < (i * 3) % 5; n++) items.push(task(finished[n], day(-i), at(9 + n * 2), 60, n, done(-i)));
  }
  focus[day(0)] = 25;

  localStorage.setItem(STORE, JSON.stringify({
    english: true, view: "day", items, focus,
    habits: [
      { name: "Wake up at 7", icon: "⏰", goal: 7, days: { ...early, [day(0)]: true } },
      { name: "Make my bed", icon: "🛏️", goal: 7, days: { ...bed, [day(0)]: true } },
      { name: "Drink water", icon: "💧", goal: 7, days: { ...water, [day(0)]: true } },
      { name: "Workout", icon: "💪", goal: 5, days: sport },
      { name: "Read 10 pages", icon: "📚", goal: 7, days: { ...reading, [day(0)]: true } },
      { name: "Go for a walk", icon: "🚶", goal: 4, days: { ...walk, [day(0)]: true } },
      { name: "No phone in bed", icon: "📵", goal: 7, days: { ...phone, [day(0)]: true } },
    ],
    goals: [
      { id: "g1", title: "Read 12 books", current: 7, target: 12, unit: "books", due: day(120) },
      { id: "g2", title: "Run 100 km", current: 62, target: 100, unit: "km", due: day(45) },
      { id: "g3", title: "Save for a bike", current: 340, target: 500, unit: "€", due: "" },
    ],
    notes: [
      { id: "quick", title: "Quick note", body: "Ask about the project deadline.\nBuy milk.", updated: Date.now() },
      { id: "n1", title: "Website ideas", body: "Dark design\nShort start page\nPhoto gallery", updated: Date.now() - 86400000 },
      { id: "n2", title: "Packing list", body: "Charger\nHeadphones\nRain jacket", updated: Date.now() - 3 * 86400000 },
    ],
    reflections: { [day(-1)]: "Finished the week plan early and had time to read.", [day(-3)]: "Good focus in the morning, tired in the evening." },
    moods,
    links: ["https://www.wikipedia.org/", "https://open-meteo.com/"],
    city: { name: "Berlin", latitude: 52.52, longitude: 13.41 },
  }));

  const note = document.createElement("p");
  note.className = "demo-note";
  const link = document.createElement("a");
  link.href = "index.html";
  link.textContent = "Open my planner";
  note.append("Demo with sample data. Try anything: it resets when you reload. ", link);
  document.querySelector(".content").prepend(note);
  for (const id of ["export", "import"]) document.getElementById(id).hidden = true;
}
