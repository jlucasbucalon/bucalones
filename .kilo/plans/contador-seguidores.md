# Plano: Corrigir FUNCTION_INVOCATION_FAILED na Vercel

## Contexto atual
O servidor estava retornando `500 FUNCTION_INVOCATION_FAILED` na Vercel. Causa raiz confirmada e resolvida: o Build Command não estava definido. O usuário confirmou via painel da Vercel que o Build Command já está definido como `npm run build` com Output Directory `dist/`.

## Causas identificadas (por ordem)

| # | Causa | Status |
|---|-------|--------|
| 1 | Build Command não definido → `dist/` não existe na Vercel | **Resolvido** (usuário confirmou via painel: `npm run build`, Output Directory `dist/`) |
| 2 | Variáveis de ambiente não definidas na Vercel | **Pendente** (ver Pergunta abaixo) |

## O que já foi corrigido no código (pronto para commit)

- `server.js`: rota `/favicon.ico` (204), catch-all em try/catch, middleware de erro global que retorna JSON em vez de 500 vazio
- `src/modules/core/social-stats.js`: `__dirname` corrigido para `fileURLToPath(import.meta.url)`
- `vercel.json`: removido `build.command` inválido; mantido `builds` com `@vercel/node` e `includeFiles` com `dist/**`
- `package.json`: `postinstall: npm run build` configurado
- Build local: `npm run build` gera `dist/` com sucesso

## O que depende da configuração da Vercel (ação do usuário)

### Environment Variables (obrigatório para o contador de seguidores)
No painel da Vercel → Settings → Environment Variables, adicione:
- `RAPIDAPI_KEY`
- `RAPIDAPI_HOST`
- `INSTAGRAM_URL`
- `TIKTOK_URL`
- `YOUTUBE_URL`
- `REFRESH_SECRET_TOKEN` (gerar um token aleatório)
- `CACHE_STALE_HOURS` (padrão: 24)

Essas variáveis não estão no repositório (`.env` é gitignorado), então precisam ser adicionadas manualmente no painel da Vercel.

## Pergunta pendente

**As variáveis de ambiente da RapidAPI estão configuradas no painel da Vercel?**

Responda **Sim**, **Não**, ou **Não sei / vou verificar**.

## Validação após correção

| Teste | Resultado esperado |
|-------|-------------------|
| `GET /` na Vercel | Retorna `index.html` (200), não 500 |
| `GET /favicon.ico` na Vercel | Retorna 204 |
| `GET /api/social-stats` na Vercel | Retorna JSON válido com `total` |
| `POST /api/social-stats/refresh` + token | Atualiza o cache, retorna sucesso |
