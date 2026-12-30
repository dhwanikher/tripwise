import { findCities, readWeather, readRate } from "./api.js";

const $ = selector => document.querySelector(selector);
const categories = ["Sightseeing", "Food", "Shopping", "Adventure", "Transport", "Hotel", "Other"];
const currencies = ["AUD", "CAD", "CHF", "CNY", "EUR", "GBP", "HKD", "INR", "JPY", "KRW", "MXN", "NZD", "SGD", "THB", "USD"];
const currencyByCountry = {
  AU: "AUD", CA: "CAD", CH: "CHF", CN: "CNY", GB: "GBP", HK: "HKD", IN: "INR",
  JP: "JPY", KR: "KRW", MX: "MXN", NZ: "NZD", SG: "SGD", TH: "THB", US: "USD",
  AT: "EUR", BE: "EUR", CY: "EUR", DE: "EUR", EE: "EUR", ES: "EUR", FI: "EUR",
  FR: "EUR", GR: "EUR", HR: "EUR", IE: "EUR", IT: "EUR", LT: "EUR", LU: "EUR",
  LV: "EUR", MT: "EUR", NL: "EUR", PT: "EUR", SI: "EUR", SK: "EUR", BG: "EUR",
  AD: "EUR", MC: "EUR", SM: "EUR", VA: "EUR"
};
const storageKey = "tripwise-v1";
const state = {
  view: "dashboard", city: null, weather: null, weatherRequest: null, currency: null,
  rateRequest: null, trips: [], favorites: [], activeId: null, theme: "light",
  filters: { date: "", category: "" }, editor: null, comparison: [null, null]
};

function element(tag, text = "", className = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(text, action, id) {
  const node = element("button", text);
  node.type = "button";
  node.dataset.action = action;
  if (id !== undefined) node.dataset.id = id;
  return node;
}

function status(container, message, { error = false, loading = false, retry } = {}) {
  const box = element("div", message, error ? "status error" : "status");
  if (loading) box.append(element("div", "", "skeleton"));
  if (retry) box.append(button("Retry", retry));
  container.replaceChildren(box);
  container.setAttribute("aria-busy", String(loading));
}

function setOptions(select, values, placeholder) {
  select.replaceChildren();
  if (placeholder) select.append(new Option(placeholder, ""));
  for (const value of values) select.append(new Option(value, value));
}

let toastTimer;
function toast(message) {
  const box = $("#toast");
  box.textContent = message;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, 4200);
}

const isCity = city => city && Number.isFinite(city.id) && typeof city.name === "string" &&
  Number.isFinite(city.latitude) && Number.isFinite(city.longitude);
const isDate = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const isTime = value => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const isActivity = item => item && typeof item.id === "string" && typeof item.title === "string" &&
  isDate(item.date) && isTime(item.start) && isTime(item.end) && item.end > item.start &&
  categories.includes(item.category) && Number.isFinite(item.cost) && item.cost >= 0;
const isTrip = trip => trip && typeof trip.id === "string" && typeof trip.name === "string" &&
  isDate(trip.start) && isDate(trip.end) && trip.end >= trip.start &&
  currencies.includes(trip.currency) && Number.isFinite(trip.budget) && trip.budget > 0 &&
  Array.isArray(trip.activities) && trip.activities.every(isActivity) &&
  Array.isArray(trip.destinations) && trip.destinations.every(isCity);

function restore() {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (!Array.isArray(data?.trips) || !Array.isArray(data.favorites)) throw new Error("Invalid saved data");
    state.trips = data.trips.filter(isTrip);
    state.favorites = data.favorites.filter(isCity);
    state.activeId = state.trips.some(trip => trip.id === data.activeId) ? data.activeId : null;
    state.theme = data.theme === "dark" ? "dark" : "light";
    if (state.trips.length !== data.trips.length || state.favorites.length !== data.favorites.length) {
      toast("Some unreadable saved items could not be restored.");
    }
  } catch {
    toast("Saved data could not be read. You can start a new trip.");
  }
}

function persist(message) {
  const { trips, favorites, activeId, theme } = state;
  try {
    localStorage.setItem(storageKey, JSON.stringify({ trips, favorites, activeId, theme }));
    if (message) toast(message);
  } catch {
    toast("Browser storage is unavailable. Changes are kept until this page closes.");
  }
}

