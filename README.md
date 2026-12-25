# O Bucalonês

Site SPA autoral feito com HTML, CSS e JavaScript, usando o framework próprio do projeto. O Vite fornece o servidor de desenvolvimento e a compilação de produção; Express mantém a API do site.

## Requisitos

- Node.js e npm
- Dependências instaladas com `npm install`

## Desenvolvimento

```bash
npm install
npm run dev
```

O comando inicia o Express com o middleware do Vite, disponibilizando o site com HMR e mantendo as rotas `/api` no mesmo servidor. O servidor usa a porta `3000` por padrão.

## Build e execução de produção

```bash
npm run build
npm run preview
```

`npm run preview` serve o conteúdo compilado por meio do Express e também disponibiliza a API. Para executar em produção, use `npm start` depois do build.

O build gera os arquivos da aplicação em `dist/`. Como o SPA carrega páginas HTML, layouts, modelos e assets por URL durante a execução, o Vite preserva os diretórios `pages/`, `components/` e `constant/` dentro do build com seus caminhos relativos.

## API

- `GET /api/social-stats` retorna as estatísticas sociais armazenadas em cache e tenta atualizá-las quando necessário.
- `POST /api/social-stats/refresh` força a atualização e exige `Authorization: Bearer <REFRESH_SECRET_TOKEN>`.

Configure estas variáveis no `.env` local para `npm run dev` e `npm start`, ou no painel do provedor para produção:

- `RAPIDAPI_KEY` e `RAPIDAPI_HOST`: credenciais da API de estatísticas.
- `INSTAGRAM_URL`, `TIKTOK_URL` e `YOUTUBE_URL`: URLs dos perfis consultados.
- `REFRESH_SECRET_TOKEN`: segredo para habilitar a rota de atualização protegida.
- `CACHE_STALE_HOURS`: idade máxima do cache em horas (padrão: `24`).

Use `.env.example` como referência. Não versionar segredos ou o arquivo `.env`. Se uma consulta falhar enquanto houver cache, a API ainda retorna os dados antigos e marca a resposta com `X-Social-Stats-Stale: true`; verifique os logs do servidor para ver a causa.

### Cache em produção

Localmente, sem Redis configurado, o contador é lido e atualizado em `cache/api-contador-seguidores.json`. Em funções serverless da Vercel, esse arquivo é apenas um fallback de leitura: alterações no filesystem da função não são persistentes. Para manter os valores atualizados entre execuções, configure um banco Redis compatível com a API REST da Upstash usando:

- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`

Com essas variáveis, Redis guarda o valor atual e o JSON versionado continua como fallback. Se o Redis estiver indisponível, a API serve o JSON e não dispara novas consultas externas na Vercel. Sem Redis configurado na Vercel, o contador também continua sendo servido do JSON, mas não será atualizado.

## Estrutura principal

- `src/`: runtime do SPA, roteador, carregadores e módulos do framework próprio.
- `pages/`: templates HTML das rotas.
- `components/`: layouts e modelos carregados pelo runtime.
- `constant/`: imagens e ícones estáticos.
- `css/`: estilos globais e da aplicação.
- `server.js`: integração Express, API e servidor de desenvolvimento/produção.
- `vite.config.js`: configuração do Vite e preservação dos arquivos carregados em runtime.
