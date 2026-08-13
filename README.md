# Estação

Aplicação web simples para consultar a previsão do tempo de uma cidade usando a API pública Open-Meteo.

A interface permite buscar uma cidade, exibir condições climáticas atuais e apresentar informações como temperatura, sensação térmica, umidade, vento e coordenadas.

## Funcionalidades

- Busca de cidade por nome
- Geocodificação com Open-Meteo
- Consulta de clima atual
- Exibição de temperatura, sensação térmica, umidade e vento
- Indicador visual conforme o estado do céu
- Tratamento de erros para cidade não encontrada, falha de rede e timeout

## Tecnologias

- HTML5
- CSS3
- JavaScript vanilla
- Open-Meteo API
- Jest para testes automatizados

## Estrutura do projeto

```text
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

## Pré-requisitos

Antes de iniciar, certifique-se de ter instalado:

- Node.js
- npm

## Instalação

1. Clone o repositório
2. Acesse a pasta do projeto
3. Instale as dependências:

```bash
npm install
```

## Como executar

Abra o arquivo `index.html` no navegador ou utilize um servidor local simples, por exemplo:

```bash
npx serve .
```

Em seguida, acesse a URL exibida no terminal.

## Como executar os testes

```bash
npm test
```

## Como funciona a busca

O fluxo principal da aplicação é:

1. O usuário digita uma cidade no formulário.
2. O script valida a entrada.
3. A API de geocodificação retorna latitude e longitude.
4. A API de previsão busca o clima atual.
5. Os dados são renderizados na interface.

## Tratamento de erros

O projeto trata os seguintes cenários:

- Cidade vazia ou inválida
- Cidade não localizada
- Falha na API externa
- Timeout de requisição
- Limite de requisições excedido
- Resposta inesperada da API

## Exemplo de uso

```javascript
const place = await geocodeCity("Fortaleza");
const weather = await fetchWeather(place.latitude, place.longitude);
renderResult(place, weather);
```

## Observações

- O projeto foi pensado como uma aplicação leve e didática.
- A lógica principal foi organizada em funções para facilitar leitura e testes.
- A suíte de testes verifica cenários de sucesso e falha, cobrindo comportamento essencial do módulo.

## Autor

Projeto desenvolvido para fins de estudo e demonstração de consumo de API pública com JavaScript vanilla.
