/**
 * Capy Plus — desktop half: comic-book speech bubbles over the core pet while Capy Plus is the
 * active pet (turn, tool, git, nap, seasonal, stretch and pointer lines; the README lists them all).
 * The bubble is the host's own (ctx.pet.say); this plugin only restyles ITS bubble (scoped to
 * data-pet-plugin="capy-plus") with an injected <style> removed on dispose (⌘K toggles it).
 * Plain ESM, loaded uncompiled: only @hermes/plugin-sdk / react resolve, no relative imports.
 */

import { host, PALETTE_AREA } from '@hermes/plugin-sdk'

const ID = 'capy-plus'
const SLUG = 'capy-plus'
// A beat after pet.json's sleep.afterSeconds (300), so the snoring starts once the sprite is asleep.
const NAP_AFTER_MS = (300 + 5) * 1000
const SNORE_EVERY_MS = 25 * 1000
const STYLE_ID = 'capy-plus-comic-bubble'

const HAPPY = ['POW! Nailed it!', 'KA-CHING!', 'BOOM! Done!', 'WHEEE! ✨', 'SQUEAK SQUEAK!', 'TA-DAAA!', 'Cache hit! 💥']
const SAD = ['WAAAH! 😭', '*BONK* ouch…', 'NOOO! 💧', 'Sniff… it broke…', 'KRAK! 💢']
const SLEEPY = ['ZZZ…', 'zzzZZZ… 💤', '*SNORE*', 'Mmm… oranges… 🍊']
const PETTED = ['PURRR! 🧡', 'More scratches!', 'HEHEHE!', 'You are my favourite human!', '*happy wiggle*']
const SNACKS = ['snack time? 🍉', 'watermelon break? 🍉', 'orange o\'clock? 🍊', 'grass buffet? 🌿', 'pumpkin party? 🎃', 'corn on the cob? 🌽']
const BATH = ['I need a bath… 🛁', 'Three bonks in a row… 🛁', 'Hot spring, please… ♨️']
const COFFEE = ['Coffee first? ☕', 'Morning! Is that coffee? ☕', '*yawn* …coffee? ☕']
const POKED = ['SQUEAK!', 'SQUEAK!', ...PETTED]
const INTERACT_LINES = { poke: POKED, pickup: ['Wheee?!', 'Put me down!'], land: ['Oof!', '*dizzy*'] }
const WOKEN_LINES = { // woken from the onsen nap (hosts that pass { asleep })
  poke: ['Five more minutes… 😾', 'Hey! I was napping!', '*grumbles in yuzu*'],
  pickup: ['Wha—? Put me back in the bath!', 'Hey! My bath! ♨️']
}
const INTERACT_EVERY_MS = 1500 // a flurry of clicks/drags gets one bubble, not a flicker
const LATE = ["It's late, go to bed 🌙", 'Past midnight… bedtime? 🌙', 'Even capybaras sleep… 💤🌙']
// December only (local date), mixed into HAPPY / SLEEPY. The Santa hat itself comes from the sheet.
const SNOW_HAPPY = ['Let it snow! ❄️', 'POW! Snowball! ☃️', 'Done! Hot cocoa time? ☕❄️', 'Snowflake on my nose! ❄️']
const SNOW_SLEEPY = ['ZZZ… ❄️', '*snow on my yuzu* zzz… ❄️', 'zzz… cozy snowfall… 🌨️']
const NYE = ['Almost midnight! Party hat ready? 🎉', 'Last tasks of the year! 🥂', 'Countdown soon! SQUEAK! 🎆']
const NEW_YEAR = ['Happy New Year! 🎉🦫', 'Happy New Year! More oranges this year 🍊', 'New year, same chill capy ✨']
const TOOL_LINES = [
  [/^(web_|browser)/, ['sniff sniff 🔍', '*nose twitch* 🔍', 'Ooh, the internet!', 'Fetching! 🐾']],
  [/^(terminal|execute_code)$/, ['*tap tap*', 'clackety-clack ⌨️', 'beep boop…']],
  [/^(write_file|patch)$/, ['scribble…', '*scribble scribble* ✏️', 'Writing it down!']],
  [/^(read_file|search_files)$/, ['reading… 📖', '*page flip* 📖', 'hmm, let me look… 👀']],
  [/^delegate_task$/, ['calling my friends!', 'Squad, assemble! 🦫🦫', 'Backup is coming!']]
]
const MILESTONES = [10, 25, 50, 100]
const TOOL_EVERY_MS = 45 * 1000
const MOOD_QUIET_MS = 8 * 1000 // longer than any mood ttl, so a tool remark never lands on a mood bubble
// One tool call still running after LONG_RUN_MS: one patient line (shares the tool-remark throttle;
// when throttled, re-checked every LONG_RUN_RETRY_MS while the call runs). clarify waits on the user.
const LONG_RUN_MS = 60 * 1000
const LONG_RUN_RETRY_MS = 15 * 1000
const LONG_RUN_SKIP = /^clarify$/
const LONG_RUN = ["Still going… I'll wait in the hot spring ♨️", "Take your time, I'm soaking 🛁", 'Patience is a capybara virtue… ♨️', '*soaks patiently* ♨️🍊']
// Failed test runs in a row (terminal test commands only): a cheer at 2, then every 3rd more.
const TEST_STREAK = ["Red again? You've got this! 💪", 'Grumpy tests today. One more go! 🍊', 'Every red test is a clue 🔍', "Deep breath… we'll get them 🌿"]
const TEST_CMD = new RegExp([
  String.raw`\b(pytest|vitest|jest|mocha|tox|nox|rspec|phpunit)\b(?!\.)`, // not pytest.ini / jest.config.js
  String.raw`\b(npm|pnpm|yarn|bun|deno)\s+(run\s+)?test\b`,
  String.raw`\bcargo\s+(test|nextest)\b`, String.raw`\bgo\s+test\b`, String.raw`\bpython3?\s+-m\s+(pytest|unittest)\b`,
  String.raw`\bnode\s+--test\b`, String.raw`\bmake\s+(test|check)\b`, String.raw`(^|[\s/])test\.sh\b`
].join('|'))
const NOT_TEST_CMD = /^\s*git\s|\b(install|add|uninstall|remove)\b/ // "pip install pytest", commit messages
// A passing run right after 2+ red ones (read before the reset).
const GREEN = ['All green! 🎉', 'Fixed it! SQUEAK! ✨', 'Green at last! 🌿🎉', "Told you we'd get them! 💚"]
const COMMITTED = ['Committed! 📦', 'Snapshot saved! 📸', 'Into the box it goes! 📦', '*stamps it* Committed! ✍️']
const SHIPPED = ['Shipped! 🚀', 'WHOOSH! Off it goes 🚀', 'To the cloud! ☁️', 'Pushed! SQUEAK! 🚀']
const GIT_CMD = /^\s*git\s+(?:-C\s+\S+\s+)?(commit|push)\b(?!.*--dry-run)/
// The munching row shows a blade of grass, so the lines stay on grass.
const FED = ['Fresh grass! 🌿', 'Nom nom nom 🌿', 'Crunchy greens! 🌿', '*happy munching* 🌿']
// Stretch: a session is turns with gaps of at most SESSION_GAP_MS; one line 50 min in, at most hourly.
const STRETCH = ['Stretch break? 🧘', 'Big capybara stretch! Your turn? 🧘', 'Paws up, shoulders back! 🧘', 'A little walk? I\'ll guard the code 🐾']
const STRETCH_AFTER_MS = 50 * 60 * 1000
const STRETCH_EVERY_MS = 60 * 60 * 1000
const SESSION_GAP_MS = 10 * 60 * 1000

