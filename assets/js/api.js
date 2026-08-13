/* ============================================================
   Estação — consulta a API Open-Meteo (geocodificação + previsão)
   ============================================================ */

const GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

// Tabela de códigos meteorológicos WMO usados pela Open-Meteo.
// Cada entrada define o texto exibido e a categoria usada para
// colorir/animar a faixa de céu (.sky-strip).
const WEATHER_CODES = {
  0: { text: "Céu limpo", category: "clear" },
  1: { text: "Predominantemente limpo", category: "clear" },
  2: { text: "Parcialmente nublado", category: "cloud" },
  3: { text: "Nublado", category: "cloud" },
  45: { text: "Névoa", category: "cloud" },
  48: { text: "Névoa com geada", category: "cloud" },
  51: { text: "Garoa fraca", category: "rain" },
  53: { text: "Garoa moderada", category: "rain" },
  55: { text: "Garoa forte", category: "rain" },
  56: { text: "Garoa congelante fraca", category: "rain" },
  57: { text: "Garoa congelante forte", category: "rain" },
  61: { text: "Chuva fraca", category: "rain" },
  63: { text: "Chuva moderada", category: "rain" },
  65: { text: "Chuva forte", category: "rain" },
  66: { text: "Chuva congelante fraca", category: "rain" },
  67: { text: "Chuva congelante forte", category: "rain" },
  71: { text: "Neve fraca", category: "snow" },
  73: { text: "Neve moderada", category: "snow" },
  75: { text: "Neve forte", category: "snow" },
  77: { text: "Grãos de neve", category: "snow" },
  80: { text: "Pancadas de chuva fracas", category: "rain" },
  81: { text: "Pancadas de chuva moderadas", category: "rain" },
  82: { text: "Pancadas de chuva fortes", category: "rain" },
  85: { text: "Pancadas de neve fracas", category: "snow" },
  86: { text: "Pancadas de neve fortes", category: "snow" },
  95: { text: "Trovoada", category: "storm" },
  96: { text: "Trovoada com granizo fraco", category: "storm" },
  99: { text: "Trovoada com granizo forte", category: "storm" },
};

const REQUEST_HISTORY = [];
const MAX_REQUESTS_PER_MINUTE = 5;

function validateCityName(city) {
  const trimmed = String(city ?? "").trim();
  if (!trimmed) {
    throw new Error("Informe o nome da cidade.");
  }
  return trimmed;
}

function enforceRequestLimit() {
  const now = Date.now();
  while (REQUEST_HISTORY.length && now - REQUEST_HISTORY[0] > 60000) {
    REQUEST_HISTORY.shift();
  }

  if (REQUEST_HISTORY.length >= MAX_REQUESTS_PER_MINUTE) {
    throw new Error("Limite de requisições excedido. Tente novamente em instantes.");
  }

  REQUEST_HISTORY.push(now);
}

async function fetchJsonWithTimeout(url, timeoutMs = 5000) {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null;

  try {
    const response = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (!response.ok) {
      throw new Error("Falha ao consultar a API.");
    }
    return await response.json();
  } catch (error) {
    if (error && error.name === "AbortError") {
      throw new Error("Tempo limite excedido ao consultar a API.");
    }
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const ICONS = {
  clear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.4M12 19.1v2.4M4.2 4.2l1.7 1.7M18.1 18.1l1.7 1.7M2.5 12h2.4M19.1 12h2.4M4.2 19.8l1.7-1.7M18.1 5.9l1.7-1.7" stroke-linecap="round"/></svg>`,
  cloud: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7.5 18.5h9a4 4 0 0 0 .6-7.95 5.5 5.5 0 0 0-10.6 1.9A3.75 3.75 0 0 0 7.5 18.5Z" stroke-linejoin="round"/></svg>`,
  rain: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7 14.5h8.5a3.75 3.75 0 0 0 .5-7.47 5 5 0 0 0-9.6 1.8A3.5 3.5 0 0 0 7 14.5Z" stroke-linejoin="round"/><path d="M8.5 17.5 7.5 20M12.5 17.5l-1 2.5M16 17.5l-1 2.5" stroke-linecap="round"/></svg>`,
  snow: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7 14.5h8.5a3.75 3.75 0 0 0 .5-7.47 5 5 0 0 0-9.6 1.8A3.5 3.5 0 0 0 7 14.5Z" stroke-linejoin="round"/><path d="M9 18.5v2.2M9 18.5l-1.4 1M9 18.5l1.4 1M15 18.5v2.2M15 18.5l-1.4 1M15 18.5l1.4 1" stroke-linecap="round"/></svg>`,
  storm: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7 12.5h8.5a3.75 3.75 0 0 0 .5-7.47 5 5 0 0 0-9.6 1.8A3.5 3.5 0 0 0 7 12.5Z" stroke-linejoin="round"/><path d="m13 13.5-2.6 4h2.2l-1.6 3.5 3.8-4.7h-2.2l1.4-2.8Z" stroke-linejoin="round" fill="currentColor" stroke="none"/></svg>`,
};

if (typeof document !== "undefined") {
  const form = document.getElementById("lookupForm");
  const cityInput = document.getElementById("cityInput");
  const submitBtn = document.getElementById("lookupSubmit");
  const hint = document.getElementById("lookupHint");
  const statusEl = document.getElementById("status");
  const ticket = document.getElementById("ticket");
  const skyStrip = document.getElementById("skyStrip");
  const skyField = skyStrip ? skyStrip.querySelector(".sky-strip__field") : null;

  if (form && cityInput && submitBtn && hint && statusEl && ticket && skyStrip && skyField) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const city = cityInput.value.trim();
      if (!city) return;

      setLoading(true);
      setStatus("");

      try {
        const place = await geocodeCity(city);
        const weather = await fetchWeather(place.latitude, place.longitude);
        renderResult(place, weather);
      } catch (err) {
        ticket.hidden = true;
        setStatus(err.message || "Não foi possível obter a previsão. Tente novamente.", "error");
        applySkyState("idle");
      } finally {
        setLoading(false);
      }
    });
  }
}

