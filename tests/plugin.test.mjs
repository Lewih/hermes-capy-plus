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
    state: { busy: null }, // a fresh fake atom per mount()
    notify() {}
  }
}
const stubbed = source.replace(SDK_IMPORT, 'const { host, PALETTE_AREA } = globalThis.__capySdk')
const P = await import('data:text/javascript,' + encodeURIComponent(stubbed))

// A registered plugin against a fake ctx. Timers are recorded with a due time on Date.now()'s clock,
// not run: flush() runs the ones that are due, as the host would. busy is a nanostores-like atom
// (subscribe calls back at once), idle at mount. `asleep` gives ctx.pet.asleep (newer hosts) that start value;
// `react: false` drops ctx.pet.react (older hosts); another `slug` makes Capy Plus not the active pet.
function fakeAtom(value) {
  const listeners = new Set()
  const a = { value, get: () => a.value, set: v => listeners.forEach(fn => fn((a.value = v))) }
  a.subscribe = fn => (listeners.add(fn), fn(a.value), () => listeners.delete(fn))
  return a
}

async function mount({ asleep, react = true, slug = 'capy-plus' } = {}) {
  const busy = fakeAtom(false)
  const sleeping = asleep === undefined ? undefined : fakeAtom(asleep)
  const notified = []
  Object.assign(globalThis.__capySdk.host, {
    state: { busy },
    request: async () => ({ enabled: true, slug }),
    notify: n => notified.push(n)
  })
  const palette = {}
  const commands = {}
  const reacted = []
  let onInteract = () => undefined
  const handlers = {}
  const timers = []
  const intervals = []
  const said = []
  const cleared = []
  const store = new Map()
  const ctx = {
    storage: { get: (k, d) => (store.has(k) ? store.get(k) : d), set: (k, v) => store.set(k, v) },
    onDispose() {},
    register: c => void ((palette[c.id] = c.data.run), (commands[c.id] = c.data)),
    onEvent: (type, fn) => void (handlers[type] = fn),
    setTimeout: (fn, ms) => {
      const t = { fn, due: Date.now() + ms, live: true }
      timers.push(t)
      return () => void (t.live = false)
    },
    setInterval: () => {
      const t = { live: true }
      intervals.push(t)
      return () => void (t.live = false)
    },
    pet: {
      say: (text, opts) => said.push({ text, ...opts }), clear: id => cleared.push(id), visible: { get: () => true },
      onInteract: fn => void (onInteract = fn),
      ...(react && { react: (name, opts) => reacted.push({ name, ...opts }) }),
      ...(sleeping && { asleep: sleeping })
    }
  }
  P.default.register(ctx)
  await new Promise(resolve => setImmediate(resolve)) // pet.info.meta → active
  const emit = (type, payload, extra = {}) => handlers[type]?.({ type, payload, ...extra })
  const flush = () => timers.filter(t => t.live && t.due <= Date.now()).forEach(t => ((t.live = false), t.fn()))
  const interact = (kind, info = {}) => onInteract(kind, info)
  return { ctx, emit, flush, said, cleared, store, timers, intervals, busy, asleep: sleeping, palette, commands, reacted, notified, interact }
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

test('milestoneLine / coffeeLine: snack milestones; morning coffee on the first turn only', () => {
  assert.match(P.milestoneLine(25), /^That's 25 tasks today, /)
  assert.equal(P.milestoneLine(24), null)
  assert.ok(P.COFFEE.includes(P.coffeeLine(1, 8)))
  assert.equal(P.coffeeLine(1, 14), null)
  assert.equal(P.coffeeLine(2, 8), null)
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

test('isTestCommand spots common test runners, not look-alikes', () => {
  for (const cmd of ['pytest -q', 'cd repo && uv run pytest tests/', 'python3 -m pytest -x', 'npx vitest run',
    'npm test', 'npm run test -- --ci', 'pnpm test', 'yarn test', 'jest --ci', 'cargo test --all', 'go test ./...',
    'scripts/test.sh', './scripts/test.sh -q', 'node --test tests/', 'make test'])
    assert.ok(P.isTestCommand(cmd), cmd)
  for (const cmd of ['ls -la', 'cat latest.txt', 'echo testing', 'npm run build', 'pip install pytest',
    'npm install -D vitest', 'git commit -m "fix pytest config"', 'cat pytest.ini', 'vim jest.config.js', '', undefined])
    assert.ok(!P.isTestCommand(cmd), String(cmd))
})

const run = (command, result, extra = {}) => ({ tool_id: 'x', name: 'terminal', args: { command }, result, ...extra })

test('testOutcome reads the exit code / error flag of terminal test runs only', () => {
  assert.equal(P.testOutcome(run('pytest', { output: '1 failed', exit_code: 1, error: null })), 'fail')
  assert.equal(P.testOutcome(run('pytest', { output: '8 passed', exit_code: 0, error: null })), 'pass')
  assert.equal(P.testOutcome(run('pytest', { output: '', exit_code: 0, error: 'timed out' })), 'fail')
  assert.equal(P.testOutcome(run('pytest', 'raw text', { error: 'exit code 2' })), 'fail')
  assert.equal(P.testOutcome(run('ls', { exit_code: 1 })), null)
  assert.equal(P.testOutcome({ name: 'execute_code', args: { code: 'pytest' }, result: { exit_code: 1 } }), null)
  assert.equal(P.testOutcome({ ...run('pytest', { session_id: 'p1' }), args: { command: 'pytest', background: true } }), null)
  assert.equal(P.testOutcome({ name: 'terminal' }), null)
  assert.equal(P.testOutcome(undefined), null)
})

test('testStreakLine cheers at 2 failed runs in a row, then every 3rd more', () => {
  const fired = [1, 2, 3, 4, 5, 6, 7, 8].filter(n => P.testStreakLine(n))
  assert.deepEqual(fired, [2, 5, 8])
  assert.ok(P.TEST_STREAK.includes(P.testStreakLine(2)))
})

test('canRemark: 45 s since the last tool remark and 8 s since a mood bubble', () => {
  assert.ok(P.canRemark(100_000, 55_000, 92_000))
  assert.ok(!P.canRemark(100_000, 55_001, 0))
  assert.ok(!P.canRemark(100_000, 0, 92_001))
})

test('wiring: one patient line per tool call still running after 60 s', () =>
  withClock(1e12, async clock => {
    const pet = await mount()
    pet.emit('tool.start', { tool_id: 'slow', name: 'terminal', args: { command: 'make' } })
    assert.equal(pet.said.length, 1) // the usual "*tap tap*"
    pet.emit('tool.start', { tool_id: 'old', name: 'terminal', args: {} }, { replayed: true }) // no remark, no watch
    clock.now += P.LONG_RUN_MS - 1
    pet.flush()
    assert.equal(pet.said.length, 1)
    clock.now += 1
    pet.flush()
    assert.equal(pet.said.length, 2)
    assert.ok(P.LONG_RUN.includes(pet.said[1].text))
    assert.equal(pet.said[1].id, 'tool')
    for (let i = 0; i < 8; i++) (clock.now += P.LONG_RUN_RETRY_MS), pet.flush()
    assert.equal(pet.said.length, 2, 'never twice for the same call')
    pet.emit('tool.complete', run('make', { exit_code: 0 }, { tool_id: 'slow' }))
    assert.equal(pet.said.length, 2)
  }))

test('wiring: a call that finishes in time stays quiet; a throttled one waits its turn', () =>
  withClock(1e12, async clock => {
    const pet = await mount()
    pet.emit('tool.start', { tool_id: 'quick', name: 'terminal', args: { command: 'ls' } })
    clock.now += 30_000
    pet.emit('tool.complete', run('ls', { exit_code: 0 }, { tool_id: 'quick' }))
    pet.emit('tool.start', { tool_id: 'slow', name: 'web_extract', args: {} }) // throttled: no remark
    clock.now += 30_000
    pet.flush() // quick's check was cancelled; slow's is not due yet
    assert.equal(pet.said.length, 1)
    clock.now += 28_000
    pet.emit('tool.complete', { tool_id: 'other', name: 'read_file', error: 'boom' }) // a mood bubble
    clock.now += 2_000
    pet.flush() // slow is due, but the mood bubble is still fresh
    assert.equal(pet.said.length, 2)
    clock.now += P.LONG_RUN_RETRY_MS
    pet.flush()
    assert.ok(P.LONG_RUN.includes(pet.said.at(-1).text))
    assert.equal(pet.said.length, 3)
  }))

test('wiring: two failed test runs in a row get a cheer; a passing run resets the streak', () =>
  withClock(1e12, async clock => {
    const pet = await mount()
    const fail = run('pytest -q', { output: '1 failed', exit_code: 1, error: null })
    const pass = run('pytest -q', { output: '9 passed', exit_code: 0, error: null })
    pet.emit('tool.complete', fail)
    assert.ok(P.SAD.includes(pet.said.at(-1).text)) // the first red run is just a sad one
    pet.emit('tool.complete', run('cat x', { exit_code: 0 })) // other tools don't touch the test streak
    pet.emit('tool.complete', fail)
    assert.ok(P.TEST_STREAK.includes(pet.said.at(-1).text))
    pet.emit('tool.complete', pass)
    assert.ok(P.GREEN.includes(pet.said.at(-1).text)) // red→green
    pet.emit('tool.complete', fail)
    assert.ok(P.SAD.includes(pet.said.at(-1).text))
    pet.emit('tool.complete', fail)
    assert.ok(P.TEST_STREAK.includes(pet.said.at(-1).text))
    assert.equal(pet.said.length, 5)
  }))

test('wiring: test-streak line beats the bath line on the same event; bath still fires otherwise', () =>
  withClock(1e12, async () => {
    const pet = await mount()
    const failErr = run('npm test', { exit_code: 1 }, { error: 'exit code 1' })
    pet.emit('tool.complete', failErr)
    assert.ok(P.SAD.includes(pet.said.at(-1).text))
    pet.emit('tool.complete', failErr)
    assert.ok(P.TEST_STREAK.includes(pet.said.at(-1).text))
    pet.emit('tool.complete', failErr) // 3rd failed tool, test streak 3 (no cheer) → bath
    assert.ok(P.BATH.includes(pet.said.at(-1).text))
    assert.equal(pet.said.length, 3, 'one bubble per event')
  }))

test('toolFailed reads the result like the host does; "no match" exits are not failures', () => {
  const failed = [
    run('make build', { output: 'Error 2', exit_code: 2, error: null }),
    run('grep -r foo missing/', { exit_code: 2, error: 'No such file or directory' }), // grep's real error
    run('ls missing', { exit_code: 1 }),
    run('grep -q x a && false', { exit_code: 1 }), // the last command decides
    { name: 'read_file', result: { error: 'File not found' } },
    { name: 'patch', result: { success: false, error: 'old_string not found' } },
    { name: 'web_extract', error: 'timeout' } // hosts that flag it themselves
  ]
  const fine = [
    run('grep -q TODO src/a.py', { exit_code: 1, error: null }),
    run('cat log | rg panic', { exit_code: 1 }),
    run('diff -u a b', { exit_code: 1 }),
    run('test -f x', { exit_code: 1 }),
    run('/usr/bin/cmp a b', { exit_code: 1 }),
    run('make', { exit_code: 0, error: null }),
    { name: 'web_extract', result: { results: [{ error: null }] } }, // a per-item error is data
    { name: 'read_file', result: { guardrail_refusal: true, error: 'already read' } }, // a harness refusal
    { name: 'terminal', result: 'plain text' },
    { name: 'terminal' },
    undefined
  ]
  for (const p of failed) assert.equal(P.toolFailed(p), true, JSON.stringify(p))
  for (const p of fine) assert.equal(P.toolFailed(p), false, JSON.stringify(p))
})

test('wiring: the bath line fires on 3 real failures in a row (exit codes, no top-level flag needed)', () =>
  withClock(1e12, async () => {
    const pet = await mount()
    const broke = run('make build', { output: 'Error 2', exit_code: 2, error: null })
    pet.emit('tool.complete', broke)
    pet.emit('tool.complete', run('grep -q TODO src', { exit_code: 1, error: null })) // no match: resets, quiet
    pet.emit('tool.complete', broke)
    pet.emit('tool.complete', broke)
    assert.equal(pet.said.length, 3)
    assert.ok(pet.said.every(s => P.SAD.includes(s.text)))
    pet.emit('tool.complete', broke)
    assert.ok(P.BATH.includes(pet.said.at(-1).text))
  }))

test('wiring: with ctx.pet.asleep the snoring follows the sprite, never a timer of its own', () =>
  withClock(1e12, async clock => {
    const pet = await mount({ asleep: false })
    const snores = () => pet.said.filter(s => s.id === 'sleep').length
    clock.now += 10 * 60_000
    pet.flush()
    assert.equal(snores(), 0, 'an awake sprite never snores, however long it idles')
    pet.asleep.set(true)
    assert.equal(snores(), 1, 'snores as soon as it dozes off')
    assert.ok(pet.intervals.at(-1).live)
    pet.asleep.set(false) // woken by anything, heard or not
    assert.ok(!pet.intervals.at(-1).live)
    assert.equal(pet.cleared.at(-1), 'sleep')
    pet.interact('poke', { asleep: false })
    clock.now += 10 * 60_000
    pet.flush()
    assert.equal(snores(), 1, 'a touch does not start a countdown either')
  }))

test('wiring: petting the capybara mid-run (⌘K, a poke, a mid-turn message) never starts the snoring', () =>
  withClock(1e12, async clock => {
    const pet = await mount()
    const snored = () => pet.said.some(s => s.id === 'sleep')
    const later = () => ((clock.now += 10 * 60_000), pet.flush())
    pet.busy.set(true)
    pet.palette.pet()
    later()
    assert.ok(!snored(), '⌘K Pet the capybara mid-run')
    pet.palette.feed()
    later()
    assert.ok(!snored(), '⌘K Feed the capybara mid-run')
    pet.interact('poke')
    later()
    assert.ok(!snored(), 'poke mid-run')
    pet.emit('message.complete', {})
    later()
    assert.ok(!snored(), 'message.complete mid-run')
    pet.busy.set(false)
    later()
    assert.ok(snored(), 'naps once the turn is over')
  }))

test('wiring: ⌘K Feed the capybara munches (row-name reaction where the host has it) and counts a snack', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 5, 10, 14, 0) })
  const pet = await mount()
  assert.equal(pet.commands.feed.id, 'capy-plus.feed')
  for (const k of ['feed', 'snack', 'capy', 'food']) assert.ok(pet.commands.feed.keywords.includes(k), k)
  pet.palette.feed()
  assert.ok(P.FED.includes(pet.said.at(-1).text))
  for (const line of P.FED) assert.match(line, /🌿/, 'the munching row shows grass, so every line is about grass')
  assert.deepEqual(pet.reacted, [{ name: 'munching', ms: 3000 }])
  assert.equal(pet.store.get('stats').snacks, 1)
  const old = await mount({ react: false }) // older hosts: no ctx.pet.react, still a bubble
  old.palette.feed()
  assert.ok(P.FED.includes(old.said.at(-1).text))
  const other = await mount({ slug: 'someone-else' })
  other.palette.feed()
  assert.equal(other.said.length, 0)
  assert.equal(other.reacted.length, 0)
  assert.equal(other.notified.at(-1).kind, 'info')
  assert.equal(other.store.get('stats'), undefined, 'no snack for a pet that is not on screen')
})