const pick = list => list[Math.floor(Math.random() * list.length)]
const toolLines = name => (TOOL_LINES.find(([re]) => re.test(name || '')) || [])[1]
const pad = n => String(n).padStart(2, '0')
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const bumpTally = (tally, day) => ({ day, turns: tally?.day === day ? tally.turns + 1 : 1 })
const milestoneLine = turns => (MILESTONES.includes(turns) ? `That's ${turns} tasks today, ${pick(SNACKS)}` : null)
const coffeeLine = (turns, hour) => (turns === 1 && hour >= 6 && hour < 11 ? pick(COFFEE) : null)

const canRemark = (now, toolAt, moodAt) => now - toolAt >= TOOL_EVERY_MS && now - moodAt >= MOOD_QUIET_MS
const isTestCommand = cmd => typeof cmd === 'string' && TEST_CMD.test(cmd) && !NOT_TEST_CMD.test(cmd)
// Exit 1 from these means "no match" / "differs" / "false", not a broken command.
const QUIET_EXIT_1 = /^\s*(?:\S*\/)?(grep|egrep|fgrep|rg|ag|diff|cmp|test|\[)(\s|$)/
const lastCommand = cmd => String(cmd ?? '').split(/\|\||&&|[|;]/).pop()
// The gateway's tool.complete has no top-level `error`: its verdict rides in `result`, judged by
// its top-level shape only, as the host's own failure check does (terminal: { output, exit_code, error }).
const toolFailed = payload => {
  if (payload?.error || payload?.is_error === true) return true
  const r = payload?.result
  if (!r || typeof r !== 'object' || r.guardrail_refusal === true) return false
  if (typeof r.exit_code === 'number' && r.exit_code !== 0)
    return !(r.exit_code === 1 && QUIET_EXIT_1.test(lastCommand(payload.args?.command)))
  return (typeof r.error === 'string' && r.error.trim() !== '') || r.success === false
}
// 'fail' | 'pass' for a finished foreground terminal test run, else null (not a test: leaves the streak alone).
const testOutcome = payload => {
  const args = payload?.args
  if (!args || payload.name !== 'terminal' || args.background || !isTestCommand(args.command)) return null
  return toolFailed(payload) ? 'fail' : 'pass'
}
const testStreakLine = streak => (streak >= 2 && (streak - 2) % 3 === 0 ? pick(TEST_STREAK) : null)
// A line for a successful foreground terminal call whose last command is a real git commit / push.
const gitLine = payload => {
  const args = payload?.args
  if (payload?.name !== 'terminal' || !args || args.background || toolFailed(payload)) return null
  const verb = lastCommand(args.command).match(GIT_CMD)?.[1]
  return verb ? pick(verb === 'commit' ? COMMITTED : SHIPPED) : null
}

// Per-day counters for ⌘K today's stats (turns stay in 'tally').
const todayStats = (stats, day) => (stats?.day === day ? stats : { day, tools: 0, failed: 0, tests: 0, snacks: 0 })
const bumpStats = (stats, day, inc) => {
  const s = { ...todayStats(stats, day) }
  for (const [k, n] of Object.entries(inc)) s[k] += n
  return s
}
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
const statsLine = (stats, tally, day) => {
  const s = todayStats(stats, day)
  const turns = tally?.day === day ? tally.turns : 0
  return `Today: ${count(turns, 'turn')} · ${count(s.tools, 'tool')} · ${s.failed} failed · ${count(s.tests, 'test run')} · ${count(s.snacks, 'snack')} 🍉`
}
const stretchDue = (now, sessionAt, stretchAt) =>
  sessionAt !== null && now - sessionAt >= STRETCH_AFTER_MS && now - stretchAt >= STRETCH_EVERY_MS

// Date logic takes `now` (local time) so tests can pin it.
const isDecember = now => now.getMonth() === 11
const happyLines = (now = new Date()) => (isDecember(now) ? [...HAPPY, ...SNOW_HAPPY] : HAPPY)
const sleepyLines = (now = new Date()) => (isDecember(now) ? [...SLEEPY, ...SNOW_SLEEPY] : SLEEPY)
// Once-a-year lines: { key, line } unless `seen` (the last key shown, kept in storage) already matches.
const seasonalLine = (now, seen) => {
  const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()]
  const due =
    m === 11 && d === 31 && now.getHours() >= 18 ? { key: `nye-${y}`, lines: NYE }
    : m === 0 && d === 1 ? { key: `newyear-${y}`, lines: NEW_YEAR }
    : null
  return due && due.key !== seen ? { key: due.key, line: pick(due.lines) } : null
}