/**
 * Converte um nome de cidade em coordenadas usando a API de
 * geocodificação da Open-Meteo.
 */
async function geocodeCity(city) {
  const normalizedCity = validateCityName(city);
  enforceRequestLimit();

  const url = `${GEOCODE_URL}?name=${encodeURIComponent(normalizedCity)}&count=1&language=pt&format=json`;
  const data = await fetchJsonWithTimeout(url);

  if (!data.results || data.results.length === 0) {
    throw new Error(`Nenhuma cidade encontrada para "${normalizedCity}".`);
  }

  const result = data.results[0];
  return {
    name: result.name,
    admin1: result.admin1,
    country: result.country,
    latitude: result.latitude,
    longitude: result.longitude,
    timezone: result.timezone,
  };
}

/**
 * Consulta as condições atuais na API de previsão da Open-Meteo.
 */
async function fetchWeather(latitude, longitude) {
  enforceRequestLimit();

  const params = new URLSearchParams({
    latitude,
    longitude,
    current: "temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m",
    timezone: "auto",
  });

  const url = `${FORECAST_URL}?${params.toString()}`;
  const data = await fetchJsonWithTimeout(url);

  if (!data || !data.current) {
    throw new Error("A API não retornou dados atuais.");
  }

  return data.current;
}

function getUiElements() {
  if (typeof document === "undefined") {
    return {};
  }

  return {
    ticket: document.getElementById("ticket"),
    hint: document.getElementById("lookupHint"),
    statusEl: document.getElementById("status"),
    skyStrip: document.getElementById("skyStrip"),
    skyField: document.getElementById("skyStrip")?.querySelector(".sky-strip__field"),
    submitBtn: document.getElementById("lookupSubmit"),
  };
}

function renderResult(place, current) {
  const codeInfo = WEATHER_CODES[current.weather_code] || { text: "Condição desconhecida", category: "cloud" };

  document.getElementById("cityName").textContent = place.name;
  document.getElementById("cityMeta").textContent = [place.admin1, place.country].filter(Boolean).join(" · ") || "—";
  document.getElementById("temperature").textContent = Math.round(current.temperature_2m);
  document.getElementById("conditionText").textContent = codeInfo.text;
  document.getElementById("feelsLike").textContent = `${Math.round(current.apparent_temperature)}°C`;
  document.getElementById("humidity").textContent = `${Math.round(current.relative_humidity_2m)}%`;
  document.getElementById("wind").textContent = `${Math.round(current.wind_speed_10m)} km/h`;
  document.getElementById("coords").textContent = `${place.latitude.toFixed(2)}, ${place.longitude.toFixed(2)}`;
  document.getElementById("conditionIcon").innerHTML = ICONS[codeInfo.category] || ICONS.cloud;

  const now = new Date();
  document.getElementById("timestamp").textContent = `atualizado às ${now.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;

  const { ticket, hint } = getUiElements();
  if (ticket) ticket.hidden = false;
  if (hint) hint.textContent = "consulta concluída — busque outra cidade quando quiser";
  applySkyState(codeInfo.category);
}

function applySkyState(category) {
  const { skyStrip, skyField } = getUiElements();
  if (skyStrip) skyStrip.dataset.state = category;
  if (skyField) skyField.innerHTML = "";

  if (category === "rain" && skyField && typeof document !== "undefined") {
    for (let i = 0; i < 26; i++) {
      const drop = document.createElement("span");
      drop.className = "drop";
      drop.style.left = `${Math.random() * 100}%`;
      drop.style.animationDuration = `${0.6 + Math.random() * 0.6}s`;
      drop.style.animationDelay = `${Math.random() * 1.2}s`;
      skyField.appendChild(drop);
    }
  }

  if (category === "snow" && skyField && typeof document !== "undefined") {
    for (let i = 0; i < 22; i++) {
      const flake = document.createElement("span");
      flake.className = "flake";
      flake.style.left = `${Math.random() * 100}%`;
      flake.style.animationDuration = `${4 + Math.random() * 3}s`;
      flake.style.animationDelay = `${Math.random() * 3}s`;
      skyField.appendChild(flake);
    }
  }
}

function setLoading(isLoading) {
  const { submitBtn, hint } = getUiElements();
  if (submitBtn) {
    submitBtn.disabled = isLoading;
    const label = submitBtn.querySelector("span");
    if (label) label.textContent = isLoading ? "consultando…" : "consultar";
  }
  if (hint) {
    hint.textContent = isLoading ? "consultando a estação…" : hint.textContent;
  }
}

function setStatus(message, tone) {
  const { statusEl } = getUiElements();
  if (!statusEl) return;
  statusEl.textContent = message;
  if (tone) {
    statusEl.dataset.tone = tone;
  } else {
    delete statusEl.dataset.tone;
  }
}

module.exports = {
  GEOCODE_URL,
  FORECAST_URL,
  WEATHER_CODES,
  ICONS,
  validateCityName,
  enforceRequestLimit,
  fetchJsonWithTimeout,
  geocodeCity,
  fetchWeather,
  renderResult,
  applySkyState,
  setLoading,
  setStatus,
};