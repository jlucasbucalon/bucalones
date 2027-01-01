#!/usr/bin/env node
// Atualiza constant/loja.json a partir dos links salvos.
// Refinamento do "Meu Gerador de Links" do Lucas: em vez de abrir um
// navegador para cada visita, este script roda manualmente, revisita
// cada link do Mercado Livre e atualiza título, imagem, preço, preço
// original, desconto, avaliação real e detalhes públicos do anúncio
// (marca, condição, disponibilidade, estoque, frete, vendedor,
// parcelas e características, quando a página expõe) no arquivo de
// dados. Categoria, descrição temática e link de afiliado são
// preservados. Campo que a página não expõe não é inventado.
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

// Link curto oficial gerado na conta de afiliado (meli.la). Só vale como
// linkAfiliado; linkProduto continua tendo que ser mercadolivre.com.br.
export function dominioAfiliadoPermitido(url) {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && u.hostname === 'meli.la'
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

export function normalizarAvaliacao(nota, quantidade) {
  const notaNumero = Number(String(nota ?? '').replace(',', '.'))
  if (!Number.isFinite(notaNumero) || notaNumero <= 0 || notaNumero > 5) return null
  const quantidadeNumero = Number(String(quantidade ?? '').replace(/[^\d]/g, ''))
  return {
    nota: Math.round(notaNumero * 10) / 10,
    ...(Number.isFinite(quantidadeNumero) && quantidadeNumero > 0
      ? { quantidade: Math.round(quantidadeNumero) } : {}),
  }
}

function decodificarHTML(texto) {
  return String(texto ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, numero) => String.fromCodePoint(Number(numero)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
}

function limparTexto(valor, limite = 300) {
  if (valor === null || valor === undefined) return ''
  const bruto = typeof valor === 'object'
    ? valor.name ?? valor.value ?? valor['@value'] ?? ''
    : valor
  return decodificarHTML(String(bruto).replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limite)
}

function textoDeValor(valor) {
  if (Array.isArray(valor)) {
    for (const item of valor) {
      const texto = textoDeValor(item)
      if (texto) return texto
    }
    return ''
  }
  return limparTexto(valor)
}

function normalizarCondicao(valor) {
  const texto = textoDeValor(valor)
  const chave = texto.split('/').at(-1).toLowerCase().replace(/[\s_-]/g, '')
  const mapa = {
    newcondition: 'Novo',
    new: 'Novo',
    usedcondition: 'Usado',
    used: 'Usado',
    refurbishedcondition: 'Recondicionado',
    refurbished: 'Recondicionado',
    damagedcondition: 'Com avarias',
  }
  return mapa[chave] || texto
}

function normalizarDisponibilidade(valor) {
  const texto = textoDeValor(valor)
  const chave = texto.split('/').at(-1).toLowerCase().replace(/[\s_-]/g, '')
  const mapa = {
    instock: 'Em estoque',
    outofstock: 'Fora de estoque',
    soldout: 'Esgotado',
    preorder: 'Pré-venda',
    presale: 'Pré-venda',
    limitedavailability: 'Disponibilidade limitada',
    discontinued: 'Descontinuado',
    instoreonly: 'Somente na loja física',
    onlineonly: 'Somente online',
  }
  return mapa[chave] || texto
}

function formatarValor(valor, moeda = 'BRL') {
  const numero = normalizarPreco(valor)
  if (!numero) return ''
  try {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: moeda || 'BRL' }).format(numero)
  } catch {
    return `R$ ${numero.toFixed(2).replace('.', ',')}`
  }
}

function extrairCaracteristicasHTML(html) {
  const caracteristicas = []
  const vistos = new Set()
  const adicionar = (nomeBruto, valorBruto) => {
    const nome = limparTexto(nomeBruto, 90)
    const valor = limparTexto(valorBruto, 240)
    const chave = nome.toLowerCase()
    if (!nome || !valor || vistos.has(chave) || caracteristicas.length >= 24) return
    vistos.add(chave)
    caracteristicas.push({ nome, valor })
  }
  for (const linha of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const celulas = [...linha[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)]
      .map((celula) => celula[1])
    if (celulas.length >= 2) adicionar(celulas[0], celulas.slice(1).join(' '))
  }
  if (!caracteristicas.length) {
    for (const par of html.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/gi)) {
      adicionar(par[1], par[2])
    }
  }
  return caracteristicas
}

