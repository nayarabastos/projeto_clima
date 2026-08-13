# Estação — Previsão do Tempo

> Aplicação web simples em HTML/CSS/JS que consulta a API Open-Meteo para exibir condições climáticas atuais e previsão de 5 dias.

## Descrição

Este projeto permite pesquisar uma cidade e visualizar: temperatura atual, sensação térmica, umidade, vento, precipitação, além de uma previsão diária (máximas/mínimas) para os próximos dias. O código implementa cache local (LocalStorage com fallback em memória), timeout para requisições e tratamento de erros.

O objetivo é oferecer uma base didática e testável para consumir APIs públicas com boas práticas de UX e segurança.

## Principais funcionalidades

- Consulta de cidade por nome (geocodificação Open-Meteo)
- Exibição de condições atuais (temperatura, sensação, umidade, vento, precipitação)
- Previsão de 5 dias com máximas, mínimas, precipitação e vento
- Cache em LocalStorage (TTL = 10 minutos) para reduzir chamadas
- Timeout em requisições e mensagens de erro amigáveis
- UI responsiva com indicador visual (faixa de céu)
- Testes automatizados com Jest

## Tecnologias

- HTML5
- CSS3
- JavaScript (vanilla)
- Open-Meteo (Geocoding e Forecast)
- Jest (testes unitários)

## Estrutura do repositório

```
projeto_clima/
├── assets/
│   ├── css/
│   │   └── style.css
│   └── js/
│       └── api.js
├── tests/
│   └── api.test.js
├── index.html
├── package.json
├── README.md
└── .gitignore
```

## Requisitos

- Node.js (para rodar os testes localmente)
- Navegador moderno (para executar a aplicação)

## Instalação

Clone o repositório e instale dependências de desenvolvimento (apenas para rodar os testes):

```bash
git clone <url-do-repositorio>
cd projeto_clima
npm install
```

## Executando localmente

Como é uma aplicação estática, você pode:

- Abrir `index.html` diretamente no navegador (pode haver limitações dependendo do navegador)
- Ou servir via servidor estático local (recomendado):

```bash
# usando Python
python -m http.server 8000

# ou usando npx http-server
npx http-server -c-1 .
```

Abra http://localhost:8000 no navegador.

## Uso (exemplo)

1. Digite o nome da cidade no campo de busca (ex.: `Fortaleza`).
2. Clique em **consultar**.
3. A interface exibirá o cartão com as condições atuais e os cartões de previsão.

Exemplo de chamadas internas (para desenvolvedores):

```javascript
const place = await geocodeCity('Fortaleza');
const current = await fetchWeather(place.latitude, place.longitude);
renderResult(place, current);
```

## API utilizada

- Geocoding: `https://geocoding-api.open-meteo.com/v1/search`
- Forecast: `https://api.open-meteo.com/v1/forecast`

Observações:

- O projeto aplica limites simples no cliente e cache para reduzir o número de requisições.

## Testes

Execute a suíte de testes com:

```bash
npm test
```

Os testes cobrem validação de entrada, geocodificação, consulta de clima, caching e renderização básica.

## Boas práticas de IA e segurança

- Não armazene chaves ou segredos no repositório.
- Evite chamadas excessivas à API: use cache e limites apropriados.
- Mensagens de erro são tratadas para não expor detalhes internos.

## Contribuições

Contribuições são bem-vindas. Siga o fluxo padrão:

1. Fork do repositório
2. Crie uma branch: `git checkout -b feat/minha-feature`
3. Faça commits pequenos e descritivos
4. Abra um Pull Request com a descrição das mudanças

## Licença

Este repositório está licenciado sob a MIT License. Adicione um arquivo `LICENSE` se desejar publicar com essa licença.

---

Se desejar, eu posso também:

- Adicionar o arquivo `LICENSE` com texto MIT.
- Traduzir este `README.md` para inglês.
- Gerar um arquivo `CONTRIBUTING.md` com guidelines de contribuição.

Diga qual opção prefere?
