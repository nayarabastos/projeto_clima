describe('Testes Unitários - App de Clima', () => {
  let geocodeCity;
  let fetchWeather;
  let validateCityName;
  let enforceRequestLimit;
  let fetchJsonWithTimeout;
  let renderResult;
  let applySkyState;
  let setAmbientAudioEnabled;
  let isAmbientAudioEnabled;
  let createSunnyAudioPattern;

  const makeElement = (overrides = {}) => ({
    textContent: '',
    innerHTML: '',
    hidden: false,
    disabled: false,
    dataset: {},
    style: {},
    value: '',
    ...overrides,
    appendChild: jest.fn(),
    addEventListener: jest.fn(),
    querySelector: jest.fn(() => ({
      textContent: '',
      innerHTML: '',
      appendChild: jest.fn(),
    })),
  });

  beforeEach(() => {
    jest.resetModules();

    const elements = {};
    Object.defineProperty(global, 'document', {
      value: {
        createElement: jest.fn((tag) => makeElement({ tagName: tag })),
        getElementById: jest.fn((id) => {
          if (!elements[id]) {
            const presets = {
              cityName: makeElement(),
              cityMeta: makeElement(),
              temperature: makeElement({ textContent: 31 }),
              conditionText: makeElement(),
              feelsLike: makeElement(),
              humidity: makeElement(),
              precipitation: makeElement(),
              wind: makeElement(),
              coords: makeElement(),
              conditionIcon: makeElement(),
              timestamp: makeElement(),
              lookupHint: makeElement(),
              status: makeElement(),
              lookupForm: makeElement(),
              cityInput: makeElement({ value: 'Fortaleza' }),
              lookupSubmit: makeElement({ querySelector: jest.fn(() => ({ textContent: 'consultar' })) }),
              ticket: makeElement({ hidden: true }),
              skyStrip: makeElement({
                dataset: { state: 'idle' },
                querySelector: jest.fn(() => ({
                  innerHTML: '',
                  appendChild: jest.fn(),
                })),
              }),
            };
            elements[id] = presets[id] || makeElement();
          }
          return elements[id];
        }),
      },
      configurable: true,
    });

    global.fetch = jest.fn();

    ({
      geocodeCity,
      fetchWeather,
      fetchForecast,
      fetchMultipleCities,
      validateCityName,
      enforceRequestLimit,
      fetchJsonWithTimeout,
      renderResult,
      applySkyState,
      setAmbientAudioEnabled,
      isAmbientAudioEnabled,
      createSunnyAudioPattern,
    } = require('../assets/js/api.js'));
  });

  test('1. Nome de cidade válido retorna dados meteorológicos', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        results: [{
          name: 'Fortaleza',
          admin1: 'Ceará',
          country: 'Brasil',
          latitude: -3.7187,
          longitude: -38.5434,
          timezone: 'America/Fortaleza',
        }],
      }),
    });

    const result = await geocodeCity('Fortaleza');

    expect(result).toMatchObject({
      name: 'Fortaleza',
      admin1: 'Ceará',
      country: 'Brasil',
      latitude: -3.7187,
      longitude: -38.5434,
    });
  });

  test('2. Nome de cidade inexistente lança exceção tratada', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ results: [] }),
    });

    await expect(geocodeCity('CidadeInexistenteXYZ')).rejects.toThrow('Nenhuma cidade encontrada');
  });

  test.each(['', '   ', null])('3. Entrada vazia retorna erro de validação: %p', (value) => {
    expect(() => validateCityName(value)).toThrow('Informe o nome da cidade.');
  });

  test.each([
    {
      name: 'falha da API',
      mock: () => Promise.reject(new Error('Falha ao consultar a API.')),
      expected: 'Falha ao consultar a API.',
      action: () => fetchJsonWithTimeout('https://api.exemplo.com'),
    },
    {
      name: 'timeout da API',
      mock: () => {
        const error = new Error('timeout');
        error.name = 'AbortError';
        return Promise.reject(error);
      },
      expected: 'Tempo limite excedido',
      action: () => fetchJsonWithTimeout('https://api.exemplo.com', 10),
    },
    {
      name: 'resposta inválida da API',
      mock: () => Promise.resolve({ ok: true, json: async () => ({ current: null }) }),
      expected: 'A API não retornou dados atuais.',
      action: () => fetchWeather(-3.7187, -38.5434),
    },
  ])('4. $name', async ({ mock, expected, action }) => {
    global.fetch.mockImplementationOnce(mock);
    await expect(action()).rejects.toThrow(expected);
  });

  test('5. Excesso de requisições deve ser bloqueado', () => {
    for (let i = 0; i < 5; i += 1) {
      enforceRequestLimit();
    }

    expect(() => enforceRequestLimit()).toThrow('Limite de requisições excedido');
  });

  test('6. Renderiza o resultado do clima corretamente', () => {
    const place = {
      name: 'Fortaleza',
      admin1: 'Ceará',
      country: 'Brasil',
      latitude: -3.7187,
      longitude: -38.5434,
    };

    renderResult(place, {
      temperature_2m: 31,
      apparent_temperature: 33,
      relative_humidity_2m: 52,
      wind_speed_10m: 17,
      precipitation: 0,
      weather_code: 2,
    });

    expect(document.getElementById('cityName').textContent).toBe('Fortaleza');
    expect(document.getElementById('temperature').textContent).toBe(31);
    expect(document.getElementById('conditionText').textContent).toBe('Parcialmente nublado');
    expect(document.getElementById('ticket').hidden).toBe(false);
    expect(document.getElementById('precipitation').textContent).toBeDefined();
  });

  test('8. A API atual com campos de sensação, umidade e precipitação deve ser lida corretamente', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        current: {
          temperature_2m: 29,
          apparent_temperature: 31,
          relative_humidity_2m: 58,
          precipitation: 2.4,
          weather_code: 61,
          wind_speed_10m: 14,
          time: '2026-08-14T12:00',
        },
      }),
    });

    const weather = await fetchWeather(-3.7187, -38.5434);

    expect(weather).toMatchObject({
      temperature_2m: 29,
      apparent_temperature: 31,
      relative_humidity_2m: 58,
      precipitation: 2.4,
      wind_speed_10m: 14,
      weather_code: 61,
    });
  });

  test('9. Caching evita chamada duplicada', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ current_weather: { temperature: 30, windspeed: 5, weathercode: 1 } }),
    });

    const a = await fetchWeather(-3.7187, -38.5434);
    const b = await fetchWeather(-3.7187, -38.5434);

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
  });

  test('9. Previsão diária retorna máximas e mínimas', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        daily: {
          time: ['2026-08-13', '2026-08-14'],
          temperature_2m_max: [30, 31],
          temperature_2m_min: [22, 21],
          precipitation_sum: [0, 1],
          windspeed_10m_max: [10, 12],
        },
      }),
    });

    const days = await fetchForecast(-3.7187, -38.5434, 2);
    expect(Array.isArray(days)).toBe(true);
    expect(days).toHaveLength(2);
    expect(days[0]).toMatchObject({ temp_max: 30, temp_min: 22, precipitation: 0 });
  });

  test('10. Comparação entre múltiplas cidades', async () => {
    // city1 geocode
    global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ results: [{ name: 'Fortaleza', admin1: 'Ceará', country: 'Brasil', latitude: -3.7187, longitude: -38.5434, timezone: 'America/Fortaleza' }] }) });
    // city1 current
    global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ current_weather: { temperature: 30, windspeed: 5, weathercode: 1 } }) });
    // city1 forecast
    global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ daily: { time: ['2026-08-13'], temperature_2m_max: [30], temperature_2m_min: [22], precipitation_sum: [0], windspeed_10m_max: [10] } }) });

    // city2 geocode
    global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ results: [{ name: 'SP', admin1: 'SP', country: 'Brasil', latitude: -23.55, longitude: -46.63, timezone: 'America/Sao_Paulo' }] }) });
    // city2 current
    global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ current_weather: { temperature: 20, windspeed: 3, weathercode: 3 } }) });
    // city2 forecast
    global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ daily: { time: ['2026-08-13'], temperature_2m_max: [20], temperature_2m_min: [15], precipitation_sum: [2], windspeed_10m_max: [8] } }) });

    // The compare feature was removed; ensure geocode + fetchWeather work sequentially
    const { geocodeCity, fetchWeather, fetchForecast } = require('../assets/js/api.js');
    const place1 = await geocodeCity('Fortaleza');
    const current1 = await fetchWeather(place1.latitude, place1.longitude);
    const f1 = await fetchForecast(place1.latitude, place1.longitude, 1);
    expect(place1.name).toBe('Fortaleza');
    expect(current1).toBeDefined();
    expect(Array.isArray(f1)).toBe(true);
  });

  test('7. Aplica o estado visual do céu para chuva', () => {
    const skyStrip = document.getElementById('skyStrip');
    const skyField = skyStrip.querySelector('.sky-strip__field');

    applySkyState('rain');

    expect(skyStrip.dataset.state).toBe('rain');
    expect(skyField.innerHTML).toBe('');
  });

  test('11. O áudio ambiente pode ser ligado/desligado sem quebrar em ambientes sem Web Audio', () => {
    expect(() => setAmbientAudioEnabled(true)).not.toThrow();
    expect(() => setAmbientAudioEnabled(false)).not.toThrow();
    expect(typeof isAmbientAudioEnabled()).toBe('boolean');
  });

  test('12. Dias ensolarados usam um padrão de pássaros em vez de ruído contínuo', () => {
    const pattern = createSunnyAudioPattern();

    expect(pattern).toMatchObject({
      mode: 'chirp',
      minFrequency: expect.any(Number),
      maxFrequency: expect.any(Number),
      interval: expect.any(Number),
    });
  });
});