// Named exports are for tests/plugin.test.mjs only; the host reads just the default export
// (and refuses relative imports, so the helpers stay in this file).
export { HAPPY, SAD, SLEEPY, BATH, COFFEE, SNACKS, SNOW_HAPPY, SNOW_SLEEPY, NYE, NEW_YEAR, LONG_RUN, TEST_STREAK }
export { GREEN, COMMITTED, SHIPPED, FED, STRETCH, gitLine, bumpStats, statsLine, stretchDue }
export { LONG_RUN_MS, LONG_RUN_RETRY_MS, canRemark, isTestCommand, testOutcome, testStreakLine, toolFailed }
export { toolLines, dayKey, bumpTally, milestoneLine, coffeeLine, happyLines, sleepyLines, seasonalLine }

// Comic look for this plugin's bubble only. Colours are deliberately ink-on-paper
// (a comic panel), not theme colours, so it reads the same in light and dark.
const B = `[data-slot="pet-plugin-bubble"][data-pet-plugin="${ID}"]`
const R = `[style*="right: 0"] > ${B}` // pet parked on the right half → bubble right-aligned
const COMIC_CSS = `
${B} {
  position: relative;
  background: #fffdf4 !important;
  color: #141414 !important;
  border: 2.5px solid #141414 !important;
  border-radius: 16px !important;
  box-shadow: 3px 3px 0 #141414 !important;
  padding: 6px 11px 7px !important;
  font-family: "Comic Sans MS", "Chalkboard SE", "Comic Neue", "Marker Felt", cursive !important;
  font-size: 13px !important;
  font-weight: 700 !important;
  letter-spacing: 0.3px;
  transform-origin: 20px 100%;
  animation: capy-plus-pop 360ms cubic-bezier(.2, 1.6, .4, 1) both, capy-plus-bob 2.4s ease-in-out 360ms infinite;
}
${B} > span:first-child, ${B} svg { display: none; }
${B}::before, ${B}::after { content: ""; position: absolute; width: 0; height: 0; border-style: solid; }
${B}::before { bottom: -13px; left: 18px; border-width: 13px 9px 0 3px; border-color: #141414 transparent transparent transparent; }
${B}::after { bottom: -8.5px; left: 20.5px; border-width: 9px 6px 0 2px; border-color: #fffdf4 transparent transparent transparent; }
${R} { transform-origin: calc(100% - 20px) 100%; }
${R}::before { left: auto; right: 18px; border-width: 13px 3px 0 9px; }
${R}::after { left: auto; right: 20.5px; border-width: 9px 2px 0 6px; }
@keyframes capy-plus-pop {
  0% { transform: scale(.3) rotate(-8deg); opacity: 0; }
  100% { transform: scale(1) rotate(-2deg); opacity: 1; }
}
@keyframes capy-plus-bob {
  0%, 100% { transform: rotate(-2deg) translateY(0); }
  50% { transform: rotate(1.5deg) translateY(-2px); }
}
@media (prefers-reduced-motion: reduce) { ${B} { animation: none; transform: rotate(-2deg); } }
`

