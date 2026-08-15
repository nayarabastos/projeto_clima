/**
 * Módulo responsável por consultar o clima de uma cidade usando a API Open-Meteo.
 *
 * O script realiza:
 * - geocodificação do nome da cidade para latitude/longitude;
 * - consulta de condições climáticas atuais;
 * - renderização dos dados no DOM da página;
 * - controle de erros, timeout e limite de requisições.
 *
 * @module clima
 * @author projeto_clima
 * @see https://open-meteo.com/
 */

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
let lastHintText = "digite o nome de uma cidade e pressione consultar";
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutos
const inMemoryStore = new Map();

const ambientAudioState = {
  enabled: false,
  currentCategory: null,
  context: null,
  masterGain: null,
  nodes: [],
  thunderTimer: null,
};

function getStorage() {
  try {
    if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
  } catch (e) {
    // localStorage não disponível (ambiente de testes)
  }
  return null;
}

function saveCache(key, value) {
  const entry = { ts: Date.now(), value };
  const storage = getStorage();
  try {
    if (storage) {
      storage.setItem(key, JSON.stringify(entry));
    } else {
      inMemoryStore.set(key, JSON.stringify(entry));
    }
  } catch (e) {
    inMemoryStore.set(key, JSON.stringify(entry));
  }
}

