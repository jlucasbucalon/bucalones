import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dominioPermitido, normalizarPreco, extrairProduto } from '../scripts/atualizar-loja.mjs'

test('loja.json tem produtos válidos nas categorias', async () => {
  const dados = JSON.parse(await readFile(new URL('../constant/loja.json', import.meta.url), 'utf8'))
  const categorias = new Set(dados.categorias.map((c) => c.id))
  assert.ok(dados.produtos.length >= 12)
  for (const p of dados.produtos) {
    assert.ok(categorias.has(p.categoria), p.id)
    assert.ok(p.titulo && p.descricao && p.preco > 0, p.id)
    assert.ok(dominioPermitido(p.linkProduto), p.id)
    if (p.linkAfiliado) assert.ok(dominioPermitido(p.linkAfiliado), p.id)
  }
})

test('script só aceita Mercado Livre e normaliza preço', () => {
  assert.equal(dominioPermitido('https://www.mercadolivre.com.br/x/p/MLB1'), true)
  assert.equal(dominioPermitido('https://mercadolivre.com.br.evil.example/x'), false)
  assert.equal(dominioPermitido('http://www.mercadolivre.com.br/x'), false)
  assert.equal(normalizarPreco('R$ 1.234,56'), 1234.56)
  assert.equal(normalizarPreco('50.15'), 50.15)
  assert.equal(normalizarPreco(''), null)
})

test('card limita a descrição a 80 caracteres com reticências', async () => {
  const pagina = await readFile(new URL('../pages/shop.html', import.meta.url), 'utf8')
  assert.match(pagina, /LIMITE_DESCRICAO = 80/)
  assert.match(pagina, /limitarDescricao\(p\.descricao\)/)
})

test('seções são carrosséis com loop: 2 visíveis no desktop, 1 no celular', async () => {
  const pagina = await readFile(new URL('../pages/shop.html', import.meta.url), 'utf8')
  assert.match(pagina, /\.loja-card \{ flex: 0 0 42cqw/)
  assert.match(pagina, /\.loja-card \{ flex-basis: 72cqw/)
  assert.match(pagina, /data-carrossel/)
  assert.match(pagina, /data-anterior/)
  assert.match(pagina, /data-proximo/)
  assert.match(pagina, /scroll-snap-type: x mandatory/)
})

test('extrai título, imagem e preço do HTML', () => {
  const html = `<meta property="og:title" content="Livro X">
    <meta property="og:image" content="https://img.example/x.jpg">
    <script type="application/ld+json">{"offers":{"price":"61.06","priceCurrency":"BRL"}}</script>`
  const p = extrairProduto(html)
  assert.equal(p.titulo, 'Livro X')
  assert.equal(p.preco, 61.06)
})