test('gitLine: a successful foreground git commit / push as the last command', () => {
  assert.ok(P.COMMITTED.includes(P.gitLine(run('git add -A && git commit -m "wip"', { exit_code: 0 }))))
  assert.ok(P.SHIPPED.includes(P.gitLine(run('git push origin main', { exit_code: 0, error: null }))))
  assert.ok(P.SHIPPED.includes(P.gitLine(run('cd repo; git -C sub push', { exit_code: 0 }))))
  const quiet = [
    run('git commit --dry-run', { exit_code: 0 }),
    run('git push --dry-run origin main', { exit_code: 0 }),
    run('git commit -m x', { exit_code: 1 }), // nothing to commit
    run('git commit -m x && make', { exit_code: 0 }), // the last command decides
    run('git status', { exit_code: 0 }),
    run('echo git push', { exit_code: 0 }),
    { ...run('git push', { session_id: 'p1' }), args: { command: 'git push', background: true } },
    { name: 'execute_code', args: { command: 'git push' }, result: {} },
    undefined
  ]
  for (const p of quiet) assert.equal(P.gitLine(p), null, JSON.stringify(p))
})

test('wiring: git commit / push lines on success only, one bubble per event', () =>
  withClock(1e12, async () => {
    const pet = await mount()
    pet.emit('tool.complete', run('git commit -m wip', { exit_code: 0 }))
    assert.ok(P.COMMITTED.includes(pet.said.at(-1).text))
    pet.emit('tool.complete', run('git push', { exit_code: 1, error: 'rejected' }))
    assert.ok(P.SAD.includes(pet.said.at(-1).text))
    pet.emit('tool.complete', run('git push', { exit_code: 0 }))
    assert.ok(P.SHIPPED.includes(pet.said.at(-1).text))
    pet.emit('tool.complete', run('git push', { exit_code: 0 }), { replayed: true })
    assert.equal(pet.said.length, 3)
  }))