function textoVisivel(html) {
  return limparTexto(
    html
      .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[\s\S]*?<\/style>/gi, ' '),
    200000,
  )
}

function meta(html, propriedade) {
  const padroes = [
    new RegExp(`<meta[^>]+property=["']${propriedade}["'][^>]+content=["']([^"']+)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${propriedade}["']`, 'i'),
  ]
  for (const p of padroes) { const m = html.match(p); if (m) return decodificarHTML(m[1]) }
  return ''
}

export function extrairProduto(html) {
  let preco = normalizarPreco(meta(html, 'product:price:amount') || meta(html, 'og:price:amount'))
  let precoOriginal = normalizarPreco(meta(html, 'product:original_price:amount'))
  let moeda = meta(html, 'product:price:currency') || 'BRL'
  let avaliacao = normalizarAvaliacao(
    meta(html, 'product:rating') || meta(html, 'og:rating'),
    meta(html, 'product:rating:count') || meta(html, 'og:rating:count'),
  )
  const detalhes = {}
  const definirDetalhe = (campo, valor) => {
    const texto = limparTexto(valor)
    if (texto && !detalhes[campo]) detalhes[campo] = texto
  }
  definirDetalhe('marca', meta(html, 'product:brand') || meta(html, 'og:brand'))
  definirDetalhe('condicao', normalizarCondicao(meta(html, 'product:condition')))
  definirDetalhe('disponibilidade', normalizarDisponibilidade(meta(html, 'product:availability')))
  definirDetalhe('codigo', meta(html, 'product:retailer_item_id') || meta(html, 'product:item_id'))

  const caracteristicas = []
  const caracteristicasVistas = new Set()
  const adicionarCaracteristica = (nomeBruto, valorBruto) => {
    const nome = limparTexto(nomeBruto, 90)
    const valor = limparTexto(valorBruto, 240)
    const chave = nome.toLowerCase()
    if (!nome || !valor || caracteristicasVistas.has(chave) || caracteristicas.length >= 24) return
    caracteristicasVistas.add(chave)
    caracteristicas.push({ nome, valor })
  }

  for (const bloco of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const fila = [JSON.parse(bloco[1])]
      while (fila.length) {
        const no = fila.shift()
        if (!no || typeof no !== 'object') continue

        definirDetalhe('marca', textoDeValor(no.brand))
        definirDetalhe('modelo', textoDeValor(no.model))
        definirDetalhe('condicao', normalizarCondicao(no.itemCondition))
        definirDetalhe('cor', textoDeValor(no.color))
        definirDetalhe('material', textoDeValor(no.material))
        definirDetalhe('tamanho', textoDeValor(no.size))
        definirDetalhe('codigo', textoDeValor(no.sku || no.mpn || no.gtin13 || no.gtin || no.productID))

        const propriedades = Array.isArray(no.additionalProperty)
          ? no.additionalProperty
          : no.additionalProperty ? [no.additionalProperty] : []
        for (const propriedade of propriedades) {
          adicionarCaracteristica(propriedade?.name, propriedade?.value)
        }

        const ofertas = Array.isArray(no.offers) ? no.offers : no.offers ? [no.offers] : []
        for (const oferta of ofertas) {
          if (!preco && oferta?.price) preco = normalizarPreco(oferta.price)
          if (!precoOriginal) precoOriginal = normalizarPreco(oferta?.originalPrice || oferta?.highPrice)
          if (oferta?.priceCurrency) moeda = oferta.priceCurrency
          definirDetalhe('condicao', normalizarCondicao(oferta?.itemCondition))
          definirDetalhe('disponibilidade', normalizarDisponibilidade(oferta?.availability))
          definirDetalhe('vendedor', textoDeValor(oferta?.seller))

          const estoqueBruto = oferta?.inventoryLevel?.value ?? oferta?.inventoryLevel
          const estoque = Number(String(estoqueBruto ?? '').replace(/[^\d]/g, ''))
          if (Number.isFinite(estoque) && estoque > 0) {
            definirDetalhe('estoque', estoque === 1 ? '1 disponível' : `${estoque} disponíveis`)
          }

          const entregas = Array.isArray(oferta?.shippingDetails)
            ? oferta.shippingDetails
            : oferta?.shippingDetails ? [oferta.shippingDetails] : []
          for (const entrega of entregas) {
            const taxa = entrega?.shippingRate
            const valorFrete = taxa?.value ?? taxa?.price
            let frete = ''
            if (Number(valorFrete) === 0 && valorFrete !== null && valorFrete !== undefined && valorFrete !== '') {
              frete = 'Frete grátis'
            } else if (valorFrete) {
              frete = formatarValor(valorFrete, taxa?.currency || moeda)
            }
            const transito = entrega?.deliveryTime?.transitTime
            const minimo = Number(transito?.minValue)
            const maximo = Number(transito?.maxValue)
            if (Number.isFinite(minimo) && Number.isFinite(maximo) && maximo > 0) {
              const prazo = minimo === maximo
                ? `${maximo} ${maximo === 1 ? 'dia' : 'dias'}`
                : `${minimo} a ${maximo} dias`
              frete = frete ? `${frete} · prazo estimado de ${prazo}` : `Prazo estimado de ${prazo}`
            }
            definirDetalhe('frete', frete)
          }

          const especificacoesPreco = Array.isArray(oferta?.priceSpecification)
            ? oferta.priceSpecification
            : oferta?.priceSpecification ? [oferta.priceSpecification] : []
          for (const especificacao of especificacoesPreco) {
            const parcelas = Number(especificacao?.billingIncrement || especificacao?.billingDuration)
            const valorParcela = especificacao?.price
            if (parcelas > 1 && valorParcela) {
              definirDetalhe('parcelas', `${parcelas}x de ${formatarValor(valorParcela, especificacao?.priceCurrency || moeda)}`)
            }
          }
        }

        if (!avaliacao) {
          const agregadas = Array.isArray(no.aggregateRating) ? no.aggregateRating : [no.aggregateRating]
          for (const agregada of agregadas) {
            avaliacao = normalizarAvaliacao(
              agregada?.ratingValue,
              agregada?.ratingCount ?? agregada?.reviewCount,
            )
            if (avaliacao) break
          }
        }
        fila.push(...Object.values(no).filter((v) => v && typeof v === 'object'))
      }
    } catch { /* bloco inválido: segue para o próximo */ }
  }

  for (const item of extrairCaracteristicasHTML(html)) {
    adicionarCaracteristica(item.nome, item.valor)
  }
  if (caracteristicas.length) detalhes.caracteristicas = caracteristicas
  const caracteristica = (nomes) => caracteristicas.find((item) =>
    nomes.includes(item.nome.toLowerCase()))?.valor
  definirDetalhe('marca', caracteristica(['marca', 'brand']))
  definirDetalhe('modelo', caracteristica(['modelo', 'model']))
  definirDetalhe('condicao', normalizarCondicao(caracteristica(['condição', 'condicao', 'condition'])))
  definirDetalhe('cor', caracteristica(['cor', 'color']))
  definirDetalhe('material', caracteristica(['material']))
  definirDetalhe('tamanho', caracteristica(['tamanho', 'size']))

  if (!preco) {
    const fracao = html.match(/andes-money-amount__fraction[^>]*>([\d.]+)</)?.[1]
    const centavos = html.match(/andes-money-amount__cents[^>]*>(\d+)</)?.[1]
    if (fracao) preco = normalizarPreco(centavos ? `${fracao},${centavos}` : fracao)
  }
  if (!avaliacao) {
    // Reserva para páginas sem JSON-LD: nota visível do bloco de
    // avaliações do produto e quantidade ao lado dela.
    const notaVisivel = html.match(/ui-pdp-review__rating[^>]*>\s*([\d]+[,.][\d]+|[\d]+)\s*</i)?.[1]
      || html.match(/aria-label=["'][^"']*?([\d]+[,.][\d]+|[\d]+)\s+de\s+5[^"']*["']/i)?.[1]
    const quantidadeVisivel = html.match(/ui-pdp-review__amount[^>]*>\s*\(?\s*([\d.]+)\s*\)?\s*</i)?.[1]
    avaliacao = normalizarAvaliacao(notaVisivel, quantidadeVisivel)
  }

  const visivel = textoVisivel(html)
  if (!detalhes.parcelas) {
    const parcela = visivel.match(/(?:em\s+)?(\d{1,2})x\s+(?:de\s+)?R\$\s*([\d.]+,\d{2})(\s+sem juros)?/i)
      || visivel.match(/(\d{1,2})\s+parcelas?\s+de\s+R\$\s*([\d.]+,\d{2})(\s+sem juros)?/i)
    if (parcela) definirDetalhe('parcelas', `${parcela[1]}x de R$ ${parcela[2]}${parcela[3] ? ' sem juros' : ''}`)
  }
  if (!detalhes.estoque) {
    const estoque = visivel.match(/\b(estoque disponível|último disponível|apenas \d+ disponíveis|\+?\d+ disponíveis)\b/i)?.[1]
    if (estoque) definirDetalhe('estoque', estoque)
  }
  if (!detalhes.frete) {
    const frete = visivel.match(/\b(frete grátis|chega grátis (?:hoje|amanhã))\b/i)?.[1]
    if (frete) definirDetalhe('frete', frete)
  }
  if (!detalhes.vendedor) {
    const vendedor = html.match(/ui-pdp-seller__link-trigger[^>]*>([\s\S]*?)<\//i)?.[1]
      || visivel.match(/\bvendido por\s+([^|•]{2,80}?)(?=\s+(?:\d|frete|estoque|avaliações|mercadoLíder)|$)/i)?.[1]
    if (vendedor) definirDetalhe('vendedor', vendedor)
  }
  if (!detalhes.disponibilidade && /produto indisponível|sem estoque/i.test(visivel)) {
    definirDetalhe('disponibilidade', 'Fora de estoque')
  }

  const descricaoAnuncio = limparTexto(meta(html, 'og:description'), 1200)
  if (descricaoAnuncio) detalhes.descricaoAnuncio = descricaoAnuncio

  return {
    titulo: limparTexto(meta(html, 'og:title')),
    imagem: meta(html, 'og:image'),
    descricaoLoja: descricaoAnuncio,
    preco, precoOriginal: precoOriginal && preco && precoOriginal > preco ? precoOriginal : null,
    moeda, avaliacao,
    detalhes: Object.keys(detalhes).length ? detalhes : null,
  }
}

async function buscar(url) {
  if (!dominioPermitido(url) && !dominioAfiliadoPermitido(url)) throw new Error(`domínio não permitido: ${url}`)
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
    if (linkAfiliado && !dominioAfiliadoPermitido(linkAfiliado) && !dominioPermitido(linkAfiliado)) {
      throw new Error(`link de afiliado com domínio não permitido: ${linkAfiliado}`)
    }
    const achado = await buscar(url)
    const id = (achado.titulo || 'produto').toLowerCase().normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
    dados.produtos.push({
      id, titulo: achado.titulo || 'Produto sem título', categoria,
      descricao: '', preco: achado.preco, precoOriginal: achado.precoOriginal,
      ...(achado.avaliacao ? { avaliacao: achado.avaliacao } : {}),
      ...(achado.detalhes ? { detalhes: achado.detalhes } : {}),
      moeda: achado.moeda, imagem: achado.imagem, linkProduto: url,
      linkAfiliado, afiliadoConfirmado: Boolean(linkAfiliado),
    })
    console.log(`adicionado: ${achado.titulo} (${categoria}) — escreva a descrição temática em constant/loja.json`)
  } else {
    for (const produto of dados.produtos) {
      try {
        const achado = await buscar(produto.linkAfiliado || produto.linkProduto)
        const antes = JSON.stringify([produto.titulo, produto.imagem, produto.preco, produto.precoOriginal, produto.avaliacao, produto.detalhes])
        if (achado.titulo) produto.titulo = achado.titulo
        if (achado.imagem) produto.imagem = achado.imagem
        if (achado.preco) produto.preco = achado.preco
        produto.precoOriginal = achado.precoOriginal
        if (achado.avaliacao) produto.avaliacao = achado.avaliacao
        else delete produto.avaliacao
        if (achado.detalhes) {
          produto.detalhes = { ...(produto.detalhes || {}), ...achado.detalhes }
        }
        if (achado.moeda) produto.moeda = achado.moeda
        const depois = JSON.stringify([produto.titulo, produto.imagem, produto.preco, produto.precoOriginal, produto.avaliacao, produto.detalhes])
        const nota = produto.avaliacao ? ` — avaliação ${produto.avaliacao.nota}` : ' — sem avaliação capturada'
        const totalDetalhes = produto.detalhes ? Object.keys(produto.detalhes).length : 0
        console.log(`${antes === depois ? 'sem mudança' : 'atualizado'}: ${produto.id} — R$ ${produto.preco}${nota} — ${totalDetalhes} detalhes`)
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
