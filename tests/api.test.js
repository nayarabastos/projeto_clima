describe('Testes Unitários - App de Clima', () => {
  let geocodeCity;
  let fetchWeather;
  let validateCityName;
  let enforceRequestLimit;
  let fetchJsonWithTimeout;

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
              skyStrip: makeElement({ dataset: { state: 'idle' }, querySelector: jest.fn(() => ({ innerHTML: '', appendChild: jest.fn() })) }),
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

  test('3. Entrada vazia retorna erro de validação', () => {
    expect(() => validateCityName('   ')).toThrow('Informe o nome da cidade.');
  });

  test('4. Falha da API gera resposta adequada (timeout ou erro)', async () => {
    global.fetch.mockRejectedValueOnce(new Error('Falha ao consultar a API.'));

    await expect(fetchJsonWithTimeout('https://api.exemplo.com')).rejects.toThrow('Falha ao consultar a API.');
  });

  test('5. Excesso de requisições deve ser bloqueado', () => {
    for (let i = 0; i < 5; i += 1) {
      enforceRequestLimit();
    }

    expect(() => enforceRequestLimit()).toThrow('Limite de requisições excedido');
  });

  test('6. Conexão lenta deve dar timeout', async () => {
    const abortError = new Error('timeout');
    abortError.name = 'AbortError';
    global.fetch.mockRejectedValueOnce(abortError);

    await expect(fetchJsonWithTimeout('https://api.exemplo.com', 10)).rejects.toThrow('Tempo limite excedido');
  });

  test('7. API mudou e quebrou o formato', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ current: null }),
    });

    await expect(fetchWeather(-3.7187, -38.5434)).rejects.toThrow('A API não retornou dados atuais.');
  });
});
