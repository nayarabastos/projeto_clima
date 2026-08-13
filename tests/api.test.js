describe('Testes Unitários - App de Clima', () => {
  let geocodeCity;
  let fetchWeather;
  let validateCityName;
  let enforceRequestLimit;
  let fetchJsonWithTimeout;
  let renderResult;
  let applySkyState;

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
      validateCityName,
      enforceRequestLimit,
      fetchJsonWithTimeout,
      renderResult,
      applySkyState,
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
      weather_code: 2,
    });

    expect(document.getElementById('cityName').textContent).toBe('Fortaleza');
    expect(document.getElementById('temperature').textContent).toBe(31);
    expect(document.getElementById('conditionText').textContent).toBe('Parcialmente nublado');
    expect(document.getElementById('ticket').hidden).toBe(false);
  });

  test('7. Aplica o estado visual do céu para chuva', () => {
    const skyStrip = document.getElementById('skyStrip');
    const skyField = skyStrip.querySelector('.sky-strip__field');

    applySkyState('rain');

    expect(skyStrip.dataset.state).toBe('rain');
    expect(skyField.innerHTML).toBe('');
  });
});
