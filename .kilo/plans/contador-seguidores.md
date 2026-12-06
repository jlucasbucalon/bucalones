# Plano: Corrigir erros 500 no servidor (server.js) na Vercel

## Erros observados

| Erro | Contexto | Provável causa |
|------|----------|----------------|
| `(índice):1 500` | Carregamento da página raiz | `dist/` não existe na Vercel → `res.sendFile(path.join(__dirname, 'dist', 'index.html'))` lança ENOENT não capturado |
| `/favicon.ico 500` | Requisição do favicon | Mesmo problema acima — rota catch-all tenta servir `dist/index.html` que não existe |
| `net::ERR_BLOCKED_BY_CLIENT` | requisições do Google Translate | Bloqueador de anúncios (ad blocker), não relacionado ao servidor |

## Problemas identificados no código

### 1. `dist/` não é gerado/deployado na Vercel
- `.gitignore` ignora `dist/` → não está no repositório
- `vercel.json` não especifica um build command para gerar `dist/`
- `package.json` tem `postinstall: npm run build`, mas o Vercel pode não executá-lo com o builder `@vercel/node`
- Sem `dist/`, o catch-all de produção lança ENOENT → 500

### 2. Variáveis de ambiente não definidas na Vercel
- `.env` está no `.gitignore` → não é enviado para a Vercel
- `RAPIDAPI_KEY`, `RAPIDAPI_HOST`, `INSTAGRAM_URL`, etc. precisam estar nas configurações do projeto na Vercel
- Sem essas variáveis, `updateCache()` pode falhar ou retornar valores zerados

### 3. `__dirname` incorreto em `social-stats.js`
- Linha 10: `path.dirname(path.resolve())` → `path.resolve()` sem argumentos retorna `process.cwd()`, que na Vercel pode não ser a raiz do projeto
- Deveria usar `path.dirname(fileURLToPath(import.meta.url))` igual ao `server.js`

### 4. Nenhum tratamento de erro global no Express
- Se `server.js` lançar exceção não capturada em qualquer rota, o resultado é 500 sem corpo útil

## Decisões de design

1. **Gerar `dist/` no build da Vercel**: adicionar `"build": {"command": "npm run build"}` nas Build Settings do painel Vercel (ou usar `vercel.json` com config correta se suportado). Como o `vercel.json` usa `@vercel/node`, o build command deve ser configurado no painel da Vercel em Settings → Build & Development Settings.

2. **Definir env vars na Vercel**: adicionar `RAPIDAPI_KEY`, `RAPIDAPI_HOST`, `INSTAGRAM_URL`, `TIKTOK_URL`, `YOUTUBE_URL`, `REFRESH_SECRET_TOKEN`, `CACHE_STALE_HOURS` nas Environment Variables do projeto Vercel.

3. **Corrigir `__dirname` em `social-stats.js`**: usar `fileURLToPath(import.meta.url)` para caminho absoluto correto.

4. **Adicionar middleware de tratamento de erro no Express**: capturar exceções não capturadas e retornar JSON em vez de 500 vazio.

5. **Fallback para favicon**: adicionar rota `GET /favicon.ico` que retorna 204 ou serve o arquivo existente, evitando 500.

## Tarefas (ordem de execução)

1. **Corrigir `src/modules/core/social-stats.js`**:
   - Alterar linha 10: `const __dirname = path.dirname(fileURLToPath(import.meta.url))`
   - Importar `fileURLToPath` de `url`

2. **Corrigir `server.js`**:
   - Adicionar import de `fileURLToPath` (já existe)
   - Adicionar middleware de erro no final (após todas as rotas)
   - Adicionar rota `GET /favicon.ico` retornando 204 No Content
   - Envolver o catch-all de produção em try/catch para evitar 500 se `dist/index.html` não existir

3. **Configurar a Vercel**:
   - No painel da Vercel, ir em Settings → Build & Development Settings
   - Definir Build Command: `npm run build`
   - Definir Output Directory: `dist`
   - Adicionar Environment Variables: `RAPIDAPI_KEY`, `RAPIDAPI_HOST`, `INSTAGRAM_URL`, `TIKTOK_URL`, `YOUTUBE_URL`, `REFRESH_SECRET_TOKEN`, `CACHE_STALE_HOURS`

4. **Atualizar `.gitignore`** (opcional): garantir que `dist/` continue ignorado (será gerado no build)

## Perguntas em aberto

1. **O Vercel está executando `postinstall: npm run build`?** Se não, o build command deve ser configurado no painel da Vercel.
2. **As variáveis de ambiente da RapidAPI estão configuradas no painel da Vercel?** Elas não estão no repositório (`.env` é gitignorado).

## Validação esperada

| Teste | Resultado esperado |
|-------|-------------------|
| `GET /` na Vercel | Retorna `index.html` (200), não 500 |
| `GET /favicon.ico` na Vercel | Retorna 204 ou o arquivo do favicon, não 500 |
| `GET /api/social-stats` na Vercel | Retorna JSON válido com `total` |
| `npm run build` local | Gera `dist/` com sucesso |
| `npm run dev` local | Servidor inicia na porta 3000 sem erros |