const activeTrip = () => state.trips.find(trip => trip.id === state.activeId);
const cityName = city => [city.name, city.country].filter(Boolean).join(", ");
const cityLocation = city => [...new Set([city.region, city.country].filter(Boolean))].join(", ");
const money = (value, currency) => new Intl.NumberFormat("en", { style: "currency", currency }).format(value);
const dayLabel = (date, options) => new Intl.DateTimeFormat("en", { ...options, timeZone: "UTC" }).format(new Date(date));
const temp = value => Number.isFinite(value) ? `${Math.round(value)}°` : "—";
const withUnit = (value, unit) => Number.isFinite(value) ? `${value}${unit}` : "—";
const localTime = timezone => {
  if (!timezone) return "Unavailable";
  try {
    return new Intl.DateTimeFormat("en", { timeStyle: "short", timeZone: timezone }).format(new Date());
  } catch {
    return "Unavailable";
  }
};

function metrics(data) {
  const grid = element("div", "", "metrics");
  for (const [label, value] of data) {
    const cell = element("div", "", "metric");
    cell.append(element("small", label), element("strong", value));
    grid.append(cell);
  }
  return grid;
}

function navigate(view) {
  state.view = view;
  for (const page of document.querySelectorAll("[data-page]")) page.hidden = page.dataset.page !== view;
  for (const item of document.querySelectorAll("nav [data-view]")) {
    if (item.dataset.view === view) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  }
  if (view === "itinerary") renderItinerary();
  if (view === "trips") renderTrips();
  if (view === "settings") renderFavorites();
  if (view === "dashboard") renderSummary($("#overview-budget"), activeTrip());
  window.scrollTo(0, 0);
}

function setTheme(theme) {
  state.theme = theme;
  document.documentElement.dataset.theme = theme;
  $("#theme-select").value = theme;
  $("#theme").textContent = theme === "dark" ? "Light mode" : "Dark mode";
}

// The same lookup works for the global search and each comparison column.
function setupLookup(form, input, results, selectCity, dismissOnOutside = false) {
  let timer;
  let controller;
  let cities = [];
  function clear() {
    clearTimeout(timer);
    controller?.abort();
    results.hidden = true;
    results.replaceChildren();
    cities = [];
  }
  async function search() {
    clear();
    results.hidden = false;
    const query = input.value.trim();
    if (query.length < 2) {
      status(results, "Enter at least two characters to search.");
      return;
    }
    const request = new AbortController();
    controller = request;
    status(results, "Searching destinations…", { loading: true });
    try {
      const matches = await findCities(query, request.signal);
      if (request.signal.aborted) return;
      cities = matches;
      if (!cities.length) {
        status(results, "No matching destinations. Try a different spelling.");
        return;
      }
      results.setAttribute("aria-busy", "false");
      const choices = cities.map(city => {
        const choice = button([city.name, cityLocation(city)].filter(Boolean).join(" · "), "choose-city", city.id);
        return choice;
      });
      results.replaceChildren(...choices);
    } catch {
      if (request.signal.aborted) return;
      status(results, "City search is unavailable. Please try again.", { error: true, retry: "retry-search" });
    }
  }
  input.addEventListener("input", () => {
    clear();
    if (input.value.trim().length >= 2) timer = setTimeout(search, 350);
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    search();
  });
  form.addEventListener("keydown", event => {
    if (event.key === "Escape" && !results.hidden) {
      clear();
      input.focus();
    }
  });
  results.addEventListener("click", event => {
    const target = event.target.closest("button[data-action]");
    if (!target) return;
    if (target.dataset.action === "retry-search") {
      search();
      return;
    }
    const city = cities.find(item => String(item.id) === target.dataset.id);
    if (city) {
      input.value = city.name;
      clear();
      selectCity(city);
      if (dismissOnOutside) $("#city").focus({ preventScroll: true });
      else input.focus({ preventScroll: true });
    }
  });
  if (dismissOnOutside) {
    document.addEventListener("click", event => {
      if (!event.composedPath().includes(form)) clear();
    });
  }
}

