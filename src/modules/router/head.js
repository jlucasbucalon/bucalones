function updateOrCreateTag(selector, tagName, attrs) {
  let el = document.head.querySelector(selector)

  if (!el) {
    el = document.createElement(tagName)
    document.head.appendChild(el)
  }

  Object.keys(attrs).forEach((key) => {
    el.setAttribute(key, attrs[key])
  })

  return el
}

const pageMetadata = {
  '/pages/home': {
    path: '/inicio',
    title: 'O Bucalonês',
    description:
      'Conheça O Bucalonês, um projeto autoral de fantasia criado por Lucas Bucalon para construir um universo original e compartilhar essa jornada.',
  },
  '/pages/about': {
    path: '/perfil',
    title: 'Sobre | O Bucalonês',
    description:
      'Conheça Lucas Bucalon, criador de O Bucalonês, e a proposta por trás deste projeto independente de criação de um universo de fantasia.',
  },
  '/pages/book': {
    path: '/livro',
    title: 'Por dentro da história | O Bucalonês',
    description:
      'Por dentro da história: os elementos da construção do universo de O Bucalonês — bestiário, personagens, notas, artes e mapas — revelados aos poucos.',
  },
  '/pages/shop': {
    path: '/mercador',
    robots: 'noindex, follow',
    title: 'Loja | O Bucalonês',
    description:
      'A área de loja de O Bucalonês reunirá novidades sobre produtos e itens do universo de fantasia. Página em desenvolvimento.',
  },
  '/pages/blog': {
    path: '/quadro',
    robots: 'noindex, follow',
    title: 'Novidades | O Bucalonês',
    description:
      'Acompanhe novidades e bastidores da criação do universo de fantasia de O Bucalonês. Página em desenvolvimento.',
  },
  '/pages/game': {
    path: '/jogo',
    robots: 'noindex, follow',
    title: 'Jogo | O Bucalonês',
    description:
      'Acompanhe novidades sobre o jogo planejado para o universo de fantasia de O Bucalonês. Página em desenvolvimento.',
  },
}

export function updateHeadFromHTML(html, pagePath) {
  const parser = new DOMParser()
  const doc = parser.parseFromString(html, 'text/html')
  const metadata = pageMetadata[pagePath]

  const title =
    metadata?.title ||
    doc.querySelector('title')?.textContent ||
    doc.querySelector('[data-page-title]')?.textContent

  if (title) {
    document.title = title
  }

  const metaDesc =
    metadata?.description ||
    doc
      .querySelector('meta[name="description"]')
      ?.getAttribute('content')

  if (metaDesc) {
    updateOrCreateTag('meta[name="description"]', 'meta', {
      name: 'description',
      content: metaDesc,
    })
  }

  updateOrCreateTag('meta[name="robots"]', 'meta', {
    name: 'robots',
    content: metadata?.robots || 'index, follow',
  })

  const routePath =
    metadata?.path ||
    (window.location.pathname === '/'
      ? '/inicio'
      : window.location.pathname.replace(/\/+$/, ''))
  const canonical = new URL(
    routePath,
    window.location.origin
  ).href
  const image = new URL(
    '/constant/images/fotoperfil.webp',
    window.location.origin
  ).href

  const openGraph = {
    'og:type': 'website',
    'og:site_name': 'O Bucalonês',
    'og:title': title,
    'og:description': metaDesc,
    'og:url': canonical,
    'og:image': image,
    'og:image:alt':
      'O Bucalonês, projeto de fantasia de Lucas Bucalon',
    'og:locale': 'pt_BR',
  }

  Object.entries(openGraph).forEach(
    ([property, content]) => {
      if (content) {
        updateOrCreateTag(
          `meta[property="${property}"]`,
          'meta',
          {
            property,
            content,
          }
        )
      }
    }
  )

  const twitter = {
    'twitter:card': 'summary_large_image',
    'twitter:title': title,
    'twitter:description': metaDesc,
    'twitter:image': image,
  }

  Object.entries(twitter).forEach(([name, content]) => {
    if (content) {
      updateOrCreateTag(`meta[name="${name}"]`, 'meta', {
        name,
        content,
      })
    }
  })

  updateOrCreateTag('link[rel="canonical"]', 'link', {
    rel: 'canonical',
    href: canonical,
  })

  const structuredData = updateOrCreateTag(
    'script#seo-structured-data',
    'script',
    {
      id: 'seo-structured-data',
      type: 'application/ld+json',
    }
  )

  const websiteId = new URL(
    '/#website',
    window.location.origin
  ).href
  const personUrl = new URL(
    '/perfil',
    window.location.origin
  ).href

  structuredData.textContent = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': websiteId,
        name: 'O Bucalonês',
        url: new URL('/', window.location.origin).href,
        inLanguage: 'pt-BR',
      },
      {
        '@type': 'WebPage',
        '@id': `${canonical}#webpage`,
        name: title,
        url: canonical,
        description: metaDesc,
        inLanguage: 'pt-BR',
        isPartOf: { '@id': websiteId },
      },
      {
        '@type': 'Person',
        '@id': `${personUrl}#person`,
        name: 'Lucas Bucalon',
        url: personUrl,
        sameAs: [
          'https://www.instagram.com/bucalones',
          'https://www.tiktok.com/@bucalones',
          'https://www.youtube.com/@bucalones',
        ],
      },
    ],
  })
}
