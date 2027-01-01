import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dominioPermitido, dominioAfiliadoPermitido, normalizarPreco, normalizarAvaliacao, extrairProduto } from '../scripts/atualizar-loja.mjs'

test('loja.json tem produtos válidos nas categorias', async () => {
  const dados = JSON.parse(await readFile(new URL('../constant/loja.json', import.meta.url), 'utf8'))
  const categorias = new Set(dados.categorias.map((c) => c.id))
  assert.ok(dados.produtos.length >= 12)
  for (const p of dados.produtos) {
    assert.ok(categorias.has(p.categoria), p.id)
    assert.ok(p.titulo && p.descricao && p.preco > 0, p.id)
    assert.ok(dominioPermitido(p.linkProduto), p.id)
    if (p.linkAfiliado) assert.ok(dominioAfiliadoPermitido(p.linkAfiliado) || dominioPermitido(p.linkAfiliado), p.id)
    assert.equal(p.afiliadoConfirmado, Boolean(p.linkAfiliado), p.id)
    if (p.avaliacao) assert.ok(p.avaliacao.nota > 0 && p.avaliacao.nota <= 5, p.id)
  }
})

test('script só aceita Mercado Livre e normaliza preço', () => {
  assert.equal(dominioPermitido('https://www.mercadolivre.com.br/x/p/MLB1'), true)
  assert.equal(dominioPermitido('https://mercadolivre.com.br.evil.example/x'), false)
  assert.equal(dominioPermitido('http://www.mercadolivre.com.br/x'), false)
  assert.equal(dominioPermitido('https://meli.la/abc'), false)
  assert.equal(dominioAfiliadoPermitido('https://meli.la/abc'), true)
  assert.equal(dominioAfiliadoPermitido('https://meli.la.evil.example/abc'), false)
  assert.equal(dominioAfiliadoPermitido('http://meli.la/abc'), false)
  assert.equal(normalizarPreco('R$ 1.234,56'), 1234.56)
  assert.equal(normalizarPreco('50.15'), 50.15)
  assert.equal(normalizarPreco(''), null)
})

test('card limita a descrição a 80 caracteres com reticências', async () => {
  const pagina = await readFile(new URL('../pages/shop.html', import.meta.url), 'utf8')
  assert.match(pagina, /LIMITE_DESCRICAO = 80/)
  assert.match(pagina, /limitarDescricao\(p\.descricao\)/)
})

test('seções são carrosséis com loop: 2 inteiros no desktop, 1 no celular', async () => {
  const pagina = await readFile(new URL('../pages/shop.html', import.meta.url), 'utf8')
  assert.match(pagina, /\.loja-secao \{ max-width: 760px;/)
  assert.match(pagina, /\.loja-card \{ flex: 0 0 40cqw; scroll-snap-align: start;/)
  assert.match(pagina, /scroll-padding-inline: calc\(10% - 9px\)/)
  assert.match(pagina, /@media \(max-width: 600px\)/)
  assert.match(pagina, /\.loja-card \{ flex-basis: 72cqw; scroll-snap-align: center; \}/)
  assert.match(pagina, /card\.offsetWidth \* 2/)
  assert.match(pagina, /data-carrossel/)
  assert.match(pagina, /data-anterior/)
  assert.match(pagina, /data-proximo/)
  assert.match(pagina, /scroll-snap-type: x mandatory/)
})

test('card não tem selo de categoria e botão é só Comprar', async () => {
  const pagina = await readFile(new URL('../pages/shop.html', import.meta.url), 'utf8')
  assert.doesNotMatch(pagina, /loja-card-categoria/)
  assert.match(pagina, /class="loja-comprar"[^>]*>Comprar<\/a>/)
  assert.doesNotMatch(pagina, /🛒/)
})

test('imagem do card é full-bleed e selo de oferta fica no canto superior', async () => {
  const pagina = await readFile(new URL('../pages/shop.html', import.meta.url), 'utf8')
  assert.match(pagina, /\.loja-card \{[^}]*padding: 0; overflow: hidden;/)
  assert.match(pagina, /\.loja-card-imagem \{[^}]*width: 100%; border: 0;[^}]*margin: 0;/)
  assert.match(pagina, /\.loja-card-imagem img \{[^}]*object-fit: cover; object-position: center;/)
  assert.match(pagina, /\.loja-selo-oferta \{ position: absolute; top: 0; right: 0;/)
  assert.match(pagina, /<span class="loja-selo-oferta">\$\{desconto\}% OFF<\/span>/)
  assert.match(pagina, /class="loja-card-conteudo"/)
})

test('extrai título, imagem, preço e avaliação real do HTML', () => {
  const html = `<meta property="og:title" content="Livro X">
    <meta property="og:image" content="https://img.example/x.jpg">
    <script type="application/ld+json">{"offers":{"price":"61.06","priceCurrency":"BRL"},"aggregateRating":{"ratingValue":"4.8","reviewCount":"123"}}</script>`
  const p = extrairProduto(html)
  assert.equal(p.titulo, 'Livro X')
  assert.equal(p.preco, 61.06)
  assert.deepEqual(p.avaliacao, { nota: 4.8, quantidade: 123 })
  assert.deepEqual(normalizarAvaliacao('4,7', '1.234'), { nota: 4.7, quantidade: 1234 })
  assert.equal(normalizarAvaliacao('6', '10'), null)
})

test('sem avaliação na página, não inventa nota', async () => {
  const p = extrairProduto('<meta property="og:title" content="Livro sem nota">')
  assert.equal(p.avaliacao, null)
  const pagina = await readFile(new URL('../pages/shop.html', import.meta.url), 'utf8')
  assert.match(pagina, /const nota = Number\(p\.avaliacao\?\.nota\)/)
  assert.match(pagina, /if \(!Number\.isFinite\(nota\) \|\| nota <= 0 \|\| nota > 5\) return ''/)
})
