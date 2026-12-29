// --------------------------------------------------
// PUBLICAR BESTIÁRIO (função da Vercel) — autossuficiente
//
// POST /api/publicar-bestiario
//   header: x-portal-secret: <PORTAL_SECRET>
//   corpo:  { bestas: [{ nome, descricao, imagemBase64, extensao }] }
//
// Recebe as bestas do Portal (app Meu Universo) e commita no repo
// jlucasbucalon/bucalones (branch main), num commit só:
//   constant/bestiario/<slug>.<ext>   (a imagem de cada besta)
//   constant/bestiario.json           (nome, descricao, imagem)
// A Vercel republica sozinha a partir do commit, e a página /livro
// lê o JSON para montar as folhas do bestiário.
//
// Sem imports externos de propósito (mesmo padrão de
// api/social-stats.mjs): só fetch nativo e módulos do Node.
// Qualquer falha responde JSON { ok:false, erro } — nunca texto puro.
//
// Variáveis de ambiente necessárias na Vercel:
//   PORTAL_SECRET  senha que o Portal envia no header
//   GITHUB_TOKEN   chave do GitHub com escrita só neste repo
// --------------------------------------------------

import { timingSafeEqual } from 'node:crypto'

const REPO = 'jlucasbucalon/bucalones'
const BRANCH = 'main'
const MAX_BESTAS = 50
// ~3 MB por imagem: em base64 vira ~4 MB, dentro do limite de
// corpo de requisição da Vercel (4,5 MB).
const MAX_IMAGEM_BYTES = 3 * 1024 * 1024
const MAX_CORPO_BYTES = 4.4 * 1024 * 1024
const EXTENSOES = new Set(['webp', 'png', 'jpg', 'jpeg'])

function enviarJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, X-Portal-Secret'
  )
  res.end(JSON.stringify(payload))
}

function segredoConfere(recebido, esperado) {
  if (typeof recebido !== 'string' || !recebido || !esperado) return false
  const a = Buffer.from(recebido)
  const b = Buffer.from(esperado)
  return a.length === b.length && timingSafeEqual(a, b)
}

async function lerCorpo(req) {
  if (req.body && typeof req.body === 'object') return req.body
  if (typeof req.body === 'string' && req.body) {
    return JSON.parse(req.body)
  }
  const partes = []
  let total = 0
  for await (const parte of req) {
    total += parte.length
    if (total > MAX_CORPO_BYTES) {
      throw new Error('corpo muito grande')
    }
    partes.push(parte)
  }
  const texto = Buffer.concat(partes).toString('utf8')
  return texto ? JSON.parse(texto) : null
}

function slugSeguro(nome, indice, usados) {
  const base =
    nome
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60)
      .replace(/-+$/g, '') || `besta-${indice + 1}`
  let slug = base
  let contador = 2
  while (usados.has(slug)) {
    slug = `${base}-${contador}`
    contador += 1
  }
  usados.add(slug)
  return slug
}

function assinaturaConfere(bytes, extensao) {
  if (extensao === 'png') {
    return (
      bytes.length > 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    )
  }
  if (extensao === 'jpg' || extensao === 'jpeg') {
    return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8
  }
  // webp: "RIFF" .... "WEBP"
  return (
    bytes.length > 12 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP'
  )
}

function validarBestas(entrada) {
  if (!Array.isArray(entrada) || entrada.length === 0) {
    throw new Error('Envie ao menos uma besta em "bestas".')
  }
  if (entrada.length > MAX_BESTAS) {
    throw new Error(`No máximo ${MAX_BESTAS} bestas por publicação.`)
  }
  const usados = new Set()
  return entrada.map((besta, indice) => {
    const nome =
      besta && typeof besta.nome === 'string' ? besta.nome.trim() : ''
    const descricao =
      besta && typeof besta.descricao === 'string'
        ? besta.descricao.trim()
        : ''
    const extensao =
      besta && typeof besta.extensao === 'string'
        ? besta.extensao.toLowerCase().replace(/^\./, '')
        : ''
    const imagemBase64 =
      besta && typeof besta.imagemBase64 === 'string'
        ? besta.imagemBase64.replace(/^data:[^;]+;base64,/, '').trim()
        : ''

    if (!nome || nome.length > 120) {
      throw new Error(`Besta ${indice + 1}: nome vazio ou longo demais.`)
    }
    if (!descricao || descricao.length > 5000) {
      throw new Error(
        `Besta "${nome}": descrição vazia ou longa demais.`
      )
    }
    if (!EXTENSOES.has(extensao)) {
      throw new Error(
        `Besta "${nome}": imagem precisa ser webp, png ou jpg.`
      )
    }
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(imagemBase64)) {
      throw new Error(`Besta "${nome}": imagem inválida.`)
    }
    const bytes = Buffer.from(imagemBase64, 'base64')
    if (!bytes.length || bytes.length > MAX_IMAGEM_BYTES) {
      throw new Error(
        `Besta "${nome}": imagem vazia ou maior que 3 MB.`
      )
    }
    if (!assinaturaConfere(bytes, extensao)) {
      throw new Error(
        `Besta "${nome}": o arquivo não é uma imagem ${extensao}.`
      )
    }
    const slug = slugSeguro(nome, indice, usados)
    return {
      nome,
      descricao,
      extensao,
      imagemBase64: bytes.toString('base64'),
      caminho: `constant/bestiario/${slug}.${extensao}`,
      imagem: `/constant/bestiario/${slug}.${extensao}`,
    }
  })
}

