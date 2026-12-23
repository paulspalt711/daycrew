// Wetter von Open-Meteo: kostenlos für private Nutzung, ohne Konto und ohne Schlüssel.
const CLOUD = "M7 14h10a3.7 3.7 0 0 0 .5-7.4A5.6 5.6 0 0 0 6.5 7.2 3.5 3.5 0 0 0 7 14z";
const ICONS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5z"/>',
  partly: '<path d="M8 2.5V4M3 8h1.5M4.4 4.4l1 1M11.6 4.4l-1 1M5.6 10a3.2 3.2 0 0 1 5-3.2"/><path d="M9 20h8a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8 13.6 3.2 3.2 0 0 0 9 20z"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 10.5 3.8 3.8 0 0 0 7 18z"/>',
  fog: '<path d="M5 8h14M3 12h18M6 16h12"/>',
  rain: `<path d="${CLOUD}"/><path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3"/>`,
  snow: `<path d="${CLOUD}"/><path d="M8 18h.01M12 18h.01M16 18h.01M10 21h.01M14 21h.01"/>`,
  storm: `<path d="${CLOUD}"/><path d="M12.5 15l-2.5 4h3l-2 3.5"/>`,
  today: '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/>',
  board: '<path d="M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z"/>',
  habits: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.5"/>',
  notes: '<path d="M6 3h9l4 4v14H6zM9 12h7M9 16h5"/>',
  goals: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  review: '<path d="M5 20v-7M12 20V5M19 20V10"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
};
ICONS.weather = ICONS.partly;
ICONS.settings = '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>';

const icon = (name) => el("span", {
  className: `ico i-${name}`,
  innerHTML: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`,
});

function describe(code, day = 1) {
  if (code === 0) return [day ? "sun" : "moon", "Clear"];
  if (code <= 2) return [day ? "partly" : "moon", "Partly cloudy"];
  if (code === 3) return ["cloud", "Overcast"];
  if (code <= 48) return ["fog", "Fog"];
  if (code <= 57) return ["rain", "Drizzle"];
  if (code <= 67) return ["rain", "Rain"];
  if (code <= 77) return ["snow", "Snow"];
  if (code <= 82) return ["rain", "Rain showers"];
  if (code <= 86) return ["snow", "Snow showers"];
  return ["storm", "Thunderstorm"];
}

// ---------- Tooltip und Tabelle, auch für den Rückblick ----------
function withTip(node, text) {
  node.tabIndex = 0;
  node.ariaLabel = text;
  const show = () => {
    const box = node.getBoundingClientRect();
    $("tip").textContent = text;
    $("tip").hidden = false;
    const width = $("tip").offsetWidth;
    $("tip").style.left = `${Math.max(8, Math.min(innerWidth - width - 8, box.left + box.width / 2 - width / 2))}px`;
    $("tip").style.top = `${Math.max(8, box.top - $("tip").offsetHeight - 6)}px`;
  };
  const hide = () => { $("tip").hidden = true; };
  Object.assign(node, { onpointerenter: show, onpointerleave: hide, onfocus: show, onblur: hide });
  return node;
}

function asTable(head, rows) {
  const row = (cells, tag) => el("tr", {}, ...cells.map((c) => el(tag, { textContent: c })));
  return el("details", {}, el("summary", { textContent: "Show as table" }),
    el("div", { className: "table-wrap" }, el("table", {}, el("thead", {}, row(head, "th")), el("tbody", {}, ...rows.map((r) => row(r, "td"))))));
}

// ---------- Daten ----------
let forecast = read(WEATHER_STORE, null);
let loading = false;
const cityKey = (city) => `${city.latitude},${city.longitude}`;
const current = () => state.city && forecast?.city === cityKey(state.city) ? forecast.data : null;
const deg = (n) => `${Math.round(n)}°`;

async function loadWeather() {
  if (!state.city || loading || !hasPage("weather")) return;
  const city = state.city;
  if (current() && Date.now() - forecast.at < 30 * 60000) return;
  loading = true;
  if (!current()) $("weather-status").textContent = "Loading weather …";
  const query = new URLSearchParams({
    latitude: city.latitude, longitude: city.longitude, timezone: "auto", forecast_days: 7,
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day",
    hourly: "temperature_2m,precipitation_probability,weather_code,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max",
  });
  try {
    const response = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`);
    if (!response.ok) throw new Error(response.status);
    forecast = { city: cityKey(city), at: Date.now(), data: await response.json() };
    localStorage.setItem(WEATHER_STORE, JSON.stringify(forecast));
    $("weather-status").textContent = "";
  } catch {
    $("weather-status").textContent = current()
      ? `No connection. Last updated: ${new Date(forecast.at).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}.`
      : "The weather could not be loaded. Check your internet connection.";
  }
  loading = false;
  render();
  if (state.city && cityKey(state.city) !== cityKey(city)) loadWeather(); // Ort wurde inzwischen gewechselt
}

