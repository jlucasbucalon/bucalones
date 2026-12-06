# Plano: Contador de seguidores — cache e atualização

## Contexto

O frontend (`Profile.html:139`) chama `GET /api/social-stats` a cada 8h. O servidor (`server.js:13`) apenas lê o arquivo `cache/api-contador-seguidores.json` e retorna JSON estático, sem nunca atualizar. O cache está desatualizado desde 05/nov/2026.

## Configuração (`.env`)

| Variável | Valor |
|----------|-------|
| `RAPIDAPI_KEY` | `b0993e1668msh761881a06b9c3b9p129ab4jsn765ec14acfe6` |
| `RAPIDAPI_HOST` | `instagram-statistics-api.p.rapidapi.com` |
| `INSTAGRAM_URL` | `https://www.instagram.com/bucalones` |
| `TIKTOK_URL` | `https://www.tiktok.com/@bucalones` |
| `YOUTUBE_URL` | `https://www.youtube.com/@bucalones` |
| `PORT` | `3000` |

Endpoints RapidAPI disponíveis:
- `/community` — Perfil por URL (informações completas, inclui seguidores)
- `/community2` — Perfil por ID
- `/posts`, `/posts/one`, `/rating/tags`, `/search`, etc.

## Problemas

1. Cache nunca é atualizado (servidor só lê, nunca escreve)
2. Dados desatualizados desde 05/nov/2026
3. Sem verificação de staleness
4. Sem endpoint de refresh
5. Rate limit HTTP 429 não tratado

## Decisões

1. Criar `src/modules/core/social-stats.js` com `fetchSocialStats(url)` e `updateCache()`
2. `POST /api/social-stats/refresh` — atualiza o cache, protegido por `Authorization: Bearer <REFRESH_SECRET_TOKEN>`
3. `GET /api/social-stats` — se cache > 24h, tenta atualizar antes de servir; se falhar (429), serve cache antigo
4. Usar endpoint `/community?url=<perfil>` para buscar seguidores de cada rede social

## Tarefas (ordem de execução)

1. Criar `src/modules/core/social-stats.js`:
   - `fetchSocialStats(url)` — chama `GET https://<RAPIDAPI_HOST>/community?url=<url>` com header `x-rapidapi-key` e `x-rapidapi-host`
   - `updateCache()` — agrega seguidores de Instagram, TikTok, YouTube; escreve `cache/api-contador-seguidores.json` com `total`, `followers`, `updatedAt`, `lastAttemptAt`, `usageMonth`, `monthlyRefreshes`
   - Tratamento de HTTP 429: não tentar novamente até o dia seguinte

2. Atualizar `server.js`:
   - Carregar `.env` com `dotenv`
   - Adicionar `POST /api/social-stats/refresh` com auth `Authorization: Bearer <REFRESH_SECRET_TOKEN>`
   - Em `GET /api/social-stats`, verificar staleness (>24h) e atualizar automaticamente se necessário

3. Adicionar ao `.env`: `REFRESH_SECRET_TOKEN` (gerar token aleatório), `CACHE_STALE_HOURS=24`

4. Garantir `.gitignore` já inclui `.env` (já inclui)

## Pergunta em aberto (confirmar durante implementação)

O formato exato da resposta do endpoint `/community` precisa ser confirmado. Assumir que retorna JSON com campo `followers` (número). Se retornar aninhado (ex: `data.followers`), ajustar o parse em `fetchSocialStats`.

## Validação

| Teste | Resultado esperado |
|-------|-------------------|
| `GET /api/social-stats` | Retorna JSON válido com `total` (soma dos 3 perfis), não HTML |
| `POST /api/social-stats/refresh` + token válido | Atualiza o cache, retorna sucesso |
| `POST /api/social-stats/refresh` sem token | Retorna 401 Unauthorized |
| Cache >24h + GET | Tenta atualizar da RapidAPI; se falhar (429), serve cache antigo |
| Frontend `total-geral` | Mostra número atualizado, não "Erro" |