function condition(code) {
  if (code === 0) return ["Clear", "☀", "clear"];
  if (code === 1) return ["Mostly clear", "🌤", "clear"];
  if (code === 2) return ["Partly cloudy", "⛅", "cloud"];
  if (code === 3) return ["Overcast", "☁", "cloud"];
  if ([45, 48].includes(code)) return ["Fog", "≋", "cloud"];
  if ([51, 53, 55, 56, 57].includes(code)) return ["Drizzle", "☂", "wet"];
  if ([61, 63, 65, 66, 67].includes(code)) return ["Rain", "☂", "wet"];
  if ([71, 73, 75, 77, 85, 86].includes(code)) return ["Snow", "❄", "wet"];
  if ([80, 81, 82].includes(code)) return ["Showers", "☂", "wet"];
  if ([95, 96, 99].includes(code)) return ["Thunderstorms", "ϟ", "wet"];
  return ["Unavailable", "–", "cloud"];
}

function weatherIcon(code) {
  const [, icon, type] = condition(code);
  const node = element("span", icon, `weather-icon ${type}`);
  node.setAttribute("aria-hidden", "true");
  return node;
}

function renderCity() {
  const city = state.city;
  $("#city-actions").hidden = !city;
  $("#city").textContent = city?.name ?? "Plan your next trip.";
  if (!city) {
    $("#city-info").textContent = "Search for a city to see its forecast and local time.";
    status($("#weather"), "Select a city to see current conditions.");
    status($("#forecast"), "Select a city to see its seven-day forecast.");
    return;
  }
  const timezone = city.timezone || state.weather?.timezone;
  const location = cityLocation(city);
  const details = [location, `${city.latitude.toFixed(2)}°, ${city.longitude.toFixed(2)}°`];
  if (timezone) details.push(timezone, `${localTime(timezone)} local`);
  if (Number.isFinite(city.population)) details.push(`Population ${city.population.toLocaleString("en")}`);
  $("#city-info").textContent = details.filter(Boolean).join(" · ");
  const favorite = state.favorites.some(item => item.id === city.id);
  $("#favorite").textContent = favorite ? "Remove favorite" : "Save favorite";
  $("#favorite").setAttribute("aria-pressed", String(favorite));
  const trip = activeTrip();
  $("#add-destination").hidden = !trip || trip.destinations.some(item => item.id === city.id);
}

function renderWeather(data) {
  const current = data.current;
  const daily = data.daily;
  const [label] = condition(current.weather_code);
  const main = element("div", "", "weather-main");
  main.append(weatherIcon(current.weather_code), element("strong", temp(current.temperature_2m) + (current.temperature_2m == null ? "" : "C"), "temp"), element("span", label));
  const clock = datetime => datetime?.split("T")[1] || "—";
  $("#weather").replaceChildren(main, metrics([
    ["Humidity", withUnit(current.relative_humidity_2m, "%")],
    ["Wind", withUnit(current.wind_speed_10m, " km/h")],
    ["Rain chance today", withUnit(daily.precipitation_probability_max[0], "%")],
    ["Sunrise", clock(daily.sunrise[0])], ["Sunset", clock(daily.sunset[0])]
  ]));
  const cards = daily.time.map((date, index) => {
    const code = daily.weather_code[index];
    const card = element("article", "", "forecast-day");
    card.append(
      element("h3", index === 0 ? "Today" : dayLabel(date, { weekday: "short", day: "numeric" })),
      weatherIcon(code), element("p", condition(code)[0]),
      element("strong", `${temp(daily.temperature_2m_max[index])} / ${temp(daily.temperature_2m_min[index])}`),
      element("p", `Rain ${withUnit(daily.precipitation_probability_max[index], "%")}`, "muted")
    );
    return card;
  });
  $("#forecast").replaceChildren(...cards);
}

