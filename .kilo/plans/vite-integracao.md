# Plano: Correção de erros Vite e API no projeto Nexo (SPA)

## Problemas identificados

### Erro 1: `@vite/client:1 Uncaught SyntaxError: Cannot use import statement outside a module`
**Causa raiz:** Em modo desenvolvimento, a rota catch-all do `server.js` usa `res.sendFile(path.join(__dirname, 'index.html'))` para servir `index.html`. Isso ignora completamente a transformação do Vite no HTML. O Vite precisa transformar `index.html` para:
- Injetar `<script type="module" src="/@vite/client"></script>` (HMR client)
- Reescrever `<script type="module" src="./src/main.js">` para caminhos absolutos processados pelo Vite

Como `res.sendFile()` serve o HTML bruto sem transformação, o `@vite/client` nunca é injetado e os imports não são reescritos, resultando no SyntaxError.

### Erro 2: `assets.js:212 Erro ao carregar seguidores: Unexpected token '<', "<!doctype "... is not valid JSON`
**Causa raiz:** O endpoint `GET /api/social-stats` está retornando HTML (a página SPA fallback) em vez de JSON. Isso ocorre porque:
- Em produção (Vercel), `dist/` pode não existir (build não executado), então a rota de API falha ou o catch-all intercepta antes
- Ou a rota catch-all está interceptando a requisição de API antes da rota Express

### Erro 3: Produção na Vercel não constrói `dist/`
**Causa raiz:** O `postinstall` executa `vite build`, mas o Vercel pode não rodar `postinstall` ou o `dist/` não está incluído nos arquivos de deploy.

## Decisões de design

1. **Dev mode:** Remover `res.sendFile()` do catch-all em desenvolvimento. Deixar o middleware do Vite lidar com TODAS as requisições não-API, incluindo `index.html`. O Vite transformará o HTML corretamente.
2. **Rota de API:** Manter `GET /api/social-stats` registrado ANTES do middleware Vite. O middleware Vite deve pular caminhos `/api/`.
3. **Produção:** Servir `dist/` estático com `express.static`, manter rota `/api/social-stats`, catch-all retorna `dist/index.html`.
4. **Vercel build:** Adicionar build command nas configurações do projeto Vercel ou garantir que `postinstall` funcione. Incluir `dist/**` nos `includeFiles` do `vercel.json`.

## Tarefas (ordem de execução)

1. **Corrigir `server.js` — dev mode:**
   - Remover o `app.use(catch-all)` que usa `res.sendFile()` para `index.html` em dev
   - Em dev, apenas: rota `/api/social-stats` → middleware Vite (pulando `/api/`)
   - O Vite middleware cuidará de servir `index.html` com transformação correta

2. **Corrigir `server.js` — ordem das rotas:**
   - Garantir que `app.get('/api/social-stats', ...)` esteja ANTES de `app.use(vite.middlewares)`
   - No wrapper do middleware Vite, pular `/api/` com `next()`

3. **Atualizar `package.json`:**
   - Garantir `"postinstall": "vite build"` para build automático no deploy
   - Scripts: `dev` (vite), `build` (vite build), `preview` (vite preview), `start` (node server.js)

4. **Atualizar `vercel.json`:**
   - Manter `builds` com `@vercel/node` para `server.js`
   - `includeFiles` deve incluir `dist/**`
   - Adicionar `"build": {"command": "npm run build"}` se suportado, ou confiar no `postinstall`

5. **Atualizar `.gitignore`:**
   - Garantir `dist/` está ignorado

6. **Validar `index.html`:**
   - Confirmar que `<script type="module" src="./src/main.js" defer>` funciona com Vite (Vite reescreve automaticamente em dev)

## Validação esperada

| Teste | Resultado esperado |
|-------|-------------------|
| `npm run dev` → `http://localhost:3000` | Sem erro de SyntaxError no `@vite/client`; SPA carrega normalmente |
| `GET http://localhost:3000/api/social-stats` | Retorna JSON com dados de seguidores, não HTML |
| `npm run build` | Gera `dist/index.html` e `dist/assets/` com hashes |
| `npm run preview` | Serve `dist/` corretamente em produção local |
| Deploy na Vercel | `/api/social-stats` retorna JSON; SPA carrega sem erros de MIME |

## Riscos

- Vite dev server não roda persistentemente na Vercel (serverless). Em produção, `dist/` pré-buildado é servido via Express estático.
- Se `dist/` não for gerado no deploy da Vercel, o servidor retorna 404 para assets. Mitigação: `postinstall` + configurar build command no painel Vercel.
- Caminhos absolutos em `src/main.js` precisam funcionar tanto em dev (Vite) quanto em produção (`dist/`).

## Próximos passos

Switch para um agente capaz de editar arquivos e executar:
1. Editar `server.js` (corrigir ordem de rotas e remover `res.sendFile()` em dev)
2. Editar `package.json` (garantir `postinstall`)
3. Editar `vercel.json` (build command se necessário)
4. Editar `.gitignore` (adicionar `dist/`)
5. `npm install` e testar `npm run dev`, `npm run build`
6. Commit/push e redeploy na Vercel