test('wiring: a passing test run right after 2+ red ones cheers and jumps; after 1 red run it stays quiet', () =>
  withClock(1e12, async () => {
    const pet = await mount()
    const fail = run('pytest -q', { output: '1 failed', exit_code: 1, error: null })
    const pass = run('pytest -q', { output: '9 passed', exit_code: 0, error: null })
    pet.emit('tool.complete', fail) // SAD
    pet.emit('tool.complete', pass) // quiet: one red run is no comeback
    assert.equal(pet.said.length, 1)
    pet.emit('tool.complete', fail) // SAD
    pet.emit('tool.complete', fail) // TEST_STREAK
    pet.emit('tool.complete', pass)
    assert.ok(P.GREEN.includes(pet.said.at(-1).text))
    assert.deepEqual(pet.reacted, [{ name: 'jump' }])
    pet.emit('tool.complete', pass) // the streak was reset
    assert.equal(pet.said.length, 4)
  }))

test('bumpStats / statsLine: per-day counters that reset when the day changes', () => {
  const s = P.bumpStats(null, '2026-12-03', { tools: 1, failed: 1 })
  assert.deepEqual(s, { day: '2026-12-03', tools: 1, failed: 1, tests: 0, snacks: 0 })
  assert.deepEqual(P.bumpStats(s, '2026-12-03', { tools: 1, tests: 1 }), { day: '2026-12-03', tools: 2, failed: 1, tests: 1, snacks: 0 })
  assert.deepEqual(P.bumpStats(s, '2026-12-04', { snacks: 1 }), { day: '2026-12-04', tools: 0, failed: 0, tests: 0, snacks: 1 })
  const day = '2026-12-03'
  assert.equal(P.statsLine({ day, tools: 85, failed: 3, tests: 4, snacks: 2 }, { day, turns: 12 }, day),
    'Today: 12 turns · 85 tools · 3 failed · 4 test runs · 2 snacks 🍉')
  assert.equal(P.statsLine({ day, tools: 1, failed: 0, tests: 1, snacks: 1 }, { day, turns: 1 }, day),
    'Today: 1 turn · 1 tool · 0 failed · 1 test run · 1 snack 🍉')
  assert.equal(P.statsLine(s, { day, turns: 5 }, '2026-12-04'), 'Today: 0 turns · 0 tools · 0 failed · 0 test runs · 0 snacks 🍉')
  assert.equal(P.statsLine(null, null, day), 'Today: 0 turns · 0 tools · 0 failed · 0 test runs · 0 snacks 🍉')
})

