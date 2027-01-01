#!/usr/bin/env node
// Atualiza constant/loja.json a partir dos links salvos.
// Refinamento do "Meu Gerador de Links" do Lucas: em vez de abrir um
// navegador para cada visita, este script roda manualmente, revisita
// cada link do Mercado Livre e atualiza título, imagem, preço, preço
// original e desconto no arquivo de dados. Categoria, descrição
// temática e link de afiliado são preservados.
//
// Como rodar (na raiz do projeto, Node 20+):
//   node scripts/atualizar-loja.mjs            -> atualiza todos
//   node scripts/atualizar-loja.mjs --dry-run  -> só mostra o que mudaria
//   node scripts/atualizar-loja.mjs --add <url> <categoria> [linkAfiliado]
//        -> adiciona um produto novo a partir do link (cole o link de
//           afiliado gerado na sua conta para a comissão valer)
//
// Sem senha, sem token, sem login: só lê a página pública do produto.

import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const arquivo = path.join(raiz, 'constant', 'loja.json')

export function dominioPermitido(url) {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' &&
      (u.hostname === 'mercadolivre.com.br' || u.hostname.endsWith('.mercadolivre.com.br'))
  } catch { return false }
}

export function normalizarPreco(valor) {
  if (typeof valor !== 'string' && typeof valor !== 'number') return null
  let limpo = String(valor).replace(/[^\d.,]/g, '').trim()
  if (!limpo) return null
  const virgula = limpo.includes(','), ponto = limpo.includes('.')
  if (virgula && ponto) {
    const decimal = limpo.lastIndexOf(',') > limpo.lastIndexOf('.') ? ',' : '.'
    limpo = limpo.split(decimal === ',' ? '.' : ',').join('').replace(decimal, '.')
  } else if (virgula) {
    const partes = limpo.split(',')
    limpo = partes.slice(0, -1).join('') + '.' + partes.at(-1)
  } else if (ponto) {
    const partes = limpo.split('.')
    limpo = partes.length > 2 || partes.at(-1).length === 3
      ? partes.join('') : partes[0] + '.' + partes[1]
    if (partes.length > 2) limpo = partes.slice(0, -1).join('') + '.' + partes.at(-1)
  }
  const numero = Number(limpo)
  return Number.isFinite(numero) && numero > 0 ? numero : null
}

function meta(html, propriedade) {
  const padroes = [
    new RegExp(`<meta[^>]+property=["']${propriedade}["'][^>]+content=["']([^"']+)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${propriedade}["']`, 'i'),
  ]
  for (const p of padroes) { const m = html.match(p); if (m) return m[1] }
  return ''
}

export function extrairProduto(html) {
  let preco = normalizarPreco(meta(html, 'product:price:amount') || meta(html, 'og:price:amount'))
  let precoOriginal = normalizarPreco(meta(html, 'product:original_price:amount'))
  let moeda = meta(html, 'product:price:currency') || 'BRL'
  for (const bloco of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const fila = [JSON.parse(bloco[1])]
      while (fila.length) {
        const no = fila.shift()
        if (!no || typeof no !== 'object') continue
        const ofertas = Array.isArray(no.offers) ? no.offers : no.offers ? [no.offers] : []
        for (const oferta of ofertas) {
          if (!preco && oferta?.price) preco = normalizarPreco(oferta.price)
          if (!precoOriginal) precoOriginal = normalizarPreco(oferta?.originalPrice || oferta?.highPrice)
          if (oferta?.priceCurrency) moeda = oferta.priceCurrency
        }
        fila.push(...Object.values(no).filter((v) => v && typeof v === 'object'))
      }
    } catch { /* bloco inválido: segue para o próximo */ }
  }
  if (!preco) {
    const fracao = html.match(/andes-money-amount__fraction[^>]*>([\d.]+)</)?.[1]
    const centavos = html.match(/andes-money-amount__cents[^>]*>(\d+)</)?.[1]
    if (fracao) preco = normalizarPreco(centavos ? `${fracao},${centavos}` : fracao)
  }
  return {
    titulo: meta(html, 'og:title'),
    imagem: meta(html, 'og:image'),
    descricaoLoja: meta(html, 'og:description'),
    preco, precoOriginal: precoOriginal && preco && precoOriginal > preco ? precoOriginal : null,
    moeda,
  }
}

async function buscar(url) {
  if (!dominioPermitido(url)) throw new Error(`domínio não permitido: ${url}`)
  const resposta = await fetch(url, {
    redirect: 'follow',
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; BucalonesLoja/1.0)', 'accept-language': 'pt-BR' },
    signal: AbortSignal.timeout(30000),
  })
  if (!dominioPermitido(resposta.url)) throw new Error(`redirecionou para fora do Mercado Livre: ${resposta.url}`)
  if (!resposta.ok) throw new Error(`HTTP ${resposta.status} em ${url}`)
  return extrairProduto(await resposta.text())
}

async function principal() {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const dados = JSON.parse(await readFile(arquivo, 'utf8'))

  if (args[0] === '--add') {
    const [, url, categoria, linkAfiliado = ''] = args
    if (!url || !categoria) throw new Error('uso: --add <url> <categoria> [linkAfiliado]')
    if (!dados.categorias.some((c) => c.id === categoria)) {
      throw new Error(`categoria desconhecida: ${categoria} (existem: ${dados.categorias.map((c) => c.id).join(', ')})`)
    }
    const achado = await buscar(url)
    const id = (achado.titulo || 'produto').toLowerCase().normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
    dados.produtos.push({
      id, titulo: achado.titulo || 'Produto sem título', categoria,
      descricao: '', preco: achado.preco, precoOriginal: achado.precoOriginal,
      moeda: achado.moeda, imagem: achado.imagem, linkProduto: url,
      linkAfiliado, afiliadoConfirmado: Boolean(linkAfiliado),
    })
    console.log(`adicionado: ${achado.titulo} (${categoria}) — escreva a descrição temática em constant/loja.json`)
  } else {
    for (const produto of dados.produtos) {
      try {
        const achado = await buscar(produto.linkAfiliado || produto.linkProduto)
        const antes = JSON.stringify([produto.titulo, produto.imagem, produto.preco, produto.precoOriginal])
        if (achado.titulo) produto.titulo = achado.titulo
        if (achado.imagem) produto.imagem = achado.imagem
        if (achado.preco) produto.preco = achado.preco
        produto.precoOriginal = achado.precoOriginal
        if (achado.moeda) produto.moeda = achado.moeda
        const depois = JSON.stringify([produto.titulo, produto.imagem, produto.preco, produto.precoOriginal])
        console.log(`${antes === depois ? 'sem mudança' : 'atualizado'}: ${produto.id} — R$ ${produto.preco}`)
      } catch (erro) {
        console.warn(`não atualizou ${produto.id}: ${erro.message} (mantidos os dados salvos)`)
      }
    }
  }

  dados.atualizadoEm = new Date().toISOString().slice(0, 10)
  if (dryRun) { console.log('--dry-run: nada foi gravado'); return }
  await writeFile(arquivo, JSON.stringify(dados, null, 2) + '\n')
  console.log(`gravado em constant/loja.json (${dados.produtos.length} produtos)`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  principal().catch((erro) => { console.error(erro.message); process.exit(1) })
}