async function loadWeather() {
  if (!state.city) return;
  state.weatherRequest?.abort();
  const request = new AbortController();
  state.weatherRequest = request;
  state.weather = null;
  status($("#weather"), "Loading current weather…", { loading: true });
  status($("#forecast"), "Loading forecast…", { loading: true });
  try {
    const data = await readWeather(state.city, request.signal);
    if (request.signal.aborted) return;
    state.weather = data;
    renderWeather(data);
    renderCity();
  } catch {
    if (request.signal.aborted) return;
    status($("#weather"), "Weather could not be loaded.", { error: true, retry: "retry-weather" });
    status($("#forecast"), "Forecast could not be loaded.", { error: true, retry: "retry-weather" });
  } finally {
    if (state.weatherRequest === request) {
      $("#weather").setAttribute("aria-busy", "false");
      $("#forecast").setAttribute("aria-busy", "false");
    }
  }
}

function selectDestination(city) {
  state.city = city;
  state.weather = null;
  $("#query").value = city.name;
  renderCity();
  navigate("dashboard");
  const form = $("#conversion");
  const localCurrency = currencyByCountry[city.code];
  if (localCurrency) {
    form.elements.to.value = localCurrency;
    if (form.elements.from.value === localCurrency) form.elements.from.value = localCurrency === "INR" ? "USD" : "INR";
  }
  loadWeather();
  convert();
}

function cancelRate() {
  state.rateRequest?.abort();
  state.rateRequest = null;
  state.currency = null;
  $("#conversion button").disabled = false;
}
async function convert() {
  cancelRate();
  const form = $("#conversion");
  const { amount, from, to } = Object.fromEntries(new FormData(form));
  const value = Number(amount);
  const output = $("#conversion-result");
  if (!amount || !Number.isFinite(value) || value <= 0 || value > 1e12) {
    status(output, "Enter an amount greater than zero and at most one trillion.", { error: true });
    return;
  }
  if (!currencies.includes(from) || !currencies.includes(to) || from === to) {
    status(output, "Choose two different currencies.", { error: true });
    return;
  }
  const request = new AbortController();
  state.rateRequest = request;
  $("#conversion button").disabled = true;
  status(output, "Loading exchange rate…", { loading: true });
  try {
    const data = await readRate(from, to, request.signal);
    if (request.signal.aborted) return;
    state.currency = { ...data, amount: value };
    output.replaceChildren(
      element("strong", money(value * data.rate, to), "result-value"),
      element("p", `1 ${from} = ${data.rate} ${to} · Rate dated ${data.date}`, "muted")
    );
  } catch {
    if (request.signal.aborted) return;
    status(output, "The exchange rate could not be loaded.", { error: true, retry: "retry-rate" });
  } finally {
    if (state.rateRequest === request) {
      $("#conversion button").disabled = false;
      output.setAttribute("aria-busy", "false");
    }
  }
}

const totalCost = items => items.reduce((cents, item) => cents + Math.round(item.cost * 100), 0) / 100;

function renderSummary(container, trip) {
  if (!trip) {
    status(container, "Create a trip to track your itinerary and budget.");
    return;
  }
  container.setAttribute("aria-busy", "false");
  const spent = totalCost(trip.activities);
  const remaining = (Math.round(trip.budget * 100) - Math.round(spent * 100)) / 100;
  const days = (Date.parse(trip.end) - Date.parse(trip.start)) / 86400000 + 1;
  const percent = spent / trip.budget * 100;
  const progress = element("progress");
  progress.max = 100;
  progress.value = Math.min(percent, 100);
  progress.setAttribute("aria-label", "Percentage of trip budget used");
  const values = metrics([
    ["Total budget", money(trip.budget, trip.currency)], ["Planned spending", money(spent, trip.currency)],
    [remaining < 0 ? "Over budget" : "Remaining", money(Math.abs(remaining), trip.currency)],
    ["Daily average", money(spent / days, trip.currency)]
  ]);
  container.replaceChildren(values, progress, element("p", `${new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(percent)}% of budget used`, "muted"));
  const byCategory = categories.filter(category => trip.activities.some(activity => activity.category === category))
    .map(category => [category, money(totalCost(trip.activities.filter(activity => activity.category === category)), trip.currency)]);
  if (byCategory.length && container.id === "budget") container.append(metrics(byCategory));
}