test('wiring: ⌘K today\'s stats counts live turns, tools, failures, test runs and snacks; replays never count', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 5, 10, 14, 0) })
  const pet = await mount()
  assert.equal(pet.commands.stats.id, 'capy-plus.stats')
  pet.emit('message.complete', {})
  pet.emit('message.complete', {}, { replayed: true })
  pet.emit('tool.complete', run('ls', { exit_code: 0 }))
  pet.emit('tool.complete', run('pytest', { exit_code: 1 }))
  pet.emit('tool.complete', run('pytest', { exit_code: 1 }), { replayed: true })
  pet.palette.feed()
  pet.palette.stats()
  assert.equal(pet.said.at(-1).text, 'Today: 1 turn · 2 tools · 1 failed · 1 test run · 1 snack 🍉')
  assert.equal(pet.said.at(-1).ttlMs, 8000)
  t.mock.timers.setTime(new Date(2026, 5, 11, 9, 0).getTime())
  pet.palette.stats()
  assert.equal(pet.said.at(-1).text, 'Today: 0 turns · 0 tools · 0 failed · 0 test runs · 0 snacks 🍉')
  const other = await mount({ slug: 'someone-else' })
  other.palette.stats()
  assert.equal(other.said.length, 0)
  assert.deepEqual(other.notified.at(-1), { kind: 'info', message: 'Today: 0 turns · 0 tools · 0 failed · 0 test runs · 0 snacks 🍉' })
})