$("city-form").onsubmit = async (e) => {
  e.preventDefault();
  $("weather-status").textContent = "Searching …";
  $("city-results").replaceChildren();
  try {
    const query = new URLSearchParams({ name: $("city").value.trim(), count: 6, language: "en" });
    const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${query}`);
    if (!response.ok) throw new Error(response.status);
    const { results = [] } = await response.json();
    $("weather-status").textContent = results.length ? "Which place do you mean?" : "No place found.";
    $("city-results").replaceChildren(...results.map((r) => el("li", {}, el("button", {
      type: "button", textContent: [r.name, r.admin1, r.country].filter(Boolean).join(", "),
      onclick: () => {
        state.city = { name: r.name, latitude: r.latitude, longitude: r.longitude };
        $("city-results").replaceChildren();
        $("weather-status").textContent = "";
        $("city").value = "";
        commit();
        loadWeather();
      },
    }))));
  } catch {
    $("weather-status").textContent = "Place search is not available right now.";
  }
};

// ---------- Wetter auf der Heute-Seite ----------
function dayWeather(key) {
  const daily = current()?.daily;
  const i = daily ? daily.time.indexOf(key) : -1;
  if (i < 0) return "";
  const [name, text] = describe(daily.weather_code[i]);
  return el("span", { className: "day-weather", title: `${text}, ${deg(daily.temperature_2m_min[i])} to ${deg(daily.temperature_2m_max[i])}` },
    icon(name), deg(daily.temperature_2m_max[i]));
}

function hourTemp(key, hour) {
  const hourly = current()?.hourly;
  const i = hourly ? hourly.time.indexOf(`${key}T${pad(hour)}:00`) : -1;
  return i < 0 ? "" : deg(hourly.temperature_2m[i]);
}

function renderChip() {
  const data = current();
  if (!data) {
    $("weather-chip").replaceChildren(icon("partly"), el("span", { textContent: state.city ? state.city.name : "Choose a place for weather" }));
    return;
  }
  const [name, text] = describe(data.current.weather_code, data.current.is_day);
  $("weather-chip").replaceChildren(icon(name), el("b", { textContent: deg(data.current.temperature_2m) }),
    el("span", {}, text, el("small", { textContent: state.city.name })));
}

// ---------- Wetterseite ----------
function advice(data, from) {
  const h = data.hourly, day = data.daily, tips = [];
  const rest = h.time.map((t, i) => i).filter((i) => i >= from && h.time[i].slice(0, 10) === h.time[from].slice(0, 10));
  const wet = rest.find((i) => h.precipitation_probability[i] >= 50);
  if (wet !== undefined) tips.push(`Take an umbrella: ${h.precipitation_probability[wet]}% chance of rain from ${h.time[wet].slice(11)}.`);
  else tips.push("It should stay dry today.");
  if (day.temperature_2m_min[0] <= 0) tips.push("Frost today. Watch out for icy paths.");
  if (day.temperature_2m_max[0] >= 28) tips.push("It will be hot. Drink enough water.");
  if (day.uv_index_max[0] >= 6) tips.push("High UV index. Remember sunscreen.");
  if (data.current.wind_speed_10m >= 40) tips.push("It is very windy.");
  return tips;
}

function hourlyChart(data, from) {
  const h = data.hourly, WIDTH = 46, HEIGHT = 90;
  const hours = Array.from({ length: 24 }, (_, i) => from + i).filter((i) => i < h.time.length);
  const temps = hours.map((i, n) => n === 0 ? data.current.temperature_2m : h.temperature_2m[i]);
  const min = Math.min(...temps), range = Math.max(4, Math.max(...temps) - min);
  const x = (n) => n * WIDTH + WIDTH / 2;
  const y = (t) => HEIGHT - 14 - ((t - min) / range) * (HEIGHT - 44);
  const svg = `<svg width="${hours.length * WIDTH}" height="${HEIGHT}" aria-hidden="true"><polyline fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" points="${temps.map((t, n) => `${x(n)},${y(t)}`).join(" ")}"/></svg>`;
  const chart = el("div", { className: "hourly" }, el("div", { className: "curve", innerHTML: svg }));
  hours.forEach((i, n) => {
    const time = h.time[i].slice(11), rain = h.precipitation_probability[i] ?? 0;
    const [name, text] = describe(h.weather_code[i], h.is_day[i]);
    const label = el("b", { textContent: n % 3 === 0 ? deg(temps[n]) : "" });
    label.style.top = `${y(temps[n]) - 24}px`;
    const fill = el("i");
    fill.style.height = `${rain}%`;
    chart.append(withTip(el("div", { className: "hour-col" },
      el("small", { textContent: n === 0 ? "Now" : time }), icon(name),
      el("div", { className: "temp" }, label), el("div", { className: "rain" }, fill)),
      `${time}: ${deg(temps[n])}, ${text}, ${rain}% rain`));
  });
  return el("section", { className: "panel" }, el("h2", { textContent: "Next 24 hours" }),
    el("div", { className: "hourly-scroll" }, chart),
    el("p", { className: "hint", textContent: "Line: temperature. Bars: chance of rain, a full bar is 100%." }),
    asTable(["Time", "Temperature", "Chance of rain"], hours.map((i, n) => [n === 0 ? "Now" : h.time[i].slice(11), deg(temps[n]), `${h.precipitation_probability[i] ?? 0}%`])));
}

function weekList(data) {
  const d = data.daily;
  const low = Math.min(...d.temperature_2m_min), span = Math.max(1, Math.max(...d.temperature_2m_max) - low);
  return el("section", { className: "panel" }, el("h2", { textContent: "7 days" }), el("ul", { className: "week-list" }, ...d.time.map((key, i) => {
    const [name, text] = describe(d.weather_code[i]);
    const bar = el("i");
    bar.style.left = `${((d.temperature_2m_min[i] - low) / span) * 100}%`;
    bar.style.right = `${100 - ((d.temperature_2m_max[i] - low) / span) * 100}%`;
    return el("li", { title: text },
      el("b", { textContent: key === todayKey() ? "Today" : fmt(key, { weekday: "short", day: "numeric" }) }), icon(name),
      el("small", { textContent: `${d.precipitation_probability_max[i] ?? 0}% rain` }),
      el("span", { textContent: deg(d.temperature_2m_min[i]) }), el("span", { className: "range" }, bar), el("span", { textContent: deg(d.temperature_2m_max[i]) }));
  })));
}

const tile = (label, value) => el("div", { className: "tile" }, el("small", { textContent: label }), el("b", { textContent: value }));

pages.weather = () => {
  const data = current();
  if (!data) {
    $("weather").replaceChildren(...(state.city ? [] : [el("section", { className: "panel empty-page" }, icon("partly"),
      el("h2", { textContent: "Where are you?" }),
      el("p", { className: "hint", textContent: "Search for your town above. The forecast then also shows in your day and week plan. Your place is sent to Open-Meteo to get it." }))]));
    return;
  }
  const now = data.current, d = data.daily;
  const from = Math.max(0, data.hourly.time.findIndex((t) => t.slice(0, 13) === now.time.slice(0, 13)));
  const [name, text] = describe(now.weather_code, now.is_day);
  $("weather").replaceChildren(
    el("div", { className: "weather-grid" },
      el("section", { className: "panel weather-now" }, icon(name),
        el("div", {}, el("p", { className: "eyebrow", textContent: state.city.name }), el("p", { className: "temp-now", textContent: deg(now.temperature_2m) }),
          el("p", { textContent: `${text}, feels like ${deg(now.apparent_temperature)}` }))),
      el("section", { className: "panel" }, el("h2", { textContent: "For your day" }), el("ul", { className: "tips" }, ...advice(data, from).map((t) => el("li", { textContent: t }))))),
    el("div", { className: "tiles" },
      tile("Wind", `${Math.round(now.wind_speed_10m)} km/h`), tile("Humidity", `${now.relative_humidity_2m}%`), tile("UV index", Math.round(d.uv_index_max[0])),
      tile("Sunrise", d.sunrise[0].slice(11)), tile("Sunset", d.sunset[0].slice(11))),
    hourlyChart(data, from), weekList(data),
    el("p", { className: "hint" }, "Weather data by ", el("a", { href: "https://open-meteo.com/", target: "_blank", rel: "noopener", textContent: "Open-Meteo.com" }), " (CC BY 4.0)"));
};