function loadCache(key) {
  const storage = getStorage();
  try {
    const raw = storage ? storage.getItem(key) : inMemoryStore.get(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function isFresh(entry, ttl = CACHE_TTL_MS) {
  if (!entry || !entry.ts) return false;
  return Date.now() - entry.ts <= ttl;
}

function safeNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function normalizeCurrentWeather(source) {
  if (!source || typeof source !== 'object') {
    return null;
  }

  const normalized = {
    temperature_2m: safeNumber(source.temperature_2m ?? source.temperature),
    apparent_temperature: safeNumber(source.apparent_temperature),
    relative_humidity_2m: safeNumber(source.relative_humidity_2m),
    precipitation: safeNumber(source.precipitation),
    wind_speed_10m: safeNumber(source.wind_speed_10m ?? source.windspeed),
    weather_code: safeNumber(source.weather_code ?? source.weathercode),
  };

  return normalized;
}

/**
 * Valida e normaliza o nome de uma cidade.
 *
 * @param {string|null|undefined} city Nome da cidade informada pelo usuário.
 * @returns {string} Nome da cidade já limpo e sem espaços extras.
 * @throws {Error} Lança erro quando a entrada está vazia ou nula.
 */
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

/**
 * Executa uma requisição fetch com timeout.
 *
 * @param {string} url URL da API a ser consultada.
 * @param {number} [timeoutMs=5000] Tempo máximo de espera em milissegundos.
 * @returns {Promise<object>} Resposta JSON da API.
 * @throws {Error} Lança erro se a API falhar, responder com status inválido,
 *                 ou exceder o tempo limite de resposta.
 */
async function fetchJsonWithTimeout(url, timeoutMs = 5000) {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const response = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (!response || !response.ok) {
      throw new Error("Falha ao consultar a API.");
    }

    return await response.json().catch(() => {
      throw new Error("Resposta inválida da API.");
    });
  } catch (error) {
    if (error && error.name === "AbortError") {
      throw new Error("Tempo limite excedido ao consultar a API.");
    }
    throw error;
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

function getWeatherInfo(weatherCode) {
  const normalizedCode = Number(weatherCode);
  return WEATHER_CODES[normalizedCode] || { text: "Condição desconhecida", category: "cloud" };
}

function getUiElements() {
  if (typeof document === "undefined") {
    return null;
  }

  const skyStrip = document.getElementById("skyStrip");

  return {
    ticket: document.getElementById("ticket"),
    hint: document.getElementById("lookupHint"),
    statusEl: document.getElementById("status"),
    skyStrip,
    skyField: skyStrip ? skyStrip.querySelector(".sky-strip__field") : null,
    submitBtn: document.getElementById("lookupSubmit"),
  };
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

  // Privacy UI: clear cache and dismiss notice
  const clearCacheBtn = document.getElementById('clearCacheBtn');
  const dismissPrivacy = document.getElementById('dismissPrivacy');
  const privacyNotice = document.getElementById('privacyNotice');

  if (clearCacheBtn) {
    clearCacheBtn.addEventListener('click', () => {
      clearCache();
    });
  }
  if (dismissPrivacy && privacyNotice) {
    dismissPrivacy.addEventListener('click', () => {
      privacyNotice.style.display = 'none';
    });
  }

  if (form && cityInput && submitBtn && hint && statusEl && ticket && skyStrip && skyField) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const city = cityInput.value.trim();

      if (!city) {
        setStatus("Informe o nome da cidade.", "error");
        return;
      }

      setLoading(true);
      setStatus("");

      try {
              const place = await geocodeCity(city);
              const weather = await fetchWeather(place.latitude, place.longitude);
              renderResult(place, weather);
              const forecast = await fetchForecast(place.latitude, place.longitude, 5);
              renderForecast(place, forecast);
      } catch (error) {
        if (typeof document !== "undefined" && document.querySelector) {
          const dashboard = document.querySelector('.dashboard');
          if (dashboard) {
            dashboard.style.display = 'grid';
          }
        }
        ticket.hidden = true;
        setStatus(error.message || "Não foi possível obter a previsão. Tente novamente.", "error");
        applySkyState("idle");
      } finally {
        setLoading(false);
      }
    });
  }

  // comparison UI removed — nothing to wire here
}

/**
 * Converte um nome de cidade em coordenadas usando a API de
 * geocodificação da Open-Meteo.
 */
/**
 * Busca as coordenadas de uma cidade usando a API de geocodificação da Open-Meteo.
 *
 * @param {string} city Nome da cidade a ser consultada.
 * @returns {Promise<Object>} Objeto com nome, estado, país, latitude, longitude e timezone.
 * @throws {Error} Lança erro se a cidade estiver vazia, não for encontrada ou a API falhar.
 *
 * @example
 * const place = await geocodeCity("Fortaleza");
 * // => { name: "Fortaleza", admin1: "Ceará", country: "Brasil", latitude: -3.72, longitude: -38.54, timezone: "America/Fortaleza" }
 */
async function geocodeCity(city) {
  const normalizedCity = validateCityName(city);
  enforceRequestLimit();

  const url = `${GEOCODE_URL}?name=${encodeURIComponent(normalizedCity)}&count=1&language=pt&format=json`;
  const data = await fetchJsonWithTimeout(url);

  if (!data || !Array.isArray(data.results) || data.results.length === 0) {
    throw new Error(`Nenhuma cidade encontrada para "${normalizedCity}".`);
  }

  const result = data.results[0];

  return {
    name: result.name,
    admin1: result.admin1,
    country: result.country,
    latitude: safeNumber(result.latitude),
    longitude: safeNumber(result.longitude),
    timezone: result.timezone,
  };
}

/**
 * Consulta as condições atuais na API de previsão da Open-Meteo.
 */
/**
 * Busca as condições climáticas atuais para a latitude e longitude informadas.
 *
 * @param {number|string} latitude Latitude da localização.
 * @param {number|string} longitude Longitude da localização.
 * @returns {Promise<Object>} Dados meteorológicos atuais retornados pela API.
 * @throws {Error} Lança erro se os dados não forem retornados ou a API falhar.
 *
 * @example
 * const weather = await fetchWeather(-3.72, -38.54);
 * // => { temperature_2m: 31, relative_humidity_2m: 52, weather_code: 2, wind_speed_10m: 17 }
 */
async function fetchWeather(latitude, longitude) {
  enforceRequestLimit();

  const lat = Number(latitude);
  const lon = Number(longitude);
  const key = `weather:${lat.toFixed(4)}:${lon.toFixed(4)}`;
  const cached = loadCache(key);
  if (isFresh(cached) && cached.value && typeof cached.value === 'object') {
    const hasRequiredFields = ['temperature_2m', 'apparent_temperature', 'relative_humidity_2m', 'precipitation', 'wind_speed_10m', 'weather_code']
      .every((field) => Object.prototype.hasOwnProperty.call(cached.value, field));

    if (hasRequiredFields) {
      return cached.value;
    }
  }

  const params = new URLSearchParams({
    latitude: safeNumber(latitude),
    longitude: safeNumber(longitude),
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m",
    timezone: "auto",
  });

  const url = `${FORECAST_URL}?${params.toString()}`;
  const data = await fetchJsonWithTimeout(url);

  if (!data || (!data.current_weather && !data.current)) {
    throw new Error("A API não retornou dados atuais.");
  }

  const source = data.current || data.current_weather;
  const current = normalizeCurrentWeather(source);

  if (!current) {
    throw new Error("A API não retornou dados atuais.");
  }

  saveCache(key, current);
  return current;
}

/**
 * Busca previsão diária para os próximos `days` dias.
 * Retorna um array com { date, temp_max, temp_min, precipitation, wind_max }
 */
async function fetchForecast(latitude, longitude, days = 5) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  const key = `forecast:${lat.toFixed(4)}:${lon.toFixed(4)}:${days}`;
  const cached = loadCache(key);
  if (isFresh(cached)) return cached.value;

  const params = new URLSearchParams({
    latitude: safeNumber(latitude),
    longitude: safeNumber(longitude),
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,windspeed_10m_max,weathercode',
    timezone: 'auto',
    forecast_days: String(days),
  });

  const url = `${FORECAST_URL}?${params.toString()}`;
  const data = await fetchJsonWithTimeout(url);

  if (!data || !data.daily || !Array.isArray(data.daily.time)) {
    throw new Error('A API não retornou a previsão diária.');
  }

  const { time: dates, temperature_2m_max: tmax = [], temperature_2m_min: tmin = [], precipitation_sum: prec = [], windspeed_10m_max: wmax = [], weathercode: wc = [] } = data.daily;

  const daysArr = dates.map((d, i) => ({
    date: d,
    temp_max: safeNumber(tmax[i]),
    temp_min: safeNumber(tmin[i]),
    precipitation: safeNumber(prec[i]),
    wind_max: safeNumber(wmax[i]),
    weather_code: safeNumber(wc[i]),
  }));

  saveCache(key, daysArr);
  return daysArr;
}