test('stretchDue: 50 min into a session, at most once an hour', () => {
  const m = 60_000
  assert.ok(!P.stretchDue(49 * m, 0, -Infinity))
  assert.ok(P.stretchDue(50 * m, 0, -Infinity))
  assert.ok(!P.stretchDue(100 * m, 0, 41 * m))
  assert.ok(P.stretchDue(101 * m, 0, 41 * m))
  assert.ok(!P.stretchDue(1e12, null, -Infinity), 'no session yet')
})

test('wiring: a stretch line after 50 min of near-continuous work, once an hour, below milestones', async t => {
  const start = new Date(2026, 5, 10, 14, 0).getTime()
  t.mock.timers.enable({ apis: ['Date'], now: start })
  const at = min => t.mock.timers.setTime(start + min * 60_000)
  const stretched = pet => P.STRETCH.includes(pet.said.at(-1).text)
  const pet = await mount()
  pet.busy.set(true)
  at(30), pet.busy.set(false)
  at(35), pet.busy.set(true) // a 5 min gap keeps the session going
  at(49), pet.emit('message.complete', {})
  assert.ok(!stretched(pet))
  pet.store.set('tally', { day: '2026-06-10', turns: 9 })
  at(51), pet.emit('message.complete', {})
  assert.match(pet.said.at(-1).text, /^That's 10 tasks today/, 'a snack milestone keeps its turn')
  at(52), pet.emit('message.complete', {})
  assert.ok(stretched(pet), 'the stretch takes the next turn')
  at(100), pet.emit('message.complete', {})
  assert.ok(!stretched(pet), 'at most once an hour')
  at(112), pet.emit('message.complete', {})
  assert.ok(stretched(pet))

  const fresh = await mount()
  fresh.busy.set(true)
  at(40), fresh.busy.set(false)
  at(51), fresh.busy.set(true) // 11 min off: a new session
  at(95), fresh.emit('message.complete', {})
  assert.ok(!stretched(fresh))
  at(101), fresh.emit('message.complete', {})
  assert.ok(stretched(fresh))
})

test('wiring: ⌘K toggle stretch reminders (on by default) confirms with a bubble', async t => {
  const start = new Date(2026, 5, 10, 14, 0).getTime()
  t.mock.timers.enable({ apis: ['Date'], now: start })
  const pet = await mount()
  assert.equal(pet.commands.stretch.id, 'capy-plus.stretch')
  pet.palette.stretch()
  assert.equal(pet.store.get('stretch'), false)
  assert.equal(pet.said.length, 1)
  pet.busy.set(true)
  t.mock.timers.setTime(start + 55 * 60_000)
  pet.emit('message.complete', {})
  assert.ok(!P.STRETCH.includes(pet.said.at(-1).text))
  pet.palette.stretch()
  assert.equal(pet.store.get('stretch'), true)
  pet.emit('message.complete', {})
  assert.ok(P.STRETCH.includes(pet.said.at(-1).text))
})

test('wiring: a turn that ends without message.complete (interrupted) forgets its running calls', () =>
  withClock(1e12, async clock => {
    const pet = await mount()
    pet.busy.set(true)
    pet.emit('tool.start', { tool_id: 'cut', name: 'terminal', args: { command: 'make' } })
    clock.now += 5_000
    pet.busy.set(false) // stopped: no tool.complete, no message.complete
    clock.now += P.LONG_RUN_MS
    pet.flush()
    assert.ok(!pet.said.some(s => P.LONG_RUN.includes(s.text)), 'no "Still going…" about a dead call')
  }))
