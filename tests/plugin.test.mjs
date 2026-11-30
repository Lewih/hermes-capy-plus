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

test('December mixes snowy lines into the ambient ones (local date)', () => {
  const dec = new Date(2026, 11, 1, 0, 0)
  const nov = new Date(2026, 10, 30, 23, 59)
  assert.deepEqual(P.happyLines(nov), P.HAPPY)
  assert.deepEqual(P.sleepyLines(nov), P.SLEEPY)
  assert.deepEqual(P.happyLines(dec), [...P.HAPPY, ...P.SNOW_HAPPY])
  assert.deepEqual(P.sleepyLines(new Date(2026, 11, 31, 23, 59)), [...P.SLEEPY, ...P.SNOW_SLEEPY])
  assert.deepEqual(P.happyLines(new Date(2027, 0, 1)), P.HAPPY)
})

test('seasonalLine: New Year\'s Eve from 18:00 on 31 Dec, happy new year on 1 Jan, once each', () => {
  assert.equal(P.seasonalLine(new Date(2026, 11, 31, 17, 59), ''), null)
  const nye = P.seasonalLine(new Date(2026, 11, 31, 18, 0), '')
  assert.equal(nye.key, 'nye-2026')
  assert.ok(P.NYE.includes(nye.line))
  assert.equal(P.seasonalLine(new Date(2026, 11, 31, 23, 50), 'nye-2026'), null)
  const ny = P.seasonalLine(new Date(2027, 0, 1, 0, 5), 'nye-2026')
  assert.equal(ny.key, 'newyear-2027')
  assert.ok(P.NEW_YEAR.includes(ny.line))
  assert.equal(P.seasonalLine(new Date(2027, 0, 1, 15), 'newyear-2027'), null)
  assert.equal(P.seasonalLine(new Date(2027, 0, 2, 9), ''), null)
  assert.equal(P.seasonalLine(new Date(2026, 11, 24, 20), ''), null)
})

test('wiring: the New Year\'s Eve line shows once, on the first finished turn after 18:00', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 31, 18, 30) })
  const pet = await mount()
  pet.emit('message.complete', {})
  assert.ok(P.NYE.includes(pet.said.at(-1).text))
  pet.emit('message.complete', {})
  assert.ok(P.happyLines(new Date()).includes(pet.said.at(-1).text))
  t.mock.timers.setTime(new Date(2027, 0, 1, 10, 0).getTime())
  pet.emit('message.complete', {})
  assert.ok(P.NEW_YEAR.includes(pet.said.at(-1).text), 'beats the morning coffee')
})

test('wiring: a snack milestone keeps its turn; the seasonal line waits for the next one', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 31, 19, 0) })
  const pet = await mount()
  pet.store.set('tally', { day: '2026-12-31', turns: 9 })
  pet.emit('message.complete', {})
  assert.match(pet.said.at(-1).text, /^That's 10 tasks today/)
  pet.emit('message.complete', {})
  assert.ok(P.NYE.includes(pet.said.at(-1).text))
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