export default {
  id: ID,
  name: 'Capy Plus',
  register(ctx) {
    let active = false
    let cancelNap = () => undefined
    let cancelSnore = () => undefined
    let moodAt = 0
    let toolAt = 0
    let failStreak = 0
    let testStreak = 0
    let lateHour = ''
    let sessionAt = null // start of the current run of near-continuous work (stretch reminder)
    let workedAt = 0 // last busy flip
    let stretchAt = -Infinity
    const running = new Map() // tool_id → cancel for its pending long-run check

    // --- comic style (on by default, remembered per device) ---
    const applyStyle = on => {
      document.getElementById(STYLE_ID)?.remove()
      if (!on) return
      const el = document.createElement('style')
      el.id = STYLE_ID
      el.textContent = COMIC_CSS
      document.head.appendChild(el)
    }
    applyStyle(ctx.storage.get('comic', true))
    ctx.onDispose(() => applyStyle(false))

    // Only talk while Capy Plus is the pet on screen — never over someone else's mascot.
    const refreshActive = () =>
      host
        .request('pet.info.meta', {})
        .then(meta => {
          active = Boolean(meta?.enabled && meta.slug === SLUG)
          if (!active) ctx.pet.clear()
        })
        .catch(() => {
          active = false
        })

    const say = (text, opts = {}) => {
      if (active && ctx.pet.visible.get()) ctx.pet.say(text, opts)
    }

    const mood = (text, opts = {}) => {
      moodAt = Date.now()
      ctx.pet.clear('tool')
      say(text, { id: 'mood', ttlMs: 5000, ...opts })
    }
    // Plays a pet.json row by name on newer hosts (older ones lack react or ignore unknown names).
    const react = (name, opts) => {
      if (active) ctx.pet.react?.(name, opts)
    }
    const bump = inc => ctx.storage.set('stats', bumpStats(ctx.storage.get('stats', null), dayKey(), inc))

    const stopNap = () => {
      cancelNap()
      cancelSnore()
      ctx.pet.clear('sleep')
    }

    const snore = () => {
      moodAt = Date.now()
      say(pick(sleepyLines()), { id: 'sleep', ttlMs: 20000 })
    }
    const startSnoring = () => {
      cancelSnore()
      snore()
      cancelSnore = ctx.setInterval(snore, SNORE_EVERY_MS)
    }
    // Newer hosts expose the sprite's own nap, so ZZZ starts and stops with it, even when the sprite
    // wakes without a touch we hear. Older hosts: our own countdown, re-armed on every touch.
    const hostSleep = ctx.pet.asleep
    const armNap = () => {
      stopNap()
      if (!hostSleep) cancelNap = ctx.setTimeout(startSnoring, NAP_AFTER_MS)
    }
    const rearmNap = () => (host.state.busy.get() ? stopNap() : armNap()) // no nap countdown mid-run

    const callId = payload => payload?.tool_id || payload?.tool_call_id
    const forgetRun = id => {
      running.get(id)?.()
      running.delete(id)
    }
    const forgetRuns = () => [...running.keys()].forEach(forgetRun)
    const watchLongRun = (id, name) => {
      if (!id || running.has(id) || LONG_RUN_SKIP.test(name || '')) return
      const check = delay =>
        // Every path that drops `id` from `running` cancels this timer first (forgetRun).
        running.set(id, ctx.setTimeout(() => {
          const now = Date.now()
          if (!canRemark(now, toolAt, moodAt)) return void check(LONG_RUN_RETRY_MS)
          running.delete(id) // once per call
          toolAt = now
          say(pick(LONG_RUN), { id: 'tool', ttlMs: 5000 })
        }, delay))
      check(LONG_RUN_MS)
    }

    // A turn starting wakes the capybara; one ending restarts the nap countdown (the host sprite re-arms
    // its own then) and forgets its calls, even with no message.complete (interrupted, errored).
    // (On unload the host clears ctx timers and this plugin's pet lines itself.)
    ctx.onDispose(host.state.busy.subscribe(busy => {
      const now = Date.now()
      if (busy && (sessionAt === null || now - workedAt > SESSION_GAP_MS)) sessionAt = now
      workedAt = now
      if (busy) return stopNap()
      armNap()
      forgetRuns()
    }))
    if (hostSleep) ctx.onDispose(hostSleep.subscribe(asleep => (asleep ? startSnoring() : stopNap())))

    ctx.onEvent('message.complete', ({ replayed } = {}) => {
      if (replayed) return
      forgetRuns() // the turn is over: no call of it is still running
      failStreak = 0
      const now = new Date()
      const tally = bumpTally(ctx.storage.get('tally', null), dayKey(now))
      ctx.storage.set('tally', tally)
      const hour = now.getHours()
      const hourKey = `${tally.day}T${hour}`
      const milestone = milestoneLine(tally.turns)
      const season = !milestone && seasonalLine(now, ctx.storage.get('seasonal', ''))
      if (season) ctx.storage.set('seasonal', season.key) // shown below: it outranks all but a milestone
      // A stretch only spends its hourly slot on a turn it actually gets.
      const stretch = !milestone && !season && ctx.storage.get('stretch', true) && stretchDue(Date.now(), sessionAt, stretchAt)
      if (stretch) stretchAt = Date.now()
      const late = () => {
        if (hour >= 5 || lateHour === hourKey) return null
        lateHour = hourKey
        return pick(LATE)
      }
      // Precedence: snack milestone > New Year's Eve / New Year (once a year; a milestone turn defers
      // it to the next turn) > stretch break > morning coffee > late-night > HAPPY (+ snow in December).
      mood(milestone || season?.line || (stretch && pick(STRETCH)) || coffeeLine(tally.turns, hour) || late() || pick(happyLines(now)))
    })

    // Named on tool.start already, so the remark lands while the tool is still running.
    ctx.onEvent('tool.start', ({ payload, replayed } = {}) => {
      if (replayed) return
      watchLongRun(callId(payload), payload?.name)
      const lines = toolLines(payload?.name)
      const now = Date.now()
      if (!lines || !canRemark(now, toolAt, moodAt)) return
      toolAt = now
      say(pick(lines), { id: 'tool', ttlMs: 3500 })
    })

    ctx.onEvent('tool.complete', ({ payload, replayed } = {}) => {
      if (replayed) return
      forgetRun(callId(payload))
      // Test streak: only terminal test runs count; a passing one resets it, other tools leave it alone.
      const outcome = testOutcome(payload)
      const comeback = outcome === 'pass' && testStreak >= 2
      if (outcome) testStreak = outcome === 'fail' ? testStreak + 1 : 0
      const cheer = outcome === 'fail' && testStreakLine(testStreak)
      const failed = toolFailed(payload)
      failStreak = failed ? failStreak + 1 : 0
      bump({ tools: 1, failed: Number(failed), tests: Number(Boolean(outcome)) })
      // One bubble per event. Precedence: test-streak cheer > bath (3rd failed tool in a row) > SAD
      // > red→green cheer > git commit / push.
      const git = gitLine(payload)
      if (cheer) mood(cheer, { ttlMs: 6000 })
      else if (failStreak === 3) mood(pick(BATH), { tone: 'error', ttlMs: 6000 })
      else if (failStreak) mood(pick(SAD), { tone: 'error', ttlMs: 6000 })
      else if (comeback) {
        mood(pick(GREEN), { ttlMs: 6000 })
        react('jump')
      } else if (git) mood(git)
    })

    // Pointer interactions (newer hosts only; 'drop' stays quiet, 'land' follows it).
    let interactAt = 0
    if (typeof ctx.pet.onInteract === 'function') { // the host drops the listener on unload
      ctx.pet.onInteract((kind, info) => {
        // Every touch (drop, throttled clicks too) wakes the sprite and re-arms ITS nap timer,
        // so re-arm ours first, or the snoring outlives the sleep and "ZZZ…" shows on an awake pet.
        rearmNap()
        const lines = (info?.asleep && WOKEN_LINES[kind]) || INTERACT_LINES[kind]
        const now = Date.now()
        if (!lines || now - interactAt < INTERACT_EVERY_MS) return
        interactAt = now
        mood(pick(lines), { ttlMs: 3000 })
      })
    }

    ctx.onEvent('pet.changed', refreshActive)
    ctx.onEvent('gateway.ready', refreshActive)
    refreshActive()
    ctx.setInterval(refreshActive, 60000)

    const notActive = () =>
      host.notify({ kind: 'info', message: 'Capy Plus is not your active pet — run `hermes capy select`.' })

    ctx.register({
      id: 'pet',
      area: PALETTE_AREA,
      data: {
        id: 'capy-plus.pet',
        label: 'Pet the capybara',
        keywords: ['capy', 'capybara', 'pet', 'scratch'],
        run: () => {
          rearmNap()
          if (active) mood(pick(PETTED))
          else notActive()
        }
      }
    })

    ctx.register({
      id: 'feed',
      area: PALETTE_AREA,
      data: {
        id: 'capy-plus.feed',
        label: 'Feed the capybara',
        keywords: ['feed', 'snack', 'capy', 'food'],
        run: () => {
          rearmNap()
          if (!active) return notActive()
          bump({ snacks: 1 })
          mood(pick(FED), { ttlMs: 3000 })
          react('munching', { ms: 3000 })
        }
      }
    })

    ctx.register({
      id: 'stats',
      area: PALETTE_AREA,
      data: {
        id: 'capy-plus.stats',
        label: "Capy Plus: today's stats",
        keywords: ['capy', 'stats', 'today', 'tally'],
        run: () => {
          const line = statsLine(ctx.storage.get('stats', null), ctx.storage.get('tally', null), dayKey())
          if (active) mood(line, { ttlMs: 8000 })
          else host.notify({ kind: 'info', message: line })
        }
      }
    })

    ctx.register({
      id: 'stretch',
      area: PALETTE_AREA,
      data: {
        id: 'capy-plus.stretch',
        label: 'Capy Plus: toggle stretch reminders',
        keywords: ['capy', 'stretch', 'break', 'reminder'],
        run: () => {
          const next = !ctx.storage.get('stretch', true)
          ctx.storage.set('stretch', next)
          mood(next ? 'Stretch reminders on! 🧘' : 'No stretch nagging. More naps! 💤', { ttlMs: 4000 })
        }
      }
    })

    ctx.register({
      id: 'comic',
      area: PALETTE_AREA,
      data: {
        id: 'capy-plus.comic',
        label: 'Capy Plus: toggle comic bubbles',
        keywords: ['capy', 'comic', 'bubble', 'style'],
        run: () => {
          const next = !ctx.storage.get('comic', true)
          ctx.storage.set('comic', next)
          applyStyle(next)
          mood(next ? 'KAPOW! Comic mode!' : 'back to normal…', { ttlMs: 4000 })
        }
      }
    })
  }
}
