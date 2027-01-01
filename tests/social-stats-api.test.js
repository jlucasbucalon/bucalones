import assert from 'node:assert/strict'
import test from 'node:test'

// Lógica de decisão do contador (api/social-stats.mjs), sem rede:
// cache fresco não chama, cache velho chama, sem orçamento não
// chama, backoff (429) segura a próxima tentativa.
const { decideRefresh } = await import(
  new URL(`../api/social-stats.mjs?test=${Date.now()}`, import.meta.url)
)

const CFG = { intervalMs: 72 * 60 * 60 * 1000, callBudget: 45 }
const NOW = new Date('2027-02-10T12:00:00.000Z').getTime()

function cache(overrides = {}) {
  return {
    followers: { instagram: 103, tiktok: 170, youtube: 64 },
    total: 337,
    updatedAt: '2027-02-10T11:00:00.000Z',
    lastRefreshAt: '2027-02-10T11:00:00.000Z',
    lastAttemptAt: '2027-02-10T11:00:00.000Z',
    nextAttemptAfter: null,
    usageMonth: '2027-02',
    monthlyRefreshes: 3,
    callsThisCycle: 9,
    rateLimited: false,
    ...overrides,
  }
}

test('cache fresco (1h) não chama a API', () => {
  const decision = decideRefresh(cache(), NOW, CFG)
  assert.equal(decision.shouldRefresh, false)
  assert.equal(decision.reason, 'interval')
})

test('cache velho (73h) com orçamento chama a API', () => {
  const decision = decideRefresh(
    cache({
      updatedAt: '2027-02-07T11:00:00.000Z',
      lastRefreshAt: '2027-02-07T11:00:00.000Z',
    }),
    NOW,
    CFG
  )
  assert.equal(decision.shouldRefresh, true)
})

test('sem orçamento no ciclo não chama, mesmo com cache velho', () => {
  const decision = decideRefresh(
    cache({
      updatedAt: '2027-02-01T11:00:00.000Z',
      lastRefreshAt: '2027-02-01T11:00:00.000Z',
      callsThisCycle: 43,
    }),
    NOW,
    CFG
  )
  assert.equal(decision.shouldRefresh, false)
  assert.equal(decision.reason, 'budget')
})

test('orçamento exato para a leva inteira ainda chama', () => {
  const decision = decideRefresh(
    cache({
      updatedAt: '2027-02-01T11:00:00.000Z',
      lastRefreshAt: '2027-02-01T11:00:00.000Z',
      callsThisCycle: 42,
    }),
    NOW,
    CFG
  )
  assert.equal(decision.shouldRefresh, true)
})

test('backoff após 429 segura a tentativa mesmo com cache velho', () => {
  const decision = decideRefresh(
    cache({
      updatedAt: '2027-02-01T11:00:00.000Z',
      lastRefreshAt: '2027-02-01T11:00:00.000Z',
      nextAttemptAfter: '2027-02-12T12:00:00.000Z',
      rateLimited: true,
    }),
    NOW,
    CFG
  )
  assert.equal(decision.shouldRefresh, false)
  assert.equal(decision.reason, 'backoff')
})

test('virada de mês zera a contagem de chamadas do ciclo', () => {
  const decision = decideRefresh(
    cache({
      updatedAt: '2027-01-28T11:00:00.000Z',
      lastRefreshAt: '2027-01-28T11:00:00.000Z',
      usageMonth: '2027-01',
      callsThisCycle: 45,
    }),
    NOW,
    CFG
  )
  assert.equal(decision.shouldRefresh, true)
})

test('a conta fecha: 72h em 31 dias gasta no máximo 33 chamadas', () => {
  const refreshesPerMonth = Math.ceil((31 * 24) / 72)
  assert.ok(refreshesPerMonth * 3 <= 45)
  assert.ok(refreshesPerMonth * 3 < 50)
})
