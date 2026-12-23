// API addresses are kept in one place
var API = {
  geocoding: "https://geocoding-api.open-meteo.com/v1/search?count=1&name=",
  forecast: "https://api.open-meteo.com/v1/forecast"
};
var STORAGE_KEY = "lastCity";

// Open-Meteo (WMO) weather codes -> [label, icon type]
var WEATHER = {
  0:["Clear","sun"], 1:["Mainly clear","sun"], 2:["Partly cloudy","partly"], 3:["Cloudy","cloud"],
  45:["Fog","fog"], 48:["Freezing fog","fog"],
  51:["Light drizzle","rain"], 53:["Drizzle","rain"], 55:["Heavy drizzle","rain"],
  56:["Freezing drizzle","rain"], 57:["Freezing drizzle","rain"],
  61:["Light rain","rain"], 63:["Rain","rain"], 65:["Heavy rain","rain"],
  66:["Freezing rain","rain"], 67:["Freezing rain","rain"],
  71:["Light snow","snow"], 73:["Snow","snow"], 75:["Heavy snow","snow"], 77:["Snow grains","snow"],
  80:["Light showers","rain"], 81:["Showers","rain"], 82:["Heavy showers","rain"],
  85:["Snow showers","snow"], 86:["Heavy snow showers","snow"],
  95:["Thunderstorm","storm"], 96:["Thunderstorm with hail","storm"], 99:["Thunderstorm with hail","storm"]
};

var CLOUD = "M18 44h28a10 10 0 0 0 1-20 15 15 0 0 0-29-1 11 11 0 0 0 0 21z";
var ICONS = {
  sun: "M32 20a12 12 0 1 0 .1 0M32 6v7M32 51v7M6 32h7M51 32h7M14 14l5 5M45 45l5 5M14 50l5-5M45 19l5-5",
  partly: "M20 10v4M7 23h4M11 13l3 3M29 13l-3 3M14 28a8 8 0 0 1 13-9 " + CLOUD,
  cloud: CLOUD,
  fog: "M10 22h44M16 32h40M8 42h40M18 52h34",
  rain: CLOUD + "M22 50l-3 8M33 50l-3 8M44 50l-3 8",
  snow: CLOUD + "M21 52v.1M32 57v.1M43 52v.1",
  storm: CLOUD + "M34 44l-7 10h8l-5 9"
};

var form = document.getElementById("form");
var input = document.getElementById("city");
var button = document.getElementById("button");
var statusBox = document.getElementById("status");
var currentBox = document.getElementById("current");
var forecastBox = document.getElementById("forecast");

/* ---------- Data layer ---------- */
async function getJSON(url, failMessage) {
  var res;
  try {
    res = await fetch(url);
  } catch (e) {
    throw new Error("Network problem. Check your internet connection and try again.");
  }
  if (!res.ok) throw new Error(failMessage);
  return res.json();
}

async function findCity(name) {
  var data = await getJSON(API.geocoding + encodeURIComponent(name),
    "The search service is not responding. Try again shortly.");
  if (!data.results || !data.results.length) {
    throw new Error("City not found. Check the spelling and try again.");
  }
  var c = data.results[0];
  return { name: c.name, country: c.country, lat: c.latitude, lon: c.longitude };
}

async function getWeather(lat, lon) {
  var params = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    current: "temperature_2m,weather_code",
    daily: "weather_code,temperature_2m_max,temperature_2m_min",
    forecast_days: 5,
    timezone: "auto"
  });
  return getJSON(API.forecast + "?" + params, "Could not load the forecast. Try again shortly.");
}

/* ---------- Rendering ---------- */
function element(tag, text, className) {
  var el = document.createElement(tag);
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function describe(code) {
  return WEATHER[code] || ["Unknown", "cloud"];
}

function icon(code) {
  var ns = "http://www.w3.org/2000/svg";
  var info = describe(code);
  var svg = document.createElementNS(ns, "svg");
  var attrs = { viewBox: "0 0 64 64", fill: "none", stroke: "currentColor", "stroke-width": "3.5",
    "stroke-linecap": "round", "stroke-linejoin": "round", role: "img", "aria-label": info[0] };
  for (var key in attrs) svg.setAttribute(key, attrs[key]);
  var path = document.createElementNS(ns, "path");
  path.setAttribute("d", ICONS[info[1]]);
  svg.appendChild(path);
  return svg;
}

function formatDate(isoDate) {
  // Adding a time stops the date shifting by a day in some time zones
  return new Date(isoDate + "T00:00:00").toLocaleDateString("en-IN",
    { weekday: "short", day: "numeric", month: "short" });
}

function renderCurrent(city, current) {
  var info = element("div");
  var place = city.country ? city.name + ", " + city.country : city.name;
  info.append(
    element("h2", place),
    element("p", Math.round(current.temperature_2m) + "°C", "temp"),
    element("p", describe(current.weather_code)[0])
  );
  currentBox.replaceChildren(info, icon(current.weather_code));
  currentBox.hidden = false;
}

function renderForecast(daily) {
  var cards = daily.time.map(function (date, i) {
    var card = element("article", "", "day");
    card.append(
      element("p", formatDate(date)),
      icon(daily.weather_code[i]),
      element("p", "High " + Math.round(daily.temperature_2m_max[i]) + "°"),
      element("p", "Low " + Math.round(daily.temperature_2m_min[i]) + "°")
    );
    return card;
  });
  forecastBox.replaceChildren(...cards);
  forecastBox.hidden = false;
}

/* ---------- States and validation ---------- */
function setStatus(message, isError) {
  statusBox.textContent = message;
  statusBox.className = isError ? "error" : "";
}

function validate(name) {
  if (!name) return "Type a city name.";
  if (name.length < 2) return "Enter at least 2 characters.";
  if (!/^[\p{L}\p{M} .,'’()-]+$/u.test(name)) return "Use letters only, without numbers or symbols.";
  return "";
}

function debounce(fn, delay) {
  var timer;
  function debounced() {
    clearTimeout(timer);
    timer = setTimeout(fn, delay);
  }
  debounced.cancel = function () { clearTimeout(timer); };
  return debounced;
}

// Checks the input after typing pauses. It never calls the API.
var checkTyping = debounce(function () {
  var name = input.value.trim();
  var problem = name ? validate(name) : "";
  input.classList.toggle("invalid", !!problem);
  setStatus(problem, !!problem);
}, 400);

async function search(name) {
  checkTyping.cancel();
  var problem = validate(name);
  input.classList.toggle("invalid", !!problem);
  if (problem) { setStatus(problem, true); return; }

  button.disabled = true;
  currentBox.hidden = true;
  forecastBox.hidden = true;
  setStatus("Loading...");

  try {
    var city = await findCity(name);
    var weather = await getWeather(city.lat, city.lon);
    renderCurrent(city, weather.current);
    renderForecast(weather.daily);
    setStatus("Showing weather for " + city.name + ".");
    try { localStorage.setItem(STORAGE_KEY, name); } catch (e) { /* storage blocked */ }
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    button.disabled = false;
  }
}

form.addEventListener("submit", function (e) {
  e.preventDefault();
  if (!button.disabled) search(input.value.trim());
});
input.addEventListener("input", checkTyping);

// Load the last searched city
var saved = null;
try { saved = localStorage.getItem(STORAGE_KEY); } catch (e) { /* storage blocked */ }
if (saved) { input.value = saved; search(saved); }