function renderItinerary() {
  const trip = activeTrip();
  $("#trip-title").textContent = trip?.name ?? "Itinerary";
  $("#trip-details").textContent = trip
    ? [`${trip.start} to ${trip.end}`, trip.destinations.map(cityName).join(" / "), trip.notes].filter(Boolean).join(" · ")
    : "Set up a trip to start planning your days.";
  $("#edit-trip").textContent = trip ? "Edit trip details" : "Create trip";
  $("#date-filter").value = state.filters.date;
  $("#category-filter").value = state.filters.category;
  renderSummary($("#budget"), trip);
  const activities = $("#activities");
  activities.replaceChildren();
  $("#activity-count").textContent = trip ? `${trip.activities.length} activities` : "";
  if (!trip) {
    status(activities, "Activities will appear here after you create a trip.");
    return;
  }
  const matches = trip.activities.filter(item => (
    (!state.filters.date || item.date === state.filters.date) &&
    (!state.filters.category || item.category === state.filters.category)
  )).sort((a, b) => `${a.date}T${a.start}`.localeCompare(`${b.date}T${b.start}`));
  if (!matches.length) {
    status(activities, trip.activities.length ? "No activities match these filters." : "No activities yet. Add your first one.");
    return;
  }
  for (const date of new Set(matches.map(item => item.date))) {
    const day = element("section", "", "day");
    const visible = matches.filter(item => item.date === date);
    const total = totalCost(trip.activities.filter(item => item.date === date));
    day.append(element("h3", dayLabel(date, { weekday: "long", month: "short", day: "numeric" })),
      element("p", `Day total ${money(total, trip.currency)}`, "muted"));
    for (const item of visible) {
      const row = element("article", "", "activity");
      const copy = element("div");
      copy.append(element("h3", item.title), element("p", `${item.start}–${item.end} · ${item.location} · ${item.category} · ${money(item.cost, trip.currency)}`, "muted"));
      if (item.notes) {
        const notes = element("details");
        notes.append(element("summary", "Notes"), element("p", item.notes));
        copy.append(notes);
      }
      const actions = element("div", "", "actions");
      actions.append(button("Edit", "edit-activity", item.id), button("Delete", "delete-activity", item.id));
      row.append(copy, actions);
      day.append(row);
    }
    activities.append(day);
  }
}

function renderTrips() {
  const container = $("#trips");
  container.replaceChildren();
  if (!state.trips.length) {
    status(container, "No saved trips yet. Create your first trip.");
    return;
  }
  for (const trip of state.trips) {
    const card = element("article", "", "trip-card");
    card.append(element("h2", trip.name), element("p", `${trip.start} to ${trip.end}`, "muted"),
      element("p", trip.destinations.map(cityName).join(" / ") || "No destination linked", "muted"),
      element("p", `${trip.activities.length} activities · ${money(trip.budget, trip.currency)} budget`, "muted"));
    const actions = element("div", "", "actions");
    const open = button("Open trip", "open-trip", trip.id);
    open.classList.add("primary");
    actions.append(open, button("Edit", "edit-saved", trip.id), button("Duplicate", "duplicate-trip", trip.id),
      button("Delete", "delete-trip", trip.id));
    card.append(actions);
    container.append(card);
  }
}

function renderFavorites() {
  const list = $("#favorites");
  list.replaceChildren();
  if (!state.favorites.length) {
    status(list, "Favorite a city from its overview to find it here.");
    return;
  }
  for (const city of state.favorites) {
    const row = element("div", "", "activity");
    row.append(element("h3", cityName(city)), button("View", "open-favorite", city.id), button("Remove", "remove-favorite", city.id));
    list.append(row);
  }
}

function toggleFavorite(city) {
  const existing = state.favorites.some(item => item.id === city.id);
  state.favorites = existing ? state.favorites.filter(item => item.id !== city.id) : [...state.favorites, city];
  persist(existing ? "Favorite removed." : "Destination favorited.");
  renderCity();
  renderFavorites();
}

function openTrip(trip, message) {
  state.activeId = trip.id;
  state.filters = { date: "", category: "" };
  if (trip.destinations.length && !trip.destinations.some(city => city.id === state.city?.id)) {
    selectDestination(trip.destinations[0]);
  } else {
    renderCity();
  }
  persist(message);
  navigate("itinerary");
}

const dialog = $("#editor");

