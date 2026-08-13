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

function safeNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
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
      } catch (error) {
        ticket.hidden = true;
        setStatus(error.message || "Não foi possível obter a previsão. Tente novamente.", "error");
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

  const params = new URLSearchParams({
    latitude: safeNumber(latitude),
    longitude: safeNumber(longitude),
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
  document.getElementById("wind").textContent = `${Math.round(safeNumber(current.wind_speed_10m))} km/h`;
  document.getElementById("coords").textContent = `${safePlace.latitude.toFixed(2)}, ${safePlace.longitude.toFixed(2)}`;
  document.getElementById("conditionIcon").innerHTML = ICONS[codeInfo.category] || ICONS.cloud;

  const now = new Date();
  document.getElementById("timestamp").textContent = `atualizado às ${now.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;

  if (ui.ticket) ui.ticket.hidden = false;

  lastHintText = "consulta concluída — busque outra cidade quando quiser";
  if (ui.hint) {
    ui.hint.textContent = lastHintText;
  }

  applySkyState(codeInfo.category);
}

function applySkyState(category) {
  const ui = getUiElements();
  if (!ui) return;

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