// comparison-related helpers removed

/** Renderiza a previsão diária (cards) dentro de #forecastContainer */
function renderForecast(place, daysArr = []) {
  const container = document.getElementById('forecastContainer');
  if (!container) return;
  container.innerHTML = '';

  const header = document.createElement('h3');
  header.textContent = 'Próximos Dias';
  header.style.margin = '12px 0';
  header.style.color = 'var(--ink-700)';
  container.appendChild(header);

  const list = document.createElement('div');
  list.className = 'forecast__list';
  // highlight max/min for the next day (first element)
  if (daysArr.length) {
    const first = daysArr[0];
    const highlight = document.createElement('div');
    highlight.className = 'forecast__highlight';
    highlight.innerHTML = `
      <div class="box"><div class="min">Mínima<br>${Math.round(first.temp_min)}°</div></div>
      <div class="box"><div class="max">Máxima<br>${Math.round(first.temp_max)}°</div></div>
    `;
    container.appendChild(highlight);
  }

  for (const day of daysArr.slice(0, 5)) {
    const card = document.createElement('div');
    card.className = 'forecast__card';

    const date = new Date(day.date);
    const weekday = date.toLocaleDateString('pt-BR', { weekday: 'long' });
    const code = safeNumber(day.weather_code);
    const info = getWeatherInfo(code);
    const iconHtml = ICONS[info.category] || ICONS.cloud;

    const dayRow = document.createElement('div');
    dayRow.className = 'forecast__day';

    const label = document.createElement('div');
    label.className = 'forecast__label';
    const wk = document.createElement('div');
    wk.className = 'forecast__weekday';
    wk.textContent = weekday;
    const dte = document.createElement('div');
    dte.className = 'forecast__date';
    dte.textContent = date.toLocaleDateString('pt-BR');
    label.appendChild(wk);
    label.appendChild(dte);

    const iconWrap = document.createElement('div');
    iconWrap.className = 'forecast__icon';
    // ICONS are static trusted SVG strings defined in this module
    iconWrap.innerHTML = iconHtml;

    const temps = document.createElement('div');
    temps.className = 'forecast__temps';
    const tmax = document.createElement('div');
    tmax.className = 'forecast__max';
    tmax.textContent = `${Math.round(day.temp_max)}°`;
    const tmin = document.createElement('div');
    tmin.className = 'forecast__min';
    tmin.textContent = `${Math.round(day.temp_min)}°`;
    temps.appendChild(tmax);
    temps.appendChild(tmin);

    dayRow.appendChild(label);
    dayRow.appendChild(iconWrap);
    dayRow.appendChild(temps);

    const meta = document.createElement('div');
    meta.className = 'forecast__meta';
    const prec = document.createElement('div');
    prec.textContent = `💧 ${Math.round(day.precipitation)} mm`;
    const wnd = document.createElement('div');
    wnd.textContent = `💨 ${Math.round(day.wind_max)} km/h`;
    meta.appendChild(prec);
    meta.appendChild(wnd);

    card.appendChild(dayRow);
    card.appendChild(meta);
    list.appendChild(card);
  }

  container.appendChild(list);
}