function field(label, name, type, value, options = {}) {
  const wrapper = element("label", label, options.wide ? "wide" : "");
  const control = element(type === "select" || type === "textarea" ? type : "input");
  if (control.tagName === "INPUT") control.type = type;
  control.name = name;
  control.setAttribute("aria-label", label);
  control.required = options.required ?? false;
  if (type === "select") setOptions(control, options.values, options.placeholder);
  if (type === "number") {
    control.min = options.min ?? 0;
    control.max = "1000000000000";
    control.step = "0.01";
  }
  if (options.maxLength) control.maxLength = options.maxLength;
  control.value = value ?? "";
  wrapper.append(control);
  return wrapper;
}

function openEditor(mode, item, followActivity = false) {
  state.editor = { mode, item, followActivity };
  const trip = activeTrip();
  const now = new Date();
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const tripEditor = mode === "trip";
  $("#editor-title").textContent = tripEditor ? (item ? "Edit trip" : "Create trip") : (item ? "Edit activity" : "Add activity");
  $("#editor-submit").textContent = tripEditor ? "Save trip" : "Save activity";
  $("#editor-error").textContent = "";
  const fields = tripEditor ? [
    field("Trip name", "name", "text", item?.name, { wide: true, required: true, maxLength: 100 }),
    field("Start date", "start", "date", item?.start ?? today, { required: true }),
    field("End date", "end", "date", item?.end ?? today, { required: true }),
    field("Total budget", "budget", "number", item?.budget, { required: true, min: 0.01 }),
    field("Budget currency", "currency", "select", item?.currency ?? "INR", { values: currencies, required: true }),
    field("Notes", "notes", "textarea", item?.notes, { wide: true, maxLength: 600 })
  ] : [
    field("Activity title", "title", "text", item?.title, { wide: true, required: true, maxLength: 100 }),
    field("Date", "date", "date", item?.date ?? (state.filters.date || trip.start), { required: true }),
    field("Category", "category", "select", item?.category ?? categories[0], { values: categories, required: true }),
    field("Start time", "start", "time", item?.start, { required: true }),
    field("End time", "end", "time", item?.end, { required: true }),
    field("Location", "location", "text", item?.location, { required: true, maxLength: 100 }),
    field(`Estimated cost (${trip.currency})`, "cost", "number", item?.cost ?? 0, { required: true }),
    field("Notes", "notes", "textarea", item?.notes, { wide: true, maxLength: 600 })
  ];
  $("#editor-fields").replaceChildren(...fields);
  dialog.showModal();
  $("#editor-fields input").focus();
}

const validCost = (value, minimum) => value !== "" && Number.isFinite(Number(value)) &&
  Number(value) >= minimum && Number(value) <= 1e12 && /^\d+(\.\d{1,2})?$|^\.\d{1,2}$/.test(value);

function saveTrip(values, existing) {
  if (!values.name) return "Enter a trip name.";
  if (!isDate(values.start) || !isDate(values.end) || values.end < values.start) return "Choose valid dates. The end date must be on or after the start.";
  if (!validCost(values.budget, 0.01) || !currencies.includes(values.currency)) return "Enter a positive budget with up to two decimal places and choose a currency.";
  if (existing?.activities.some(item => item.date < values.start || item.date > values.end)) return "Keep all existing activities within the trip dates.";
  if (existing?.activities.some(item => item.cost > 0) && existing.currency !== values.currency) return "Remove or zero existing activity costs before changing the trip currency.";
  const trip = existing ?? {
    id: crypto.randomUUID(), created: new Date().toISOString(), activities: [], destinations: state.city ? [state.city] : []
  };
  Object.assign(trip, values, { budget: Number(values.budget) });
  if (!existing) state.trips.push(trip);
  openTrip(trip, existing ? "Trip updated." : "Trip saved.");
  return "";
}

