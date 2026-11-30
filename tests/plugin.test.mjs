// desktop/plugin.js under node:test (no npm deps): its pure helpers, plus the event wiring through a
// fake ctx. The desktop host rewrites '@hermes/plugin-sdk' to a live shim before import; here the
// import line is swapped for a stub and the module is loaded from a data: URL.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const SDK_IMPORT = /^import \{ host, PALETTE_AREA \} from '@hermes\/plugin-sdk'$/m
const source = readFileSync(new URL('../desktop/plugin.js', import.meta.url), 'utf8')
assert.match(source, SDK_IMPORT, 'plugin.js must keep its single @hermes/plugin-sdk import')

globalThis.document = { getElementById: () => null, createElement: () => ({}), head: { appendChild() {} } }
globalThis.__capySdk = {
  PALETTE_AREA: 'palette',
  host: {
    request: async () => ({ enabled: true, slug: 'capy-plus' }),
    state: { busy: { subscribe: () => () => undefined, get: () => true } },
    notify() {}
  }
}
const stubbed = source.replace(SDK_IMPORT, 'const { host, PALETTE_AREA } = globalThis.__capySdk')
const P = await import('data:text/javascript,' + encodeURIComponent(stubbed))

// A registered plugin against a fake ctx. Timers are recorded, not run: fire them with tick().
async function mount() {
  const handlers = {}
  const timers = []
  const said = []
  const store = new Map()
  const ctx = {
    storage: { get: (k, d) => (store.has(k) ? store.get(k) : d), set: (k, v) => store.set(k, v) },
    onDispose() {},
    register() {},
    onEvent: (type, fn) => void (handlers[type] = fn),
    setTimeout: (fn, ms) => {
      const t = { fn, ms, live: true }
      timers.push(t)
      return () => void (t.live = false)
    },
    setInterval: () => () => undefined,
    pet: { say: (text, opts) => said.push({ text, ...opts }), clear() {}, visible: { get: () => true } }
  }
  P.default.register(ctx)
  await new Promise(resolve => setImmediate(resolve)) // pet.info.meta → active
  const emit = (type, payload, extra = {}) => handlers[type]?.({ type, payload, ...extra })
  // Run (once) every live timer of exactly `ms`, as the host would after that delay.
  const tick = ms => timers.filter(t => t.live && t.ms === ms).forEach(t => ((t.live = false), t.fn()))
  return { ctx, emit, tick, said, store, timers }
}

function withClock(start, fn) {
  const real = Date.now
  const clock = { now: start }
  Date.now = () => clock.now
  return Promise.resolve(fn(clock)).finally(() => (Date.now = real))
}

test('toolLines matches tool families and ignores unknown tools', () => {
  assert.ok(P.toolLines('web_search').includes('sniff sniff 🔍'))
  assert.ok(P.toolLines('terminal').includes('*tap tap*'))
  assert.equal(P.toolLines('todo'), undefined)
  assert.equal(P.toolLines(undefined), undefined)
})

test('bumpTally counts turns per local day', () => {
  assert.equal(P.dayKey(new Date(2026, 11, 3, 9)), '2026-12-03')
  const one = P.bumpTally(null, '2026-12-03')
  assert.deepEqual(P.bumpTally(one, '2026-12-03'), { day: '2026-12-03', turns: 2 })
  assert.deepEqual(P.bumpTally({ day: '2026-12-02', turns: 9 }, '2026-12-03'), { day: '2026-12-03', turns: 1 })
})

test('turnLine: snack milestones, morning coffee on the first turn, else nothing', () => {
  assert.match(P.turnLine(25, 15), /^That's 25 tasks today, /)
  assert.ok(P.COFFEE.includes(P.turnLine(1, 8)))
  assert.equal(P.turnLine(1, 14), null)
  assert.equal(P.turnLine(2, 8), null)
})

test('wiring: a tool remark on tool.start, then the 45 s throttle', () =>
  withClock(1e12, async clock => {
    const pet = await mount()
    pet.emit('tool.start', { tool_id: 't1', name: 'terminal', args: { command: 'ls' } })
    assert.equal(pet.said.length, 1)
    assert.equal(pet.said[0].id, 'tool')
    clock.now += 10_000
    pet.emit('tool.start', { tool_id: 't2', name: 'read_file', args: {} })
    assert.equal(pet.said.length, 1)
    pet.emit('tool.start', { tool_id: 't3', name: 'terminal', args: {} }, { replayed: true })
    assert.equal(pet.said.length, 1)
  }))
