// ==================================================
// NEXO USER
// LOADING
// ==================================================

// --------------------------------------------------
// STATE
// --------------------------------------------------

let loadingConfigured = false
let loadingVisible = false

// --------------------------------------------------
// CONFIGURE
// --------------------------------------------------

export function configureLoading() {
  loadingConfigured = true
}

// --------------------------------------------------
// ELEMENTS
// --------------------------------------------------

function getLoadingElement() {
  if (typeof document === 'undefined') {
    return null
  }

  return document.getElementById('nexo-loading')
}

export function getSpinnerElement() {
  const loading = getLoadingElement()

  if (!loading) {
    return null
  }

  return loading.querySelector('[data-component="spinner"]')
}

// --------------------------------------------------
// SHOW
// --------------------------------------------------

export function showLoading() {
  const loading = getLoadingElement()

  if (!loading) {
    return
  }

  loadingVisible = true

  document.documentElement.classList.add('is-loading')
  loading.removeAttribute('aria-hidden')
  loading.classList.remove('is-hidden')
}

// --------------------------------------------------
// HIDE
// --------------------------------------------------

export function hideLoading() {
  const loading = getLoadingElement()

  if (!loading) {
    return
  }

  loadingVisible = false

  loading.classList.add('is-hidden')
  loading.setAttribute('aria-hidden', 'true')
  document.documentElement.classList.remove('is-loading')
}

export function showLoadingError() {
  const loading = getLoadingElement()

  if (!loading) {
    return
  }

  loading.querySelector('.nexo-loading-spinner')?.remove()

  const label = loading.querySelector('[data-loading-label]')
  if (label) {
    label.textContent =
      'Não foi possível iniciar a aplicação.'
  }

  const retry = loading.querySelector('[data-loading-retry]')
  if (retry) {
    retry.hidden = false
    retry.addEventListener(
      'click',
      () => window.location.reload(),
      { once: true }
    )
  }

  loading.setAttribute('role', 'alert')
  loading.setAttribute(
    'aria-label',
    'Falha ao carregar a aplicação'
  )
}

// --------------------------------------------------
// IS VISIBLE
// --------------------------------------------------

export function isLoadingVisible() {
  return loadingVisible
}

// --------------------------------------------------
// IS CONFIGURED
// --------------------------------------------------

export function isLoadingConfigured() {
  return loadingConfigured
}
