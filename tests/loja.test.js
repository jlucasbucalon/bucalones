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

test('card não tem selo de categoria e botão é só COMPRAR', async () => {
  const pagina = await readFile(new URL('../pages/shop.html', import.meta.url), 'utf8')
  assert.doesNotMatch(pagina, /loja-card-categoria/)
  assert.match(pagina, /class="loja-comprar"[^>]*>COMPRAR<\/a>/)
  assert.doesNotMatch(pagina, /🛒/)
  // Seletor reforçado para vencer a regra global :root a, que pintava
  // o texto de preto sobre o botão preto no modo claro.
  assert.match(pagina, /\.loja-pagina a\.loja-comprar \{[^}]*border-radius: 10px;[^}]*text-transform: uppercase;[^}]*background: var\(--color-theme\); color: #ffffff;/)
  assert.match(pagina, /html\[data-theme='dark'\] \.loja-pagina a\.loja-comprar \{ color: #000000; \}/)
})

test('busca tem versão desktop e botão Procurar com popup até tablet', async () => {
  const pagina = await readFile(new URL('../pages/shop.html', import.meta.url), 'utf8')
  assert.match(pagina, /class="loja-ferramentas-desktop"/)
  assert.match(pagina, /class="loja-busca-icone"/)
  assert.match(pagina, /id="lojaProcurar"[^>]*>[\s\S]*?<span>Procurar<\/span>/)
  assert.match(pagina, /<dialog class="loja-popup loja-busca-popup" id="lojaBuscaPopup"/)
  assert.match(pagina, /id="lojaBuscaPopupCampo"/)
  assert.match(pagina, /id="lojaFiltrosPopup"/)
  assert.match(pagina, /@media \(max-width: 1024px\) \{[\s\S]*?\.loja-ferramentas-desktop \{ display: none; \}[\s\S]*?\.loja-procurar \{[^}]*display: inline-flex;/)
  assert.match(pagina, /sincronizarBusca\(buscaPopupEl, buscaEl\)/)
  assert.doesNotMatch(pagina, /itens na banca|loja-resultado|lojaResultado/)
})

test('carrossel sem embaçado e com linha nas bordas laterais', async () => {
  const pagina = await readFile(new URL('../pages/shop.html', import.meta.url), 'utf8')
  assert.doesNotMatch(pagina, /mask-image/)
  assert.match(pagina, /\.loja-carrossel \{[^}]*border-left: 2px solid var\(--color-theme\); border-right: 2px solid var\(--color-theme\);/)
})

test('card compacto: título 1 linha, descrição 2 linhas e fontes maiores', async () => {
  const pagina = await readFile(new URL('../pages/shop.html', import.meta.url), 'utf8')
  assert.match(pagina, /\.loja-selo-oferta \{[^}]*font-size: 1\.15rem;/)
  assert.match(pagina, /\.loja-card h3 \{[^}]*font-size: 1\.32rem;[^}]*white-space: nowrap; overflow: hidden; text-overflow: ellipsis;/)
  assert.match(pagina, /\.loja-card-descricao \{[^}]*font-size: 1\.08rem;[^}]*-webkit-line-clamp: 2; line-clamp: 2; overflow: hidden;/)
  assert.match(pagina, /\.loja-preco \{[^}]*font-size: 2\.3rem;/)
  assert.match(pagina, /\.loja-preco-antigo \{[^}]*font-size: 1\.08rem;/)
  assert.match(pagina, /\.loja-card-imagem \{[^}]*aspect-ratio: 1\.12;/)
  assert.match(pagina, /<p class="loja-card-descricao"[^>]*>[\s\S]*?\$\{avaliacaoHTML\(p\)\}[\s\S]*?\$\{precosHTML\(p\)\}/)
  assert.match(pagina, /<span class="loja-preco">[\s\S]*?<span class="loja-preco-antigo">/)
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

test('sem avaliação na página, não inventa nota e estrelas ficam contornadas', async () => {
  const p = extrairProduto('<meta property="og:title" content="Livro sem nota">')
  assert.equal(p.avaliacao, null)
  const pagina = await readFile(new URL('../pages/shop.html', import.meta.url), 'utf8')
  assert.match(pagina, /const preenchidas = temNota \? Math\.round\(nota\) : 0/)
  assert.match(pagina, /\[1, 2, 3, 4, 5\]\.map\(\(i\) => estrela\(i <= preenchidas\)\)/)
  assert.match(pagina, /\.loja-estrela path \{ fill: none; stroke: currentColor;/)
  assert.match(pagina, /\.loja-estrela\.preenchida path \{ fill: currentColor; \}/)
  assert.match(pagina, /\.loja-estrela \{ width: 15px; height: 15px;/)
})

test('extrai detalhes reais do anúncio sem inventar campos', () => {
  const html = `<meta property="og:title" content="Caneta X">
    <meta property="og:description" content="Descrição pública do anúncio">
    <script type="application/ld+json">{
      "@type":"Product",
      "brand":{"@type":"Brand","name":"Crown"},
      "model":"Capricci",
      "itemCondition":"https://schema.org/NewCondition",
      "color":"Nude",
      "additionalProperty":[{"@type":"PropertyValue","name":"Tipo de ponta","value":"Tinteiro"}],
      "offers":{
        "price":"143.05","priceCurrency":"BRL",
        "availability":"https://schema.org/InStock",
        "inventoryLevel":{"value":7},
        "seller":{"@type":"Organization","name":"Loja do Escriba"},
        "shippingDetails":{"shippingRate":{"value":0,"currency":"BRL"},"deliveryTime":{"transitTime":{"minValue":2,"maxValue":4}}},
        "priceSpecification":{"price":"14.31","priceCurrency":"BRL","billingIncrement":10}
      },
      "aggregateRating":{"ratingValue":"4.6","ratingCount":"88"}
    }</script>
    <table><tr><th>Material</th><td>Metal</td></tr></table>`
  const p = extrairProduto(html)
  assert.deepEqual(p.avaliacao, { nota: 4.6, quantidade: 88 })
  assert.equal(p.detalhes.marca, 'Crown')
  assert.equal(p.detalhes.modelo, 'Capricci')
  assert.equal(p.detalhes.condicao, 'Novo')
  assert.equal(p.detalhes.disponibilidade, 'Em estoque')
  assert.equal(p.detalhes.estoque, '7 disponíveis')
  assert.equal(p.detalhes.vendedor, 'Loja do Escriba')
  assert.match(p.detalhes.frete, /Frete grátis/)
  assert.match(p.detalhes.parcelas, /10x de R\$/)
  assert.deepEqual(p.detalhes.caracteristicas, [
    { nome: 'Tipo de ponta', valor: 'Tinteiro' },
    { nome: 'Material', valor: 'Metal' },
  ])
  assert.equal(p.detalhes.descricaoAnuncio, 'Descrição pública do anúncio')
})

test('clique no card abre popup completo, sem abrir ao arrastar ou comprar', async () => {
  const pagina = await readFile(new URL('../pages/shop.html', import.meta.url), 'utf8')
  assert.match(pagina, /<dialog class="loja-popup loja-produto-popup" id="lojaProdutoPopup"/)
  assert.match(pagina, /data-produto-id="\$\{escapar\(p\.id\)\}"/)
  assert.match(pagina, /function produtoDetalhesHTML\(p, nomeCategoria\)/)
  assert.match(pagina, /<p class="loja-produto-descricao">\$\{escapar\(p\.descricao\)\}<\/p>/)
  assert.match(pagina, /\['Marca', detalhes\.marca\]/)
  assert.match(pagina, /\['Disponibilidade', detalhes\.disponibilidade\]/)
  assert.match(pagina, /\['Frete', detalhes\.frete\]/)
  assert.match(pagina, /\['Parcelas', detalhes\.parcelas\]/)
  assert.match(pagina, /if \(moveu > 8 \|\| rolou > 4\) cliqueSuprimidoAte = Date\.now\(\) \+ 400/)
  assert.match(pagina, /if \(evento\.target\.closest\('\.loja-comprar, a, button, input'\)\) return/)
  assert.match(pagina, /data-fechar-popup aria-label="Fechar">✕/)
  assert.match(pagina, /data-fechar-popup>Fechar<\/button>/)
})
