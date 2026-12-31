const loadedCss = new Set()
const loadedJs = new Set()
const loadingCss = new Map()
const loadingJs = new Map()

function loadStylesheet(cssPath) {
  if (loadedCss.has(cssPath)) return Promise.resolve()
  if (loadingCss.has(cssPath)) return loadingCss.get(cssPath)

  const promise = new Promise((resolve) => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = cssPath

    link.onload = () => {
      loadedCss.add(cssPath)
      loadingCss.delete(cssPath)
      resolve()
    }

    link.onerror = () => {
      loadingCss.delete(cssPath)
      resolve()
    }

    document.head.appendChild(link)
  })

  loadingCss.set(cssPath, promise)
  return promise
}

function loadScript(jsPath, component) {
  if (loadedJs.has(jsPath)) {
    window.Components?.[component]?.init?.()
    return Promise.resolve()
  }
  if (loadingJs.has(jsPath)) return loadingJs.get(jsPath)

  const promise = new Promise((resolve) => {
    const script = document.createElement('script')
    script.src = jsPath
    script.defer = true

    script.onload = () => {
      loadedJs.add(jsPath)
      loadingJs.delete(jsPath)
      window.Components?.[component]?.init?.()
      resolve()
    }

    script.onerror = () => {
      loadingJs.delete(jsPath)
      resolve()
    }

    document.body.appendChild(script)
  })

  loadingJs.set(jsPath, promise)
  return promise
}

export async function loadModels(root = document, config) {
  const componentSet = new Set()

  root.querySelectorAll('[data-model]').forEach((el) => {
    if (
      el.hasAttribute('data-model-desktop-only') &&
      typeof window !== 'undefined' &&
      window.matchMedia('(max-width: 700px)').matches
    ) {
      return
    }

    el.dataset.model
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .forEach((component) => componentSet.add(component))
  })

  const components = [...componentSet]

  // Função auxiliar para dividir apenas no primeiro hífen
  const parseComponent = (comp) => {
    const idx = comp.indexOf('-')
    if (idx === -1) return null
    const category = comp.slice(0, idx)
    const name = comp.slice(idx + 1)
    return category && name ? { category, name } : null
  }

  // Carregamento de CSS
  const cssPromises = components.map((comp) => {
    const parsed = parseComponent(comp)
    if (!parsed) return Promise.resolve()

    const { category, name } = parsed
    const cssPath = `${config.dirs.models}/${category}/${name}/styles.css?v=20261231b`
    return loadStylesheet(cssPath)
  })

  // Carregamento de JS
  const jsPromises = components.map((comp) => {
    const parsed = parseComponent(comp)
    if (!parsed) return Promise.resolve()

    const { category, name } = parsed
    const jsPath = `${config.dirs.models}/${category}/${name}/script.js?v=20261231b`
    return loadScript(jsPath, comp)
  })

  // Aguarda tanto os CSSs quanto os JSs serem baixados
  await Promise.all([...cssPromises, ...jsPromises])
}
