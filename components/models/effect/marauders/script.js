// ==================================================
// NEXO USER
// MARAUDERS MAP
// ENGINE EFFECT
// ==================================================

window.Components = window.Components || {}

// ==================================================
// DESTROY PREVIOUS INSTANCE
// ==================================================

if (
  window.Components['effect-marauders'] &&
  typeof window.Components['effect-marauders'].destroy ===
    'function'
) {
  try {
    window.Components['effect-marauders'].destroy()
  } catch (error) {
    console.warn(
      '[Marauders] Falha ao destruir instância anterior:',
      error
    )
  }
}

// ==================================================
// ENGINE
// ==================================================

window.Components['effect-marauders'] = (function () {
  // ==================================================
  // STATE
  // ==================================================

  let container = null
  let canvas = null
  let ctx = null
  let staticCanvas = null
  let staticCtx = null
  let ribbonLayer = null
  let animationId = null
  let resizeObserver = null
  let mutationObserver = null
  let width = 0
  let height = 0
  let dpr = 1
  let config = {}

  let architecture = []
  let corridors = []
  let rooms = []
  let towers = []
  let stairs = []
  let symbols = []
  let routes = []
  let characters = []
  let particles = []
  let footprints = []

  let initialized = false

  // ==================================================
  // OFFICIAL CHARACTERS
  // ==================================================

  const MARAUDERS_CHARACTERS = [
    {
      id: 'harry-potter',
      name: 'Harry Potter',
    },
    {
      id: 'alvo-dumbledore',
      name: 'Alvo Dumbledore',
    },
    {
      id: 'severus-snape',
      name: 'Severus Snape',
    },
    {
      id: 'O-bucalones',
      name: 'O Bucalonês',
    },
  ]

  // ==================================================
  // HELPERS
  // ==================================================

  function random(min, max) {
    return Math.random() * (max - min) + min
  }

  function seededRandom(seed) {
    const x = Math.sin(seed * 12.9898) * 43758.5453
    return x - Math.floor(x)
  }

  function number(value, fallback) {
    const result = parseFloat(value)
    return Number.isFinite(result) ? result : fallback
  }

  function integer(value, fallback) {
    const result = parseInt(value, 10)
    return Number.isFinite(result) ? result : fallback
  }

  function boolean(value, fallback) {
    if (
      value === undefined ||
      value === null ||
      value === ''
    ) {
      return fallback
    }

    const normalized = String(value).trim().toLowerCase()

    return normalized === 'true' || normalized === '1'
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value))
  }

  function distance(a, b) {
    return Math.hypot(b.x - a.x, b.y - a.y)
  }

  function lerp(a, b, amount) {
    return a + (b - a) * amount
  }

  function lerpPoint(a, b, amount) {
    return {
      x: lerp(a.x, b.x, amount),
      y: lerp(a.y, b.y, amount),
    }
  }

  // ==================================================
  // RIBBON STYLE
  // ==================================================

  function ensureRibbonStyles() {
    if (
      document.getElementById(
        'marauders-ribbon-engine-style'
      )
    ) {
      return
    }

    const style = document.createElement('style')

    style.id = 'marauders-ribbon-engine-style'

    style.textContent = `
      /* ==================================================
         MARAUDERS RIBBON SYSTEM
         ================================================== */

      .marauders-map__ribbons {
        position: absolute !important;
        inset: 0 !important;
        width: 100% !important;
        height: 100% !important;
        pointer-events: none !important;
        overflow: visible !important;
        z-index: 2 !important;
      }

      .marauders-map__ribbon {
        position: absolute !important;
        left: 0 !important;
        top: 0 !important;
        width: max-content !important;
        height: auto !important;
        display: block !important;
        padding: 0 !important;
        margin: 0 !important;
        pointer-events: none !important;
        transform-origin: center center !important;
        rotate: 0deg !important;
        will-change: transform, opacity !important;
        white-space: nowrap !important;
        isolation: isolate !important;
      }

      .marauders-map__ribbon::after {
        content: "" !important;
        position: absolute !important;
        left: 50% !important;
        top: 100% !important;
        width: 1px !important;
        height: 13px !important;
        transform: translateX(-50%) !important;
        background: linear-gradient(
          to bottom,
          color-mix(in srgb, var(--marauders-ribbon-ink, var(--marauders-ink)) 68%, transparent),
          transparent
        ) !important;
        opacity: 0.65 !important;
        pointer-events: none !important;
      }

      .marauders-map__ribbon::before {
        content: "" !important;
        position: absolute !important;
        left: 50% !important;
        top: calc(100% + 10px) !important;
        width: 4px !important;
        height: 4px !important;
        transform: translateX(-50%) rotate(45deg) !important;
        border: 1px solid color-mix(in srgb, var(--marauders-ribbon-ink, var(--marauders-ink)) 65%, transparent) !important;
        background: var(--marauders-ribbon-paper, #e5dfcf) !important;
        box-sizing: border-box !important;
        z-index: -5 !important;
      }

      .marauders-map__ribbon-inner {
        position: relative !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        box-sizing: border-box !important;
        max-width: 200px !important;
        height: 38px !important;
        padding: 0 14px !important;
        background:
          repeating-linear-gradient(174deg, transparent 0 4px, color-mix(in srgb, var(--marauders-ribbon-ink, var(--marauders-ink)) 3%, transparent) 4.5px 5px),
          radial-gradient(ellipse at 18% 20%, color-mix(in srgb, white 35%, transparent), transparent 55%),
          linear-gradient(180deg, color-mix(in srgb, var(--marauders-ribbon-paper, #e5dfcf) 96%, white), var(--marauders-ribbon-paper, #e5dfcf) 52%, color-mix(in srgb, var(--marauders-ribbon-paper, #e5dfcf) 88%, var(--marauders-ribbon-ink, var(--marauders-ink)))) !important;
        border-top: 1px solid color-mix(in srgb, var(--marauders-ribbon-ink, var(--marauders-ink)) 55%, transparent) !important;
        border-bottom: 1px solid color-mix(in srgb, var(--marauders-ribbon-ink, var(--marauders-ink)) 55%, transparent) !important;
        box-shadow: inset 0 1px 0 color-mix(in srgb, white 30%, transparent), inset 0 -2px 3px color-mix(in srgb, var(--marauders-ribbon-ink, var(--marauders-ink)) 12%, transparent) !important;
        filter: drop-shadow(0 2px 3px rgba(28, 20, 9, 0.2)) !important;
        clip-path: polygon(0 8%, 3% 5%, 6% 7%, 9% 3%, 13% 6%, 18% 4%, 23% 7%, 28% 4%, 35% 6%, 42% 3%, 49% 6%, 56% 4%, 63% 7%, 70% 4%, 78% 6%, 84% 3%, 90% 6%, 94% 4%, 97% 7%, 100% 4%, 99% 94%, 95% 91%, 91% 96%, 86% 92%, 80% 95%, 73% 91%, 67% 96%, 60% 92%, 54% 95%, 47% 91%, 40% 96%, 33% 92%, 26% 95%, 20% 91%, 14% 95%, 9% 92%, 5% 96%, 2% 92%, 0 95%) !important;
        transform: skewX(-1deg) !important;
        white-space: nowrap !important;
      }

      .marauders-map__ribbon-inner::before {
        content: "" !important;
        position: absolute !important;
        left: 7px !important;
        right: 7px !important;
        top: 4px !important;
        bottom: 4px !important;
        border-top: 1px solid color-mix(in srgb, var(--marauders-ribbon-ink, var(--marauders-ink)) 25%, transparent) !important;
        border-bottom: 1px solid color-mix(in srgb, var(--marauders-ribbon-ink, var(--marauders-ink)) 25%, transparent) !important;
        opacity: 0.68 !important;
        pointer-events: none !important;
      }

      .marauders-map__ribbon-line::after {
        content: "" !important;
        position: absolute !important;
        top: 50% !important;
        width: 5px !important;
        height: 5px !important;
        transform: translateY(-50%) rotate(45deg) !important;
        border: 1px solid var(--marauders-ribbon-ink, var(--marauders-ink)) !important;
        background: var(--marauders-ribbon-ink, var(--marauders-ink)) !important;
        box-sizing: border-box !important;
      }

      .marauders-map__ribbon-line--left::after {
        right: 10px !important;
      }

      .marauders-map__ribbon-line--right::after {
        left: 10px !important;
      }

      .marauders-map__ribbon-name {
        position: relative !important;
        display: block !important;
        z-index: -50 !important;
        color: var(--marauders-ribbon-ink, var(--marauders-ink)) !important;
        font-family: Georgia, "Times New Roman", serif !important;
        font-size: 10px !important;
        font-weight: 600 !important;
        line-height: 1 !important;
        letter-spacing: 0.095em !important;
        text-transform: uppercase !important;
        text-align: center !important;
        white-space: nowrap !important;
        text-shadow: 0 1px 0 color-mix(in srgb, var(--marauders-ribbon-paper, #e5dfcf) 80%, transparent) !important;
        transform: skewX(1deg) !important;
      }

      .marauders-map__ribbon-tail {
        position: absolute !important;
        top: 0 !important;
        width: 15px !important;
        height: 38px !important;
        background:
          repeating-linear-gradient(174deg, transparent 0 4px, color-mix(in srgb, var(--marauders-ribbon-ink, var(--marauders-ink)) 3%, transparent) 4.5px 5px),
          linear-gradient(180deg, color-mix(in srgb, var(--marauders-ribbon-paper, #e5dfcf) 96%, white), var(--marauders-ribbon-paper, #e5dfcf) 52%, color-mix(in srgb, var(--marauders-ribbon-paper, #e5dfcf) 88%, var(--marauders-ribbon-ink, var(--marauders-ink)))) !important;
        border-top: 1px solid color-mix(in srgb, var(--marauders-ribbon-ink, var(--marauders-ink)) 58%, transparent) !important;
        border-bottom: 1px solid color-mix(in srgb, var(--marauders-ribbon-ink, var(--marauders-ink)) 58%, transparent) !important;
        box-sizing: border-box !important;
        z-index: -1 !important;
        filter: drop-shadow(0 2px 2px rgba(28, 20, 9, 0.16)) !important;
      }

      .marauders-map__ribbon-tail--left {
        right: calc(100% - 5px) !important;
        clip-path: polygon(100% 0, 0 50%, 100% 100%) !important;
        border-left: 1px solid color-mix(in srgb, var(--marauders-ribbon-ink, var(--marauders-ink)) 58%, transparent) !important;
      }

      .marauders-map__ribbon-tail--right {
        left: calc(100% - 5px) !important;
        clip-path: polygon(0 0, 100% 50%, 0 100%) !important;
        border-right: 1px solid color-mix(in srgb, var(--marauders-ribbon-ink, var(--marauders-ink)) 58%, transparent) !important;
      }

      .marauders-map__ribbon[data-long-name="true"] .marauders-map__ribbon-inner {
        min-width: 190px !important;
      }

      .marauders-map__ribbon[data-long-name="true"] .marauders-map__ribbon-name {
        font-size: 9px !important;
        letter-spacing: 0.075em !important;
      }

      .marauders-map__ribbon.is-horizontal {
        rotate: 0deg !important;
      }

      .marauders-map__ribbons.is-hidden {
        opacity: 0 !important;
      }
    `

    document.head.appendChild(style)
  }

  // ==================================================
  // CONFIG
  // ==================================================

  function readConfig() {
    const styles = getComputedStyle(
      container || document.body
    )

    return {
      ink:
        styles.getPropertyValue('--marauders-ink').trim() ||
        '#1e1e1e',

      lineOpacity: number(
        styles.getPropertyValue('--marauders-line-opacity'),
        0.24
      ),

      architectureOpacity: number(
        styles.getPropertyValue(
          '--marauders-architecture-opacity'
        ),
        0.28
      ),

      detailOpacity: number(
        styles.getPropertyValue(
          '--marauders-detail-opacity'
        ),
        0.34
      ),

      routeOpacity: number(
        styles.getPropertyValue(
          '--marauders-route-opacity'
        ),
        0.55
      ),

      markerOpacity: number(
        styles.getPropertyValue(
          '--marauders-marker-opacity'
        ),
        0.34
      ),

      footstepOpacity: number(
        styles.getPropertyValue(
          '--marauders-footstep-opacity'
        ),
        0.72
      ),

      particleOpacity: number(
        styles.getPropertyValue(
          '--marauders-particle-opacity'
        ),
        0.14
      ),

      ribbonOpacity: number(
        styles.getPropertyValue(
          '--marauders-ribbon-opacity'
        ),
        0.88
      ),

      ribbonTextOpacity: number(
        styles.getPropertyValue(
          '--marauders-ribbon-text-opacity'
        ),
        0.94
      ),

      ribbonOffsetY: number(
        styles.getPropertyValue(
          '--marauders-ribbon-offset-y'
        ),
        -27
      ),

      ribbonWave: number(
        styles.getPropertyValue('--marauders-ribbon-wave'),
        2
      ),

      lineWidth: number(
        styles.getPropertyValue('--marauders-line-width'),
        0.72
      ),

      architectureWidth: number(
        styles.getPropertyValue(
          '--marauders-architecture-width'
        ),
        0.82
      ),

      routeWidth: number(
        styles.getPropertyValue('--marauders-route-width'),
        0.95
      ),

      roomCount: integer(
        styles.getPropertyValue('--marauders-room-count'),
        34
      ),

      corridorCount: integer(
        styles.getPropertyValue(
          '--marauders-corridor-count'
        ),
        18
      ),

      towerCount: integer(
        styles.getPropertyValue('--marauders-tower-count'),
        8
      ),

      stairCount: integer(
        styles.getPropertyValue('--marauders-stair-count'),
        12
      ),

      symbolCount: integer(
        styles.getPropertyValue('--marauders-symbol-count'),
        36
      ),

      routeCount: integer(
        styles.getPropertyValue('--marauders-route-count'),
        MARAUDERS_CHARACTERS.length
      ),

      particleCount: integer(
        styles.getPropertyValue(
          '--marauders-particle-count'
        ),
        42
      ),

      footstepCount: integer(
        styles.getPropertyValue(
          '--marauders-footstep-count'
        ),
        180
      ),

      speed: number(
        styles.getPropertyValue('--marauders-speed'),
        0.00006
      ),

      pulseSpeed: number(
        styles.getPropertyValue('--marauders-pulse-speed'),
        0.001
      ),

      animated: boolean(
        styles.getPropertyValue('--marauders-animation'),
        true
      ),

      footsteps: boolean(
        styles.getPropertyValue('--marauders-footsteps'),
        true
      ),

      ribbons: boolean(
        styles.getPropertyValue('--marauders-ribbons'),
        true
      ),
    }
  }

  // ==================================================
  // SIZE
  // ==================================================

  function updateSize() {
    if (!container || !canvas || !ctx) {
      return
    }

    const rect = container.getBoundingClientRect()

    const nextWidth = rect.width || window.innerWidth
    const nextHeight = rect.height || window.innerHeight
    const nextDpr = Math.min(
      window.devicePixelRatio || 1,
      2
    )
    const changed =
      nextWidth !== width ||
      nextHeight !== height ||
      nextDpr !== dpr

    width = nextWidth
    height = nextHeight
    dpr = nextDpr

    if (changed) {
      canvas.width = Math.max(1, Math.round(width * dpr))
      canvas.height = Math.max(1, Math.round(height * dpr))
      if (staticCanvas) {
        staticCanvas.width = canvas.width
        staticCanvas.height = canvas.height
      }

      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      staticCtx?.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    if (ribbonLayer) {
      ribbonLayer.style.width = `${width}px`
      ribbonLayer.style.height = `${height}px`
    }

    return changed
  }

  // ==================================================
  // POINT PATH
  // ==================================================

  function createOrganicPath(
    seed,
    count,
    startX,
    startY,
    horizontal = true
  ) {
    const points = []

    let x =
      startX !== undefined
        ? startX
        : seededRandom(seed) * width

    let y =
      startY !== undefined
        ? startY
        : seededRandom(seed + 1) * height

    points.push({ x, y })

    for (let i = 1; i < count; i++) {
      const drift = (seededRandom(seed + i * 17) - 0.5) * 80

      if (horizontal) {
        x += (width / count) * random(0.55, 1.25)
        y += drift
      } else {
        y += (height / count) * random(0.55, 1.25)
        x += drift
      }

      x = clamp(x, -width * 0.08, width * 1.08)
      y = clamp(y, -height * 0.08, height * 1.08)

      points.push({ x, y })
    }

    return points
  }

  // ==================================================
  // ROOM GENERATOR
  // ==================================================

  function createRoom(seed, x, y, w, h, rotation) {
    return {
      x,
      y,
      w,
      h,
      rotation,
      seed,
    }
  }

  // ==================================================
  // ROOM INTERIOR
  // ==================================================

  function createRoomDetails(room) {
    const details = []

    const count = 1 + Math.floor(seededRandom(room.seed) * 3)

    for (let i = 0; i < count; i++) {
      details.push({
        x: (seededRandom(room.seed + i * 23) - 0.5) * room.w * 0.38,
        y: (seededRandom(room.seed + i * 31 + 5) - 0.5) * room.h * 0.32,
        w: Math.min(room.w * 0.28, 12 + seededRandom(room.seed + i * 37) * 12),
        h: Math.min(room.h * 0.2, 8 + seededRandom(room.seed + i * 43) * 8),
        type: i % 3,
      })
    }

    return details
  }

  // ==================================================
  // CREATE CHARACTER
  // ==================================================

  function createCharacter(
    characterDefinition,
    route,
    index
  ) {
    return {
      id: characterDefinition.id,
      name: characterDefinition.name,
      routeIndex: index,
      route,
      progress: route.progress,
      phase: route.phase,
      speed: route.speed,
      ribbon: null,
      lastFootstep: -1,
    }
  }

  // ==================================================
  // MAP CREATION
  // ==================================================

  function createMap() {
    architecture = []
    corridors = []
    rooms = []
    towers = []
    stairs = []
    symbols = []
    routes = []
    characters = []
    particles = []
    footprints = []

    for (let i = 0; i < config.roomCount; i++) {
      const x =
        width * (0.08 + seededRandom(i * 41 + 2) * 0.84)
      const y =
        height * (0.08 + seededRandom(i * 53 + 7) * 0.84)
      const w = random(55, Math.max(90, width * 0.13))
      const h = random(38, Math.max(70, height * 0.12))
      const rotation =
        (seededRandom(i * 67 + 3) - 0.5) * 0.35

      const room = createRoom(i, x, y, w, h, rotation)
      room.details = createRoomDetails(room)

      rooms.push(room)
      architecture.push(room)
    }

    for (let i = 0; i < config.corridorCount; i++) {
      const horizontal = i % 2 === 0
      const path = createOrganicPath(
        1000 + i * 31,
        7 + (i % 4),
        horizontal ? -width * 0.08 : random(0, width),
        horizontal ? random(0, height) : -height * 0.08,
        horizontal
      )

      corridors.push(path)
      architecture.push({
        type: 'corridor',
        points: path,
      })
    }

    for (let i = 0; i < config.towerCount; i++) {
      towers.push({
        x:
          width * (0.06 + seededRandom(i * 81 + 11) * 0.88),
        y:
          height *
          (0.06 + seededRandom(i * 97 + 13) * 0.88),
        radius: random(18, 42),
        phase: seededRandom(i * 33) * Math.PI * 2,
      })
    }

    for (let i = 0; i < config.stairCount; i++) {
      stairs.push({
        x: random(width * 0.08, width * 0.92),
        y: random(height * 0.08, height * 0.92),
        width: random(28, 58),
        height: random(45, 95),
        rotation: random(-Math.PI, Math.PI),
      })
    }

    for (let i = 0; i < config.symbolCount; i++) {
      symbols.push({
        x: random(width * 0.03, width * 0.97),
        y: random(height * 0.03, height * 0.97),
        type: i % 5,
        size: random(3, 10),
        rotation: random(0, Math.PI * 2),
        phase: random(0, Math.PI * 2),
      })
    }

    const characterTotal = Math.min(
      Math.max(0, config.routeCount),
      MARAUDERS_CHARACTERS.length
    )

    for (let i = 0; i < characterTotal; i++) {
      const characterDefinition = MARAUDERS_CHARACTERS[i]
      let points
      const source = corridors[i]

      if (source && source.length > 3) {
        points = source.map((point, pointIndex) => ({
          x: point.x + Math.sin(pointIndex * 1.7 + i) * 18,
          y: point.y + Math.cos(pointIndex * 1.3 + i) * 14,
        }))
      } else {
        points = createOrganicPath(5000 + i * 71, 10)
      }

      const route = {
        id: `route-${characterDefinition.id}`,
        characterId: characterDefinition.id,
        points,
        progress: random(0, 1),
        speed: config.speed * random(8, 18),
        phase: random(0, Math.PI * 2),
        lastFootstep: -1,
        ribbon: null,
      }

      routes.push(route)

      const character = createCharacter(
        characterDefinition,
        route,
        i
      )

      characters.push(character)
    }

    for (let i = 0; i < config.particleCount; i++) {
      particles.push({
        x: random(0, width),
        y: random(0, height),
        vx: random(-0.08, 0.08),
        vy: random(-0.08, 0.08),
        radius: random(0.4, 1.4),
        phase: random(0, Math.PI * 2),
      })
    }

    createRibbons()
  }

  // ==================================================
  // RIBBONS
  // ==================================================

  function createRibbons() {
    if (!ribbonLayer) {
      return
    }

    ribbonLayer.innerHTML = ''

    const createdCharacters = new Set()

    characters.forEach((character, index) => {
      if (createdCharacters.has(character.id)) {
        return
      }

      createdCharacters.add(character.id)

      const ribbon = document.createElement('div')

      ribbon.className =
        'marauders-map__ribbon is-horizontal'

      ribbon.dataset.index = String(index)
      ribbon.dataset.characterId = character.id

      if (character.name.length > 18) {
        ribbon.dataset.longName = 'true'
      }

      ribbon.innerHTML = `
          <span
            class="
              marauders-map__ribbon-tail
              marauders-map__ribbon-tail--left
            "
          ></span>

          <div
            class="marauders-map__ribbon-inner"
          >

            <span
              class="
                marauders-map__ribbon-line
                marauders-map__ribbon-line--left
              "
            ></span>

            <span
              class="marauders-map__ribbon-name"
            >
              ${escapeHtml(character.name)}
            </span>

            <span
              class="
                marauders-map__ribbon-line
                marauders-map__ribbon-line--right
              "
            ></span>

          </div>

          <span
            class="
              marauders-map__ribbon-tail
              marauders-map__ribbon-tail--right
            "
          ></span>
        `

      ribbon.style.rotate = '0deg'
      ribbon.style.transformOrigin = 'center center'

      ribbonLayer.appendChild(ribbon)

      character.ribbon = ribbon
      character.route.ribbon = ribbon
    })
  }

  // ==================================================
  // ESCAPE HTML
  // ==================================================

  function escapeHtml(value) {
    return String(value).replace(
      /[&<>"']/g,
      (character) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#039;',
        })[character]
    )
  }

  // ==================================================
  // PATH INTERPOLATION
  // ==================================================

  function interpolatePath(points, progress) {
    if (!points || points.length < 2) {
      return {
        x: 0,
        y: 0,
        angle: 0,
      }
    }

    const total = points.length - 1
    const scaled = clamp(progress, 0, 0.999999) * total
    const index = Math.floor(scaled)
    const local = scaled - index

    const a = points[index]
    const b = points[index + 1]

    return {
      x: lerp(a.x, b.x, local),
      y: lerp(a.y, b.y, local),
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    }
  }

  // ==================================================
  // FOOTPRINT CREATION
  // ==================================================

  function createFootprint(character, position, side) {
    footprints.push({
      characterId: character.id,
      x:
        position.x +
        Math.cos(position.angle + Math.PI / 2) * side,
      y:
        position.y +
        Math.sin(position.angle + Math.PI / 2) * side,
      angle: position.angle,
      life: 1,
      fade: random(0.0015, 0.0035),
      phase: random(0, Math.PI * 2),
    })
  }

  // ==================================================
  // DRAW ROOM
  // ==================================================

  function drawRoom(room) {
    ctx.save()
    ctx.translate(room.x, room.y)
    ctx.rotate(room.rotation)

    const left = -room.w / 2
    const top = -room.h / 2

    ctx.beginPath()
    ctx.rect(left, top, room.w, room.h)
    ctx.stroke()

    ctx.lineWidth *= 0.55
    ctx.strokeRect(left + 4, top + 4, room.w - 8, room.h - 8)
    ctx.lineWidth /= 0.55

    const verticalDivider = room.w > room.h
    const halfDoor = Math.min(room.h, room.w) * 0.11

    ctx.beginPath()
    if (verticalDivider) {
      ctx.moveTo(0, top)
      ctx.lineTo(0, -halfDoor)
      ctx.moveTo(0, halfDoor)
      ctx.lineTo(0, room.h / 2)
    } else {
      ctx.moveTo(left, 0)
      ctx.lineTo(-halfDoor, 0)
      ctx.moveTo(halfDoor, 0)
      ctx.lineTo(room.w / 2, 0)
    }
    ctx.stroke()

    ctx.lineWidth *= 0.7
    ctx.beginPath()
    if (verticalDivider) {
      ctx.arc(0, -halfDoor, halfDoor, 0, Math.PI / 2)
      ctx.moveTo(halfDoor, -halfDoor)
      ctx.lineTo(halfDoor, -halfDoor + 1)
    } else {
      ctx.arc(-halfDoor, 0, halfDoor, 0, Math.PI / 2)
      ctx.moveTo(-halfDoor, halfDoor)
      ctx.lineTo(-halfDoor + 1, halfDoor)
    }
    ctx.stroke()
    ctx.lineWidth /= 0.7

    const windowSize = Math.min(room.w, room.h) * 0.22
    ctx.beginPath()
    ctx.moveTo(-windowSize / 2, top)
    ctx.lineTo(windowSize / 2, top)
    ctx.moveTo(-windowSize / 2, top + 2)
    ctx.lineTo(windowSize / 2, top + 2)
    ctx.moveTo(left, -windowSize / 2)
    ctx.lineTo(left, windowSize / 2)
    ctx.moveTo(left + 2, -windowSize / 2)
    ctx.lineTo(left + 2, windowSize / 2)
    ctx.stroke()

    room.details.forEach((detail) => {
      ctx.save()
      ctx.translate(detail.x, detail.y)
      ctx.beginPath()
      if (detail.type === 0) {
        ctx.rect(-detail.w / 2, -detail.h / 2, detail.w, detail.h)
        ctx.moveTo(-detail.w / 2, 0)
        ctx.lineTo(detail.w / 2, 0)
        ctx.moveTo(0, -detail.h / 2)
        ctx.lineTo(0, detail.h / 2)
      } else if (detail.type === 1) {
        ctx.rect(-detail.w / 2, -detail.h / 2, detail.w, detail.h)
        for (let mark = -1; mark <= 1; mark++) {
          ctx.moveTo(detail.w * mark / 4, -detail.h / 2)
          ctx.lineTo(detail.w * mark / 4, detail.h / 2)
        }
      } else {
        ctx.rect(-detail.w / 2, -detail.h / 2, detail.w, detail.h)
        ctx.moveTo(-detail.w / 2, -detail.h / 2)
        ctx.lineTo(detail.w / 2, detail.h / 2)
        ctx.moveTo(detail.w / 2, -detail.h / 2)
        ctx.lineTo(-detail.w / 2, detail.h / 2)
      }
      ctx.stroke()
      ctx.restore()
    })

    ctx.restore()
  }

  // ==================================================
  // DRAW TOWER
  // ==================================================

  function drawTower(tower, time) {
    const pulse =
      Math.sin(time * config.pulseSpeed + tower.phase) * 1.5

    ctx.beginPath()
    ctx.arc(tower.x, tower.y, tower.radius, 0, Math.PI * 2)
    ctx.stroke()

    ctx.beginPath()
    ctx.arc(tower.x, tower.y, tower.radius * 0.88, 0, Math.PI * 2)
    ctx.stroke()

    ctx.beginPath()
    ctx.arc(
      tower.x,
      tower.y,
      tower.radius * 0.72 + pulse,
      0,
      Math.PI * 2
    )
    ctx.stroke()

    ctx.beginPath()
    ctx.arc(
      tower.x,
      tower.y,
      tower.radius * 0.38,
      0,
      Math.PI * 2
    )
    ctx.stroke()

    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * 2 * i) / 12

      ctx.beginPath()
      ctx.moveTo(
        tower.x + Math.cos(angle) * tower.radius * 0.82,
        tower.y + Math.sin(angle) * tower.radius * 0.82
      )
      ctx.lineTo(
        tower.x + Math.cos(angle) * tower.radius,
        tower.y + Math.sin(angle) * tower.radius
      )
      ctx.stroke()
    }

    ctx.beginPath()
    ctx.moveTo(tower.x, tower.y - tower.radius * 0.25)
    ctx.lineTo(tower.x + tower.radius * 0.22, tower.y)
    ctx.lineTo(tower.x, tower.y + tower.radius * 0.25)
    ctx.lineTo(tower.x - tower.radius * 0.22, tower.y)
    ctx.closePath()
    ctx.stroke()

    ctx.beginPath()
    ctx.moveTo(tower.x, tower.y - tower.radius * 0.16)
    ctx.lineTo(tower.x, tower.y + tower.radius * 0.16)
    ctx.moveTo(tower.x - tower.radius * 0.14, tower.y)
    ctx.lineTo(tower.x + tower.radius * 0.14, tower.y)
    ctx.stroke()
  }

  // ==================================================
  // DRAW STAIRS
  // ==================================================

  function drawStairs(stair) {
    ctx.save()
    ctx.translate(stair.x, stair.y)
    ctx.rotate(stair.rotation)

    const count = Math.floor(stair.height / 6)

    ctx.beginPath()
    ctx.moveTo(-stair.width / 2 - 3, -stair.height / 2)
    ctx.lineTo(-stair.width / 2 - 3, stair.height / 2)
    ctx.moveTo(stair.width / 2 + 3, -stair.height / 2)
    ctx.lineTo(stair.width / 2 + 3, stair.height / 2)
    ctx.stroke()

    for (let i = 0; i < count; i++) {
      const y = -stair.height / 2 + i * 6

      ctx.beginPath()
      ctx.moveTo(-stair.width / 2, y)
      ctx.lineTo(stair.width / 2, y)
      ctx.stroke()
    }

    ctx.beginPath()
    ctx.moveTo(0, stair.height * 0.28)
    ctx.lineTo(0, -stair.height * 0.28)
    ctx.moveTo(0, -stair.height * 0.28)
    ctx.lineTo(-4, -stair.height * 0.16)
    ctx.moveTo(0, -stair.height * 0.28)
    ctx.lineTo(4, -stair.height * 0.16)
    ctx.stroke()

    ctx.restore()
  }

  // ==================================================
  // DRAW CARTOGRAPHIC SYMBOL
  // ==================================================

  function drawSymbol(symbol, time) {
    const alpha = symbol.type === 0 ? 0.8 : 0.55

    ctx.save()
    ctx.translate(symbol.x, symbol.y)
    ctx.rotate(symbol.rotation)
    ctx.globalAlpha *= alpha

    const s = symbol.size

    if (symbol.type === 0) {
      ctx.beginPath()
      ctx.moveTo(-s, 0)
      ctx.lineTo(s, 0)
      ctx.moveTo(0, -s)
      ctx.lineTo(0, s)
      ctx.stroke()
    } else if (symbol.type === 1) {
      ctx.beginPath()
      ctx.arc(0, 0, s, 0, Math.PI * 2)
      ctx.stroke()
    } else if (symbol.type === 2) {
      ctx.beginPath()
      ctx.moveTo(-s, s)
      ctx.lineTo(0, -s)
      ctx.lineTo(s, s)
      ctx.closePath()
      ctx.stroke()
    } else if (symbol.type === 3) {
      ctx.beginPath()
      ctx.moveTo(-s, -s)
      ctx.lineTo(s, s)
      ctx.moveTo(s, -s)
      ctx.lineTo(-s, s)
      ctx.stroke()
    } else {
      ctx.beginPath()
      ctx.arc(0, 0, s * 0.7, 0, Math.PI * 2)
      ctx.stroke()

      ctx.beginPath()
      ctx.moveTo(-s, 0)
      ctx.lineTo(s, 0)
      ctx.stroke()
    }

    ctx.restore()
  }

  // ==================================================
  // DRAW ARCHITECTURE
  // ==================================================

  function drawArchitecture(time, layer = 'all') {
    ctx.save()

    ctx.strokeStyle = config.ink

    if (layer !== 'dynamic') {
      ctx.lineWidth = config.architectureWidth
      ctx.globalAlpha = config.architectureOpacity
      rooms.forEach(drawRoom)

      ctx.globalAlpha = config.lineOpacity

      corridors.forEach((path) => {
        ctx.lineWidth = config.architectureWidth * 1.8
        ctx.beginPath()
        path.forEach((point, index) => {
          if (index === 0) {
            ctx.moveTo(point.x, point.y)
          } else {
            ctx.lineTo(point.x, point.y)
          }
        })
        ctx.stroke()

        ctx.save()
        ctx.lineWidth = config.lineWidth * 0.55
        ctx.globalAlpha = config.lineOpacity * 0.75
        ctx.setLineDash([2, 5])
        ctx.stroke()
        ctx.setLineDash([])
        ctx.restore()
      })
    }

    if (layer !== 'static') {
      ctx.globalAlpha = config.detailOpacity

      towers.forEach((tower) => drawTower(tower, time))
      stairs.forEach(drawStairs)
      symbols.forEach((symbol) => drawSymbol(symbol, time))
    }

    ctx.restore()
  }

  function renderStaticScene() {
    if (!ctx || !staticCtx) return

    const activeContext = ctx
    ctx = staticCtx

    try {
      ctx.clearRect(0, 0, width, height)
      drawSecondaryLines()
      drawArchitecture(0, 'static')
    } finally {
      ctx = activeContext
    }
  }

  // ==================================================
  // DRAW SECONDARY MAP LINES
  // ==================================================

  function drawSecondaryLines() {
    ctx.save()

    ctx.strokeStyle = config.ink
    ctx.lineWidth = config.lineWidth * 0.55
    ctx.globalAlpha = config.lineOpacity * 0.55

    for (let i = 0; i < 16; i++) {
      const y = height * (0.04 + i * 0.062)

      ctx.beginPath()
      ctx.moveTo(0, y)

      for (let x = 0; x <= width; x += 70) {
        const wave = Math.sin(x * 0.008 + i) * 3
        ctx.lineTo(x, y + wave)
      }

      ctx.stroke()
    }

    ctx.restore()
  }

  // ==================================================
  // DRAW CHARACTER ROUTE
  // ==================================================

  function drawRoute(character, time) {
    const route = character.route

    if (!route.points || route.points.length < 2) {
      return
    }

    ctx.save()

    ctx.strokeStyle = config.ink
    ctx.lineWidth = config.routeWidth
    ctx.globalAlpha = config.routeOpacity

    ctx.setLineDash([3, 6])

    ctx.beginPath()

    route.points.forEach((point, index) => {
      if (index === 0) {
        ctx.moveTo(point.x, point.y)
      } else {
        ctx.lineTo(point.x, point.y)
      }
    })

    ctx.stroke()
    ctx.setLineDash([])

    const position = interpolatePath(
      route.points,
      character.progress
    )

    const actorPulse =
      1 +
      Math.sin(
        time * config.pulseSpeed * 2 + character.phase
      ) *
        0.18

    ctx.globalAlpha = config.routeOpacity * 1.7

    ctx.beginPath()
    ctx.arc(
      position.x,
      position.y,
      2.4 * actorPulse,
      0,
      Math.PI * 2
    )

    ctx.fillStyle = config.ink
    ctx.fill()

    ctx.restore()
  }

  // ==================================================
  // UPDATE FOOTPRINTS
  // ==================================================

  function updateFootprints(character, position) {
    if (!config.footsteps) {
      return
    }

    const cycle = Math.floor(
      character.progress * config.footstepCount
    )

    if (cycle !== character.lastFootstep) {
      character.lastFootstep = cycle
      const side = cycle % 2 === 0 ? -5 : 5
      createFootprint(character, position, side)
    }
  }

  // ==================================================
  // DRAW FOOTPRINT
  // ==================================================

  function drawFootprint(footprint) {
    ctx.save()

    ctx.translate(footprint.x, footprint.y)
    ctx.rotate(footprint.angle + Math.PI / 2)

    ctx.globalAlpha =
      config.footstepOpacity * footprint.life

    ctx.fillStyle = config.ink

    ctx.beginPath()
    ctx.ellipse(0, -1, 2.1, 5.8, 0, 0, Math.PI * 2)
    ctx.fill()

    ctx.beginPath()
    ctx.ellipse(0, 4.5, 1.7, 1.8, 0, 0, Math.PI * 2)
    ctx.fill()

    ctx.restore()
  }

  // ==================================================
  // UPDATE PARTICLES
  // ==================================================

  function updateParticles() {
    particles.forEach((particle) => {
      particle.x += particle.vx
      particle.y += particle.vy

      if (particle.x < -10) particle.x = width + 10
      if (particle.x > width + 10) particle.x = -10
      if (particle.y < -10) particle.y = height + 10
      if (particle.y > height + 10) particle.y = -10
    })
  }

  // ==================================================
  // DRAW PARTICLES
  // ==================================================

  function drawParticles(time) {
    ctx.save()

    ctx.fillStyle = config.ink

    particles.forEach((particle) => {
      const pulse =
        0.55 +
        Math.sin(time * 0.001 + particle.phase) * 0.25

      ctx.globalAlpha = config.particleOpacity * pulse

      ctx.beginPath()
      ctx.arc(
        particle.x,
        particle.y,
        particle.radius,
        0,
        Math.PI * 2
      )
      ctx.fill()
    })

    ctx.restore()
  }

  // ==================================================
  // RIBBON UPDATE
  // ==================================================

  function updateRibbon(character, position, time, index) {
    const ribbon = character.ribbon

    if (!ribbon || !config.ribbons) {
      return
    }

    const wave =
      Math.sin(time * 0.0008 + character.phase) *
      config.ribbonWave

    const ribbonX = position.x
    const ribbonY = position.y + config.ribbonOffsetY + wave

    ribbon.style.transform =
      `translate3d(` +
      `${ribbonX}px, ` +
      `${ribbonY}px, ` +
      `0) translate(-50%, -50%)`

    ribbon.style.rotate = '0deg'
    ribbon.style.opacity = String(config.ribbonOpacity)

    ribbon.dataset.index = String(index)
    ribbon.dataset.characterId = character.id
  }

  // ==================================================
  // UPDATE CHARACTER
  // ==================================================

  function updateCharacter(character) {
    if (!config.animated) {
      return
    }

    character.progress += character.speed

    if (character.progress > 1) {
      character.progress = 0
      character.lastFootstep = -1
    }

    character.route.progress = character.progress
  }

  // ==================================================
  // RENDER
  // ==================================================

  function render(time) {
    if (!ctx || !container || !initialized) {
      return
    }

    ctx.clearRect(0, 0, width, height)
    if (staticCtx) {
      ctx.drawImage(staticCanvas, 0, 0, width, height)
    } else {
      drawSecondaryLines()
      drawArchitecture(time, 'static')
    }

    drawArchitecture(time, 'dynamic')

    characters.forEach((character, index) => {
      updateCharacter(character)

      const position = interpolatePath(
        character.route.points,
        character.progress
      )

      drawRoute(character, time)
      updateFootprints(character, position)
      updateRibbon(character, position, time, index)
    })

    updateParticles()
    drawParticles(time)

    if (config.footsteps) {
      footprints = footprints.filter((footprint) => {
        footprint.life -= footprint.fade

        if (footprint.life <= 0) {
          return false
        }

        drawFootprint(footprint)

        return true
      })
    } else {
      footprints = []
    }

    animationId =
      config.animated && !document.hidden
        ? requestAnimationFrame(render)
        : null
  }

  // ==================================================
  // THEME OBSERVER
  // ==================================================

  function syncAnimation() {
    config = readConfig()

    if (!initialized) {
      return
    }

    renderStaticScene()

    if (document.hidden) {
      if (animationId !== null) {
        cancelAnimationFrame(animationId)
        animationId = null
      }
      return
    }

    if (config.animated) {
      if (animationId === null) {
        animationId = requestAnimationFrame(render)
      }
      return
    }

    if (animationId !== null) {
      cancelAnimationFrame(animationId)
      animationId = null
    }

    render(performance.now())
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      if (animationId !== null) {
        cancelAnimationFrame(animationId)
        animationId = null
      }
      return
    }

    syncAnimation()
  }

  function observeTheme() {
    mutationObserver = new MutationObserver(() => {
      syncAnimation()
    })

    mutationObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    })
  }

  // ==================================================
  // INIT (com Fallback automático)
  // ==================================================

  function init(targetContainer) {
    // Busca o elemento container automaticamente caso nenhum seja passado
    const resolvedContainer =
      targetContainer ||
      document.querySelector('.effect-marauders') ||
      document.body

    if (!resolvedContainer || initialized) {
      return
    }

    container = resolvedContainer

    ensureRibbonStyles()

    const oldRibbons = container.querySelector(
      '.marauders-map__ribbons'
    )
    if (oldRibbons) oldRibbons.remove()

    const oldCanvas = container.querySelector(
      '.marauders-map__canvas'
    )
    if (oldCanvas) oldCanvas.remove()

    canvas = document.createElement('canvas')
    canvas.className = 'marauders-map__canvas'
    canvas.setAttribute('aria-hidden', 'true')
    canvas.style.position = 'absolute'
    canvas.style.left = '0'
    canvas.style.top = '0'
    canvas.style.width = '100%'
    canvas.style.height = '100%'
    canvas.style.zIndex = '1'
    canvas.style.pointerEvents = 'none'

    container.appendChild(canvas)

    ctx = canvas.getContext('2d')

    if (!ctx) {
      canvas.remove()
      canvas = null
      container = null
      return
    }

    staticCanvas = document.createElement('canvas')
    staticCtx = staticCanvas.getContext('2d')

    config = readConfig()

    ribbonLayer = document.createElement('div')
    ribbonLayer.className = 'marauders-map__ribbons'
    ribbonLayer.style.position = 'absolute'
    ribbonLayer.style.left = '0'
    ribbonLayer.style.top = '0'
    ribbonLayer.style.width = '100%'
    ribbonLayer.style.height = '100%'
    ribbonLayer.style.zIndex = '1'
    ribbonLayer.style.pointerEvents = 'none'

    container.appendChild(ribbonLayer)

    initialized = true

    updateSize()
    createMap()
    renderStaticScene()

    resizeObserver = new ResizeObserver(() => {
      if (updateSize()) {
        config = readConfig()
        createMap()
        renderStaticScene()

        if (!config.animated) {
          render(performance.now())
        }
      }
    })
    resizeObserver.observe(container)

    observeTheme()
    document.addEventListener(
      'visibilitychange',
      handleVisibilityChange
    )

    syncAnimation()

    console.log('[Marauders] Mapa procedural iniciado.')
    console.log(
      `[Marauders] Personagens ativos: ${characters.length}`
    )
  }

  // ==================================================
  // DESTROY
  // ==================================================

  function destroy() {
    if (animationId !== null) {
      cancelAnimationFrame(animationId)
      animationId = null
    }

    document.removeEventListener(
      'visibilitychange',
      handleVisibilityChange
    )

    if (resizeObserver) {
      resizeObserver.disconnect()
      resizeObserver = null
    }

    if (mutationObserver) {
      mutationObserver.disconnect()
      mutationObserver = null
    }

    if (canvas) {
      canvas.remove()
      canvas = null
    }

    if (ribbonLayer) {
      ribbonLayer.remove()
      ribbonLayer = null
    }

    ctx = null
    staticCanvas = null
    staticCtx = null
    container = null

    architecture = []
    corridors = []
    rooms = []
    towers = []
    stairs = []
    symbols = []
    routes = []
    characters = []
    particles = []
    footprints = []

    width = 0
    height = 0
    dpr = 1
    config = {}
    initialized = false
  }

  // ==================================================
  // PUBLIC API
  // ==================================================

  return {
    init,
    destroy,
  }
})()