// comparison rendering removed

/**
 * Renderiza os dados climáticos no DOM da interface.
 *
 * @param {Object} place Objeto com os dados geográficos da cidade.
 * @param {Object} current Objeto com os dados climáticos atuais.
 * @returns {void} Não retorna valor explícito.
 * @throws {TypeError} Pode lançar erro se o DOM ou campos da página não existirem.
 */
function renderResult(place, current) {
  const ui = getUiElements();
  if (!ui) return;

  const codeInfo = getWeatherInfo(current.weather_code);
  const safePlace = {
    name: String(place?.name || "—"),
    admin1: place?.admin1 || "",
    country: place?.country || "",
    latitude: safeNumber(place?.latitude),
    longitude: safeNumber(place?.longitude),
  };

  document.getElementById("cityName").textContent = safePlace.name;
  document.getElementById("cityMeta").textContent = [safePlace.admin1, safePlace.country].filter(Boolean).join(" · ") || "—";
  document.getElementById("temperature").textContent = Math.round(safeNumber(current.temperature_2m));
  document.getElementById("conditionText").textContent = codeInfo.text;
  document.getElementById("feelsLike").textContent = `${Math.round(safeNumber(current.apparent_temperature))}°C`;
  document.getElementById("humidity").textContent = `${Math.round(safeNumber(current.relative_humidity_2m))}%`;
  const precipVal = current.precipitation ?? current.precipitation_sum ?? null;
  if (document.getElementById("precipitation")) {
    document.getElementById("precipitation").textContent = precipVal !== null ? `${safeNumber(precipVal)} mm` : "—";
  }
  document.getElementById("wind").textContent = `${Math.round(safeNumber(current.wind_speed_10m))} km/h`;
  document.getElementById("coords").textContent = `${safePlace.latitude.toFixed(2)}, ${safePlace.longitude.toFixed(2)}`;
  document.getElementById("conditionIcon").innerHTML = ICONS[codeInfo.category] || ICONS.cloud;

  const now = new Date();
  document.getElementById("timestamp").textContent = `atualizado às ${now.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;

  if (ui.ticket) ui.ticket.hidden = false;

  if (typeof document !== "undefined" && document.querySelector) {
    const dashboard = document.querySelector('.dashboard');
    if (dashboard) {
      dashboard.style.display = 'none';
    }
  }

  lastHintText = "consulta concluída — busque outra cidade quando quiser";
  if (ui.hint) {
    ui.hint.textContent = lastHintText;
  }

  applySkyState(codeInfo.category);
  const ambientProfile = resolveAmbientAudioProfile(codeInfo.category, current.weather_code);
  if (ambientAudioState.enabled) {
    startAmbientAudio(ambientProfile);
  }

  // Atualiza os cartões visuais (se existirem)
  if (document.getElementById('feelsCard')) {
    document.getElementById('feelsCard').textContent = `${Math.round(safeNumber(current.apparent_temperature))}°C`;
  }
  if (document.getElementById('humidityCard')) {
    document.getElementById('humidityCard').textContent = `${Math.round(safeNumber(current.relative_humidity_2m))}%`;
  }
  if (document.getElementById('windCard')) {
    document.getElementById('windCard').textContent = `${Math.round(safeNumber(current.wind_speed_10m))} km/h`;
  }
}

function applySkyState(category) {
  const ui = getUiElements();
  if (!ui) return;

  const palette = {
    clear: { top: '#4d7fa8', mid: '#2f5d89', bottom: '#15324f', glow: 'rgba(255, 212, 108, 0.78)' },
    cloud: { top: '#5a6b80', mid: '#3f5267', bottom: '#1a2a3d', glow: 'rgba(200, 214, 225, 0.32)' },
    rain: { top: '#2a5369', mid: '#22465a', bottom: '#101d2d', glow: 'rgba(158, 184, 203, 0.18)' },
    snow: { top: '#7c9cb8', mid: '#5a7897', bottom: '#223b53', glow: 'rgba(230, 242, 255, 0.28)' },
    storm: { top: '#2a2d3c', mid: '#1d2334', bottom: '#0a0d16', glow: 'rgba(106, 122, 150, 0.12)' },
    idle: { top: '#214875', mid: '#1a2d45', bottom: '#0d1727', glow: 'rgba(255, 214, 128, 0.52)' },
  };

  const selected = palette[category] || palette.idle;
  if (document.body) {
    document.body.style.setProperty('--sky-top', selected.top);
    document.body.style.setProperty('--sky-mid', selected.mid);
    document.body.style.setProperty('--sky-bottom', selected.bottom);
    document.body.style.setProperty('--sky-glow', selected.glow);
  }

  ambientAudioState.currentCategory = resolveAmbientAudioProfile(category, category === "storm" ? 95 : null);
  if (ui.skyStrip) ui.skyStrip.dataset.state = category;
  if (ui.skyField) ui.skyField.innerHTML = "";

  if (category === "rain" && ui.skyField && typeof document !== "undefined") {
    for (let i = 0; i < 26; i += 1) {
      const drop = document.createElement("span");
      drop.className = "drop";
      drop.style.left = `${Math.random() * 100}%`;
      drop.style.animationDuration = `${0.6 + Math.random() * 0.6}s`;
      drop.style.animationDelay = `${Math.random() * 1.2}s`;
      ui.skyField.appendChild(drop);
    }
  }

  if (category === "snow" && ui.skyField && typeof document !== "undefined") {
    for (let i = 0; i < 22; i += 1) {
      const flake = document.createElement("span");
      flake.className = "flake";
      flake.style.left = `${Math.random() * 100}%`;
      flake.style.animationDuration = `${4 + Math.random() * 3}s`;
      flake.style.animationDelay = `${Math.random() * 3}s`;
      ui.skyField.appendChild(flake);
    }
  }

  const ambientCategory = category === "idle" ? null : category;
  if (ambientCategory) {
    ambientAudioState.currentCategory = ambientCategory;
    if (ambientAudioState.enabled) {
      setAmbientAudioEnabled(true);
    }
  } else {
    ambientAudioState.currentCategory = null;
    stopAmbientAudio();
  }
}

function createNoiseBuffer(context) {
  const length = context.sampleRate * 2;
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * 0.6;
  }
  return buffer;
}

function stopAmbientAudio() {
  if (ambientAudioState.thunderTimer) {
    clearInterval(ambientAudioState.thunderTimer);
    ambientAudioState.thunderTimer = null;
  }

  if (!ambientAudioState.context) return;
  ambientAudioState.nodes.forEach((node) => {
    try {
      if (node && typeof node.stop === "function") {
        node.stop();
      }
    } catch (error) {
      // Ignora paradas repetidas em ambientes de teste.
    }
    try {
      if (node && node.disconnect) {
        node.disconnect();
      }
    } catch (error) {
      // Ignora descargas já fechadas.
    }
  });
  ambientAudioState.nodes = [];

  if (ambientAudioState.masterGain && ambientAudioState.context) {
    ambientAudioState.masterGain.gain.setTargetAtTime(0, ambientAudioState.context.currentTime, 0.1);
  }
}

function resolveAmbientAudioProfile(category, weatherCode) {
  const code = Number(weatherCode);

  if (category === "storm") {
    return code >= 95 ? "storm" : "thunder";
  }

  return category || "clear";
}

function createSunnyAudioPattern() {
  return {
    mode: "chirp",
    minFrequency: 1200,
    maxFrequency: 2400,
    interval: 1400,
    duration: 0.16,
    gain: 0.018,
  };
}

function startAmbientAudio(category) {
  if (!ambientAudioState.enabled) {
    stopAmbientAudio();
    return;
  }
  if (typeof window === "undefined" || !category) return;

  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return;

  if (!ambientAudioState.context) {
    ambientAudioState.context = new AudioCtor();
    ambientAudioState.masterGain = ambientAudioState.context.createGain();
    ambientAudioState.masterGain.gain.value = 0;
    ambientAudioState.masterGain.connect(ambientAudioState.context.destination);
  }

  if (ambientAudioState.context.state === "suspended") {
    ambientAudioState.context.resume().catch(() => {});
  }

  stopAmbientAudio();

  const context = ambientAudioState.context;
  const masterGain = ambientAudioState.masterGain;
  const nodes = [];

  const noise = context.createBufferSource();
  noise.buffer = createNoiseBuffer(context);
  noise.loop = true;

  const noiseFilter = context.createBiquadFilter();
  noiseFilter.type = "lowpass";

  const noiseGain = context.createGain();
  noiseGain.gain.value = 0.0001;

  noise.connect(noiseFilter);
  noiseFilter.connect(noiseGain);
  noiseGain.connect(masterGain);
  nodes.push(noise, noiseFilter, noiseGain);
  noise.start();

  const profiles = {
    clear: { filter: 1200, gain: 0.03, osc: 220, oscGain: 0.012 },
    cloud: { filter: 900, gain: 0.025, osc: 180, oscGain: 0.008 },
    rain: { filter: 2600, gain: 0.075, osc: 140, oscGain: 0.015 },
    snow: { filter: 1800, gain: 0.025, osc: 300, oscGain: 0.01 },
    thunder: { filter: 2400, gain: 0.09, osc: 90, oscGain: 0.024 },
    storm: { filter: 2800, gain: 0.12, osc: 80, oscGain: 0.03 },
  };

  const profile = profiles[category] || profiles.cloud;
  noiseFilter.frequency.value = profile.filter;
  noiseGain.gain.setTargetAtTime(profile.gain, context.currentTime, 0.4);

  if (category === "clear") {
    const sunny = createSunnyAudioPattern();
    const chirpOsc = context.createOscillator();
    const chirpGain = context.createGain();
    chirpOsc.type = "triangle";
    chirpOsc.frequency.setValueAtTime(sunny.minFrequency, context.currentTime);
    chirpGain.gain.value = 0.0001;
    chirpOsc.connect(chirpGain);
    chirpGain.connect(masterGain);
    chirpOsc.start();
    nodes.push(chirpOsc, chirpGain);

    ambientAudioState.thunderTimer = setInterval(() => {
      if (!ambientAudioState.enabled || !ambientAudioState.context) {
        return;
      }

      const burstStart = ambientAudioState.context.currentTime;
      const chirpFrequency = sunny.minFrequency + Math.random() * (sunny.maxFrequency - sunny.minFrequency);

      chirpOsc.frequency.cancelScheduledValues(burstStart);
      chirpOsc.frequency.setValueAtTime(chirpFrequency * 0.8, burstStart);
      chirpOsc.frequency.linearRampToValueAtTime(chirpFrequency, burstStart + sunny.duration * 0.18);
      chirpOsc.frequency.linearRampToValueAtTime(chirpFrequency * 0.9, burstStart + sunny.duration);

      chirpGain.gain.cancelScheduledValues(burstStart);
      chirpGain.gain.setValueAtTime(0.0001, burstStart);
      chirpGain.gain.linearRampToValueAtTime(sunny.gain, burstStart + 0.02);
      chirpGain.gain.exponentialRampToValueAtTime(0.0001, burstStart + sunny.duration * 1.4);
    }, sunny.interval);
  }

  if (category === "rain" || category === "storm") {
    const osc = context.createOscillator();
    const oscGain = context.createGain();
    osc.type = "triangle";
    osc.frequency.value = profile.osc;
    oscGain.gain.value = profile.oscGain;
    osc.connect(oscGain);
    oscGain.connect(masterGain);
    osc.start();
    nodes.push(osc, oscGain);
  }

  if (category === "storm" || category === "thunder") {
    const thunderVolume = context.createGain();
    const thunderOsc = context.createOscillator();
    const thunderFilter = context.createBiquadFilter();
    thunderFilter.type = "lowpass";
    thunderFilter.frequency.value = 1200;
    thunderOsc.type = "sawtooth";
    thunderOsc.frequency.value = category === "storm" ? 48 : 58;
    thunderVolume.gain.value = 0.0001;
    thunderOsc.connect(thunderFilter);
    thunderFilter.connect(thunderVolume);
    thunderVolume.connect(masterGain);
    thunderOsc.start();
    nodes.push(thunderOsc, thunderFilter, thunderVolume);

    ambientAudioState.thunderTimer = setInterval(() => {
      if (!ambientAudioState.enabled || !ambientAudioState.context) {
        return;
      }

      const burstStart = ambientAudioState.context.currentTime;
      const burstLength = category === "storm" ? 0.28 : 0.42;
      const burstGain = category === "storm" ? 0.18 : 0.22;
      const randomFrequency = 28 + Math.random() * 50;

      thunderOsc.frequency.setValueAtTime(randomFrequency, burstStart);
      thunderFilter.frequency.setValueAtTime(900 + Math.random() * 1800, burstStart);
      thunderVolume.gain.cancelScheduledValues(burstStart);
      thunderVolume.gain.setValueAtTime(0.0001, burstStart);
      thunderVolume.gain.linearRampToValueAtTime(burstGain, burstStart + 0.018);
      thunderVolume.gain.exponentialRampToValueAtTime(0.0001, burstStart + burstLength);
    }, category === "storm" ? 2800 : 5000);
  }

  ambientAudioState.nodes = nodes;
  masterGain.gain.setTargetAtTime(ambientAudioState.enabled ? 0.7 : 0, context.currentTime, 0.4);
}

function isAmbientAudioEnabled() {
  return Boolean(ambientAudioState.enabled);
}

function setAmbientAudioEnabled(value) {
  ambientAudioState.enabled = Boolean(value);
  if (!ambientAudioState.enabled) {
    stopAmbientAudio();
    return;
  }
  if (ambientAudioState.currentCategory) {
    startAmbientAudio(ambientAudioState.currentCategory);
  }
}

function setLoading(isLoading) {
  const ui = getUiElements();
  if (!ui) return;

  if (ui.submitBtn) {
    ui.submitBtn.disabled = isLoading;
    const label = ui.submitBtn.querySelector("span");
    if (label) {
      label.textContent = isLoading ? "consultando…" : "consultar";
    }
  }

  if (ui.hint) {
    ui.hint.textContent = isLoading ? "consultando a estação…" : lastHintText;
  }
}

function setStatus(message, tone) {
  const ui = getUiElements();
  if (!ui || !ui.statusEl) return;

  ui.statusEl.textContent = message || "";
  if (tone) {
    ui.statusEl.dataset.tone = tone;
  } else {
    delete ui.statusEl.dataset.tone;
  }
}

/** Limpa caches salvos no localStorage/memória usados pelo app. */
function clearCache() {
  const storage = getStorage();
  if (storage) {
    try {
      // Remover chaves que iniciem com os prefixes usados pelo app
      Object.keys(storage).forEach((k) => {
        if (k.startsWith('weather:') || k.startsWith('forecast:')) {
          storage.removeItem(k);
        }
      });
    } catch (e) {
      // Fallthrough
    }
  }
  // also clear inMemoryStore
  for (const k of Array.from(inMemoryStore.keys())) {
    if (k.startsWith('weather:') || k.startsWith('forecast:')) inMemoryStore.delete(k);
  }
  // update status if available
  try { setStatus('Cache limpo.'); } catch (e) {}
}

const exported = {
  GEOCODE_URL,
  FORECAST_URL,
  WEATHER_CODES,
  ICONS,
  validateCityName,
  enforceRequestLimit,
  fetchJsonWithTimeout,
  geocodeCity,
  fetchWeather,
  fetchForecast,
  renderForecast,
  renderResult,
  applySkyState,
  clearCache,
  setLoading,
  setStatus,
  setAmbientAudioEnabled,
  isAmbientAudioEnabled,
  startAmbientAudio,
  stopAmbientAudio,
  createSunnyAudioPattern,
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = exported;
} else if (typeof window !== 'undefined') {
  window.Clima = exported;
}