async function github(token, metodo, caminho, corpo) {
  const resposta = await fetch(`https://api.github.com${caminho}`, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
      'User-Agent': 'bucalones-portal',
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  })
  const dados = await resposta.json().catch(() => null)
  if (!resposta.ok) {
    throw new Error(
      `GitHub respondeu ${resposta.status}` +
        (dados && dados.message ? `: ${dados.message}` : '')
    )
  }
  return dados
}

async function commitar(token, bestas) {
  const ref = await github(
    token,
    'GET',
    `/repos/${REPO}/git/ref/heads/${BRANCH}`
  )
  const headSha = ref.object.sha
  const commitAtual = await github(
    token,
    'GET',
    `/repos/${REPO}/git/commits/${headSha}`
  )

  const arquivos = []
  for (const besta of bestas) {
    const blob = await github(token, 'POST', `/repos/${REPO}/git/blobs`, {
      content: besta.imagemBase64,
      encoding: 'base64',
    })
    arquivos.push({
      path: besta.caminho,
      mode: '100644',
      type: 'blob',
      sha: blob.sha,
    })
  }

  const indice = bestas.map((besta) => ({
    nome: besta.nome,
    descricao: besta.descricao,
    imagem: besta.imagem,
  }))
  const blobJson = await github(
    token,
    'POST',
    `/repos/${REPO}/git/blobs`,
    {
      content: Buffer.from(
        JSON.stringify(indice, null, 2) + '\n',
        'utf8'
      ).toString('base64'),
      encoding: 'base64',
    }
  )
  arquivos.push({
    path: 'constant/bestiario.json',
    mode: '100644',
    type: 'blob',
    sha: blobJson.sha,
  })

  const arvore = await github(token, 'POST', `/repos/${REPO}/git/trees`, {
    base_tree: commitAtual.tree.sha,
    tree: arquivos,
  })
  const nomes = bestas.map((besta) => besta.nome).join(', ')
  const commit = await github(
    token,
    'POST',
    `/repos/${REPO}/git/commits`,
    {
      message:
        bestas.length === 1
          ? `Publica besta no bestiário: ${nomes}`
          : `Publica ${bestas.length} bestas no bestiário: ${nomes}`,
      tree: arvore.sha,
      parents: [headSha],
    }
  )
  await github(token, 'PATCH', `/repos/${REPO}/git/refs/heads/${BRANCH}`, {
    sha: commit.sha,
    force: false,
  })
  return commit.sha
}

export default async function publicarBestiario(req, res) {
  try {
    if (req.method === 'OPTIONS') {
      return enviarJson(res, 200, { ok: true })
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST, OPTIONS')
      return enviarJson(res, 405, {
        ok: false,
        erro: 'Use POST para publicar o bestiário.',
      })
    }

    const segredo = process.env.PORTAL_SECRET
    if (!segredo) {
      return enviarJson(res, 503, {
        ok: false,
        erro: 'Falta cadastrar PORTAL_SECRET na Vercel.',
      })
    }
    if (!segredoConfere(req.headers?.['x-portal-secret'], segredo)) {
      return enviarJson(res, 401, {
        ok: false,
        erro: 'Senha do Portal incorreta.',
      })
    }

    const token = process.env.GITHUB_TOKEN
    if (!token) {
      return enviarJson(res, 503, {
        ok: false,
        erro: 'Falta a chave do GitHub (GITHUB_TOKEN) na Vercel.',
      })
    }

    let corpo
    try {
      corpo = await lerCorpo(req)
    } catch {
      return enviarJson(res, 400, {
        ok: false,
        erro: 'Corpo da requisição inválido ou grande demais.',
      })
    }

    let bestas
    try {
      bestas = validarBestas(corpo && corpo.bestas)
    } catch (erro) {
      return enviarJson(res, 400, {
        ok: false,
        erro: erro instanceof Error ? erro.message : 'Dados inválidos.',
      })
    }

    const commit = await commitar(token, bestas)
    return enviarJson(res, 200, {
      ok: true,
      commit,
      bestas: bestas.map((besta) => ({
        nome: besta.nome,
        imagem: besta.imagem,
      })),
    })
  } catch (erro) {
    console.error(
      `[publicar-bestiario] ${
        erro instanceof Error ? erro.message : 'erro desconhecido'
      }`
    )
    return enviarJson(res, 502, {
      ok: false,
      erro:
        erro instanceof Error
          ? erro.message
          : 'Não foi possível publicar agora.',
    })
  }
}