function saveActivity(values, existing) {
  const trip = activeTrip();
  if (!values.title || !values.location) return "Enter an activity title and location.";
  if (!isDate(values.date) || values.date < trip.start || values.date > trip.end) return "Choose a date within your trip.";
  if (!isTime(values.start) || !isTime(values.end) || values.end <= values.start) return "Enter start and end times, with the end after the start.";
  if (!categories.includes(values.category) || !validCost(values.cost, 0)) return "Choose a category and enter a nonnegative cost with up to two decimal places.";
  const conflict = trip.activities.find(item => item.id !== existing?.id && item.date === values.date &&
    values.start < item.end && values.end > item.start);
  if (conflict) return `This time overlaps with “${conflict.title}” (${conflict.start}–${conflict.end}).`;
  const item = existing ?? { id: crypto.randomUUID() };
  Object.assign(item, values, { cost: Number(values.cost) });
  if (!existing) trip.activities.push(item);
  state.filters = { date: "", category: "" };
  persist(existing ? "Activity updated." : "Activity added.");
  renderItinerary();
  return "";
}

function setupComparison(index, container) {
  const form = element("form", "", "lookup");
  const label = field(index === 0 ? "Search first city" : "Search second city", "city", "search", "");
  const input = label.querySelector("input");
  input.placeholder = "Enter a city";
  input.autocomplete = "off";
  input.maxLength = 100;
  form.append(label, element("button", "Search"));
  const results = element("div", "", "lookup-results");
  results.hidden = true;
  results.setAttribute("aria-live", "polite");
  const weather = element("div");
  const currency = element("div");
  weather.setAttribute("aria-live", "polite");
  currency.setAttribute("aria-live", "polite");
  container.append(form, results, weather, currency);
  const panel = { city: null, weather, currency, request: null };
  state.comparison[index] = panel;
  status(weather, "Select a destination to compare.");
  setupLookup(form, input, results, city => {
    panel.city = city;
    loadComparison();
  });
}

function comparisonWeather(panel, data) {
  const current = data.current;
  const daily = data.daily;
  const city = panel.city;
  const min = daily.temperature_2m_min.filter(Number.isFinite);
  const max = daily.temperature_2m_max.filter(Number.isFinite);
  panel.weather.replaceChildren(element("h3", cityName(city)), metrics([
    ["Current temperature", Number.isFinite(current.temperature_2m) ? `${temp(current.temperature_2m)}C` : "Unavailable"], ["Condition", condition(current.weather_code)[0]],
    ["Rain chance today", withUnit(daily.precipitation_probability_max[0], "%")],
    ["Timezone", data.timezone], ["Local time", localTime(data.timezone)],
    ["Coordinates", `${city.latitude.toFixed(2)}°, ${city.longitude.toFixed(2)}°`],
    ["Seven-day range", min.length && max.length ? `${temp(Math.min(...min))} to ${temp(Math.max(...max))}C` : "Unavailable"]
  ]));
}

async function loadComparison() {
  await Promise.allSettled(state.comparison.filter(panel => panel.city).map(async panel => {
    panel.request?.abort();
    const request = new AbortController();
    panel.request = request;
    status(panel.weather, `Loading weather for ${panel.city.name}…`, { loading: true });
    const quote = currencyByCountry[panel.city.code];
    const weatherTask = readWeather(panel.city, request.signal).then(data => {
      if (!request.signal.aborted) comparisonWeather(panel, data);
    }).catch(() => {
      if (!request.signal.aborted) status(panel.weather, `Weather unavailable for ${panel.city.name}.`, { error: true, retry: "retry-comparison" });
    }).finally(() => {
      if (!request.signal.aborted) panel.weather.setAttribute("aria-busy", "false");
    });
    let currencyTask;
    if (!quote || quote === "INR") {
      status(panel.currency, quote ? "Local currency INR · 1 INR = 1 INR" : "No supported local currency mapping for this city.");
    } else {
      status(panel.currency, "Loading exchange rate…", { loading: true });
      currencyTask = readRate("INR", quote, request.signal).then(data => {
        if (!request.signal.aborted) status(panel.currency, `1 INR = ${data.rate} ${quote} · ${data.date}`);
      }).catch(() => {
        if (!request.signal.aborted) status(panel.currency, "Comparison rate unavailable.", { error: true, retry: "retry-comparison" });
      });
    }
    await Promise.allSettled([weatherTask, currencyTask]);
  }));
}

