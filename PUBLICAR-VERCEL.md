# Publicar O Bucalonês na Vercel

O projeto já existe na Vercel: time `projetos-lucasbucalon`, plano Hobby,
projeto `bucalones`, conectado ao GitHub `jlucasbucalon/bucalones` na branch
`main`, com o domínio público `bucalones.vercel.app` (sem domínio próprio
por enquanto).

A última publicação de produção consta como "Pronto", mas o site público
retorna erro 500 de função (`FUNCTION_INVOCATION_FAILED`): a configuração
antiga mandava todas as rotas para o servidor Express como função, e ele
quebra em tempo de execução. A preparação feita neste projeto corrige isso:
as páginas passam a ser arquivos estáticos da pasta `dist` e só o contador
de seguidores roda como função (`api/social-stats.mjs`).

Nada foi publicado nesta preparação. As alterações estão só no PC; a Vercel
só enxerga depois de commit e push para o GitHub, com a sua aprovação.

## 1. Antes de enviar para o GitHub

No seu PC, confira se o site continua abrindo localmente:

```bash
npm run dev
```

Abra `http://localhost:3000/inicio` e `http://localhost:3000/perfil`.

Depois, quando aprovar, faça commit e push das alterações para a branch
`main` do repositório `jlucasbucalon/bucalones`. A Vercel publica sozinha a
partir do push.

## 2. Conferir no painel da Vercel

Em Settings > Build and Deployment do projeto `bucalones`, confira:

- Framework Preset: **Vite** (o aviso amarelo deve sumir com a nova
  configuração; se continuar, confira se não há override antigo).
- Root Directory: `./` (raiz do repositório).
- Install Command: `npm install`.
- Build Command: `npm run build`.
- Output Directory: `dist`.
- Node.js Version: 26.x está ok (o projeto pede Node >= 20.19).
- Região da função `iad1`: ok, não precisa mudar.

O arquivo `vercel.json` já declara essas escolhas, então o painel deve
seguir o arquivo. Se algum override do painel divergir, vale o que está
aqui em cima.

## 3. Variáveis de ambiente

Em Settings > Environment Variables. Hoje já estão cadastradas, em
Production e Preview: `RAPIDAPI_KEY` e `RAPIDAPI_HOST`.

Faltam cadastrar (só os nomes; os valores você cola direto no painel,
nunca no chat):

- `INSTAGRAM_URL` — endereço público do perfil do Instagram.
- `TIKTOK_URL` — endereço público do perfil do TikTok.
- `YOUTUBE_URL` — endereço público do canal do YouTube.
- `REFRESH_SECRET_TOKEN` — crie uma senha longa e aleatória; protege a
  atualização manual do contador.

Opcionais:

- `CACHE_STALE_HOURS` — de quantas em quantas horas o contador pode
  atualizar (padrão: 24).
- `SOCIAL_STATS_MONTHLY_REFRESH_LIMIT` — teto de atualizações por mês
  (padrão: 40).
- `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN` — cache
  permanente do contador. Sem isso, o contador usa memória da função +
  cache de CDN e volta ao cache empacotado em `cache/` quando a
  instância reinicia. Funciona sem custo; o Upstash só deixa o número
  guardado de forma permanente.

Cadastre as variáveis em Production (e Preview, se quiser testar antes).
Variável nova só vale para publicações feitas depois do cadastro: se
cadastrar depois do push, faça Redeploy.

## 4. Depois de publicar, testar

Abra e confira um por um:

- `https://bucalones.vercel.app/inicio` — a torre abre.
- `https://bucalones.vercel.app/perfil` — recarregar a página não dá 404.
- `https://bucalones.vercel.app/quadro`, `/livro`, `/jogo` e
  `/mercador` — abrem sem erro 500.
- `https://bucalones.vercel.app/api/social-stats` — responde um JSON com
  `followers` e `total`, sem erro 500.
- `https://bucalones.vercel.app/robots.txt` e
  `https://bucalones.vercel.app/sitemap.xml` — abrem como texto.
- Tema escuro na home e no perfil, e o contador aparecendo no topo.

Se algo der 500 de novo, abra Deployments > a publicação > Logs e veja a
mensagem da função `api/social-stats`.

## 5. Domínio próprio depois

Quando tiver um domínio:

1. Na Vercel: Settings > Domains, adicione o domínio e siga as
   instruções de DNS.
2. Troque `bucalones.vercel.app` pelo domínio final em:
   - `index.html` (canonical, `og:url`, `og:image`, `twitter:image`);
   - `robots.txt` e `public/robots.txt` (linha do Sitemap);
   - `public/sitemap.xml`.
3. Commit, push e confira o compartilhamento do link no WhatsApp/
   Instagram para ver se a imagem aparece.

## Como o contador se comporta publicado

- A resposta ganha cache de CDN de 1 hora, então a maioria das visitas
  nem chama a função.
- Atualizações simultâneas viram uma só (trava interna), para não gastar
  cota da RapidAPI à toa.
- Há um teto mensal de atualizações (padrão: 40). Ao atingir, o site
  continua mostrando o último número conhecido.
- Se a RapidAPI falhar, o site mostra o último cache conhecido em vez de
  quebrar.