document.addEventListener("click", event => {
  const view = event.target.closest("[data-view]");
  if (view) {
    event.preventDefault();
    navigate(view.dataset.view);
    return;
  }
  const control = event.target.closest("[data-action]");
  if (!control) return;
  const { action, id } = control.dataset;
  const trip = activeTrip();
  const saved = state.trips.find(item => item.id === id);
  const activity = trip?.activities.find(item => item.id === id);
  switch (action) {
    case "theme":
      setTheme(state.theme === "dark" ? "light" : "dark");
      persist();
      break;
    case "refresh": loadWeather(); convert(); break;
    case "retry-weather": loadWeather(); break;
    case "retry-rate": convert(); break;
    case "retry-comparison": loadComparison(); break;
    case "favorite": toggleFavorite(state.city); break;
    case "open-favorite": selectDestination(state.favorites.find(city => String(city.id) === id)); break;
    case "remove-favorite": toggleFavorite(state.favorites.find(city => String(city.id) === id)); break;
    case "open-trip": openTrip(saved); break;
    case "new-trip": openEditor("trip"); break;
    case "edit-trip": openEditor("trip", trip); break;
    case "edit-saved": openEditor("trip", saved); break;
    case "add-destination":
      if (trip && !trip.destinations.some(city => city.id === state.city.id)) {
        trip.destinations.push(state.city);
        persist("Destination added to trip.");
        renderCity();
      }
      break;
    case "duplicate-trip": {
      const copy = structuredClone(saved);
      copy.id = crypto.randomUUID();
      copy.name = `${copy.name.slice(0, 93)} (copy)`;
      copy.created = new Date().toISOString();
      state.trips.push(copy);
      persist("Trip duplicated.");
      renderTrips();
      break;
    }
    case "delete-trip":
      if (confirm(`Delete “${saved.name}” and its activities?`)) {
        state.trips = state.trips.filter(item => item.id !== id);
        if (state.activeId === id) state.activeId = null;
        persist("Trip deleted.");
        renderCity();
        renderTrips();
      }
      break;
    case "add-activity":
      if (trip) openEditor("activity");
      else openEditor("trip", null, true);
      break;
    case "edit-activity": openEditor("activity", activity); break;
    case "delete-activity":
      if (confirm(`Delete “${activity.title}”?`)) {
        trip.activities = trip.activities.filter(item => item.id !== id);
        persist("Activity deleted.");
        renderItinerary();
      }
      break;
    case "clear-filters":
      state.filters = { date: "", category: "" };
      renderItinerary();
      break;
    case "close-editor": dialog.close(); break;
  }
});

$("#editor-form").addEventListener("submit", event => {
  event.preventDefault();
  const values = Object.fromEntries([...new FormData(event.currentTarget)].map(([key, value]) => [key, value.trim()]));
  const { mode, item, followActivity } = state.editor;
  const error = mode === "trip" ? saveTrip(values, item) : saveActivity(values, item);
  if (error) {
    $("#editor-error").textContent = error;
    return;
  }
  dialog.close();
  if (followActivity) openEditor("activity");
});
dialog.addEventListener("close", () => {
  if (!dialog.open) state.editor = null;
});
$("#theme-select").addEventListener("change", event => { setTheme(event.target.value); persist(); });
$("#date-filter").addEventListener("change", event => { state.filters.date = event.target.value; renderItinerary(); });
$("#category-filter").addEventListener("change", event => { state.filters.category = event.target.value; renderItinerary(); });
$("#conversion").addEventListener("submit", event => { event.preventDefault(); convert(); });
$("#conversion").addEventListener("input", () => {
  cancelRate();
  status($("#conversion-result"), "Select Convert to get the latest rate.");
});

restore();
setTheme(state.theme);
setOptions($("#category-filter"), categories, "All categories");
setOptions($("#conversion").elements.from, currencies);
setOptions($("#conversion").elements.to, currencies);
$("#conversion").elements.from.value = "INR";
$("#conversion").elements.to.value = "EUR";
status($("#conversion-result"), "Convert an amount using the latest available reference rate.");
$("#city").tabIndex = -1;
setupLookup($("#search-form"), $("#query"), $("#results"), selectDestination, true);
setupComparison(0, $("#compare-a"));
setupComparison(1, $("#compare-b"));
const restoredCity = activeTrip()?.destinations[0];
if (restoredCity) selectDestination(restoredCity);
else {
  renderCity();
  navigate("dashboard");
}
