// Lucky Hex: a hex puzzle of cut gems on an emerald table. The rules live in logic.js; this file
// shows a session, takes every input and plays back what each spin did, step by step.
import { input } from './input.js'
import { createMenu } from './menu.js'
import { fitCanvas } from './fit.js'
import { createAudio } from './audio.js'
import { createSave, createSettings } from './save.js'
import { createSettingsScreen } from './settings.js'
import { createTheme, createUI, wrapText } from './ui.js'
import { COLS, ROWS, BOARD_W, BOARD_H, JUNCTIONS, TUNING as RULES, cellXY, createSession, spin, nearMisses } from './logic.js'

const ID = 'lucky-hex'
const MIN_W = 1280
const MIN_H = 800
const canvas = document.getElementById('game')
const fit = fitCanvas(canvas, { w: MIN_W, h: MIN_H, letterbox: '#04211a', fill: true })
const ctx = fit.ctx
input.attach(canvas, MIN_W, MIN_H)
let W = fit.w
let H = fit.h

// The game's two typefaces ship with it (fonts/, both under the SIL Open Font License).
const SERIF = 'Playfair Display'
const SANS = 'Rubik'
if (typeof FontFace !== 'undefined') {
  for (const [family, file, weight, style] of [
    [SERIF, 'playfair-display-latin-800-normal', '800', 'normal'],
    [SERIF, 'playfair-display-latin-800-italic', '800', 'italic'],
    [SANS, 'rubik-latin-500-normal', '500', 'normal'],
    [SANS, 'rubik-latin-600-normal', '600', 'normal']
  ]) {
    const face = new FontFace(family, `url(./fonts/${file}.woff2)`, { weight, style })
    document.fonts.add(face)
    face.load().then(() => sprites.clear(), () => {})
  }
}

const settings = createSettings(ID, { marks: false })
const audio = createAudio({ settings })
// Bests from the old two-mode game don't carry over: they were a different game's numbers.
const save = createSave(ID, 2, { best: 0, seen: {} }, () => ({}))
// 0.3.0 kept the old save as it was, where best was not a number.
if (!Number.isFinite(save.data.best)) save.data.best = 0
if (!save.data.seen || typeof save.data.seen !== 'object') save.data.seen = {}

/** How the game looks, sounds and moves. The rules' numbers are in logic.js (TUNING there). */
const TUNING = {
  R: 42, // a gem, centre to corner, in game px
  rotateTime: 0.13, // seconds per third of a turn
  clearTime: 0.3,
  fallBase: 0.16,
  fallPerRow: 0.045,
  bigWinTime: 1.15,
  jackpotTime: 2.8,
  countSpeed: 6, // how fast shown numbers chase the real ones
  maxParticles: 260,
  rules: RULES
}
const R = TUNING.R

const GEMS = [
  ['#ffb3b8', '#e3202d', '#6e0610'], // ruby
  ['#b5d9ff', '#1c6cf0', '#08287a'], // sapphire
  ['#fff3b8', '#f2a60a', '#7d4a00'], // topaz
  ['#b9f7c3', '#1fa641', '#08501c'], // emerald
  ['#e8ccff', '#8a3aee', '#3c0f80'], // amethyst
  ['#ffffff', '#b9c4d6', '#56607a'] // pearl
]
const GEM_NAMES = ['red', 'blue', 'gold', 'green', 'purple', 'white']
const GOLD = '#f2b632'
const GOLD_HI = '#fff3c2'
const CREAM = '#fffdf2'
const SOFT = '#bfe3cf' // labels on the felt
const DIM = '#5f9a82'
const WELL = '#06241b'
const CREAM_METAL = [CREAM, '#f3e6c0']
const GOLD_METAL = [GOLD_HI, GOLD]

const theme = createTheme({ ground: '#04211a', surface: '#0a3a2b', raised: '#0f4a37', line: '#1d5c47', lineStrong: '#2f7a60', text: CREAM, text2: '#d9efe3', muted: SOFT, faint: DIM, accent: GOLD, onAccent: '#2a1a00', info: GOLD_HI, display: SERIF, body: SANS })
const ui = createUI({ fit, input, settings, theme, template: 'zen', name: 'Lucky Hex', tagline: 'Twenty-five spins. Win as much as you can.' })
const serif = (px, italic = false) => `${italic ? 'italic ' : ''}800 ${px}px "${SERIF}", Georgia, serif`
const sans = (weight, px) => `${weight} ${px}px "${SANS}", system-ui, sans-serif`
const fmt = (n) => Math.round(n).toLocaleString('en-US')

const state = {
  screen: 'title', // title | playing | paused | settings | gameover
  howto: false, // How to play, over the title or the pause menu
  from: 'title',
  session: null,
  phase: 'idle', // idle | anim
  cursor: 0,
  near: [], // rings one gem short, pointed out on the board
  touchDir: 1,
  time: 0,
  shake: 0,
  flash: 0,
  newBest: false,
  best: 0
}
let view = [] // view[c][r] → the gem drawn there
let anim = null // { steps, i, t, dur, step, data }
let hud = {} // what the rail shows; it follows the session step by step
let shown = { winnings: 0, target: 0, spin: 0, spinTarget: 0, jackpot: 0 }
let popups = []
let particles = []
let banner = null // { title, sub, t, dur, big, count }
let toast = null // { text, t, dur }
const debug = new URLSearchParams(location.search).has('debug')
window.__game = { state, TUNING, save, settings, get session() { return state.session }, get titleMenu() { return titleMenu }, get pauseMenu() { return pauseMenu }, get pauseButton() { return pauseButton() } }

// Every menu is the same brass button on the felt.
const BTN = { width: 320, height: 58, gap: 12, accent: GOLD, text: CREAM, idle: 'rgba(4,33,26,0.72)' }
const titleMenu = createMenu(
  [
    { id: 'play', label: 'Play' },
    { id: 'howto', label: 'How to play' },
    { id: 'settings', label: 'Settings' }
  ],
  BTN
)
const pauseMenu = createMenu(
  [
    { id: 'resume', label: 'Resume' },
    { id: 'restart', label: 'Restart' },
    { id: 'howto', label: 'How to play' },
    { id: 'settings', label: 'Settings' },
    { id: 'title', label: 'Quit to title' }
  ],
  BTN
)
const overMenu = createMenu(
  [
    { id: 'again', label: 'Play again' },
    { id: 'title', label: 'Title', button: 'b' }
  ],
  { ...BTN, width: 250, direction: 'row' }
)
const howMenu = createMenu([{ id: 'back', label: 'Back' }], { ...BTN, width: 260 })
const settingsScreen = createSettingsScreen({
  settings,
  audio,
  style: 'console',
  name: 'Lucky Hex',
  extra: [{ id: 'marks', label: 'Gem marks', type: 'toggle', value: false, section: 'Game', description: 'A shape on every gem, so colours can be told apart without colour.', onChange: () => sprites.clear() }]
})

// ---------- layout: the board on the left, one rail of numbers on the right ----------
const FRAME = 16 // the brass
const PAD = 18 // felt between the brass and the gems
const RAIL_W = 320
const RAIL_GAP = 64
function geom() {
  const bw = BOARD_W * R
  const bh = BOARD_H * R
  const edge = FRAME + PAD
  const total = bw + edge * 2 + RAIL_GAP + RAIL_W
  const left = Math.max(fit.safe.left + 20, (W - total) / 2 - 15)
  return { x0: left + edge, y0: Math.max(fit.safe.top + edge + 8, (H - bh) / 2), bw, bh, railX: left + edge * 2 + bw + RAIL_GAP }
}
function cellPos(c, r) {
  const g = geom()
  const p = cellXY(c, r)
  return { x: g.x0 + p.x * R, y: g.y0 + p.y * R }
}
function junctionPos(i) {
  const g = geom()
  return { x: g.x0 + JUNCTIONS[i].x * R, y: g.y0 + JUNCTIONS[i].y * R }
}
const pauseButton = () => ({ x: W - fit.safe.right - 80, y: fit.safe.top + 24, w: 56, h: 56 })
const dirButton = () => ({ x: geom().railX, y: geom().y0 + geom().bh - 64, w: 260, h: 64 })
const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h
fit.onResize(() => {
  W = fit.w
  H = fit.h
})

// Where the stick takes the cursor from each junction: the nearest junction that way.
const NAV = JUNCTIONS.map((a, i) =>
  [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => {
    let best = i
    let cost = Infinity
    JUNCTIONS.forEach((b, j) => {
      if (j === i) return
      const vx = b.x - a.x
      const vy = b.y - a.y
      const d = Math.hypot(vx, vy)
      const cos = (vx * dx + vy * dy) / d
      if (cos < 0.45) return
      const k = d * (1 + 2.5 * (1 - cos))
      if (k < cost) (cost = k), (best = j)
    })
    return best
  })
)
function nearestJunction(p, reach = 1.3) {
  const g = geom()
  let best = -1
  let bd = reach * R
  JUNCTIONS.forEach((j, i) => {
    const d = Math.hypot(g.x0 + j.x * R - p.x, g.y0 + j.y * R - p.y)
    if (d < bd) (bd = d), (best = i)
  })
  return best
}

// ---------- sound ----------
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28]
const note = (n) => 262 * Math.pow(2, n / 12)
const sfx = {
  move: () => audio.tone({ freq: 880, dur: 0.03, type: 'triangle', gain: 0.06 }),
  spin: () => {
    audio.noise({ dur: 0.12, gain: 0.07 })
    audio.tone({ freq: 300, dur: 0.14, type: 'triangle', slide: 260, gain: 0.1 })
  },
  dud: () => audio.tone({ freq: 150, dur: 0.16, type: 'square', slide: -60, gain: 0.08 }),
  clear: (tumble, size) => {
    const n = SCALE[Math.min(SCALE.length - 1, tumble - 1 + Math.min(3, Math.floor(size / 4)))]
    audio.tone({ freq: note(n), dur: 0.22, type: 'triangle', gain: 0.2 })
    audio.tone({ freq: note(n + 7), dur: 0.26, type: 'sine', gain: 0.12, delay: 0.05 })
    audio.tone({ freq: note(n + 12), dur: 0.3, type: 'sine', gain: 0.08, delay: 0.1 })
  },
  land: () => audio.tone({ freq: 120, dur: 0.06, type: 'sine', gain: 0.12 }),
  coin: (k) => audio.tone({ freq: 1200 + k * 60, dur: 0.04, type: 'square', gain: 0.035 }),
  tier: (i) => [0, 4, 7, 12, 16, 19, 24].slice(0, 4 + i).forEach((n, k) => audio.tone({ freq: note(n + 12), dur: 0.18, type: 'square', gain: 0.1, delay: k * 0.085 })),
  jackpot: () => {
    for (let k = 0; k < 18; k++) audio.tone({ freq: note([0, 4, 7, 12][k % 4] + 12 + Math.floor(k / 4) * 5), dur: 0.16, type: 'square', gain: 0.11, delay: k * 0.09 })
    audio.noise({ dur: 1.4, gain: 0.05 })
  },
  free: () => [0, 7, 12, 7, 12, 19].forEach((n, k) => audio.tone({ freq: note(n + 12), dur: 0.14, type: 'triangle', gain: 0.14, delay: k * 0.1 })),
  end: () => [7, 4, 0, -5].forEach((n, k) => audio.tone({ freq: note(n - 12), dur: 0.3, type: 'sawtooth', gain: 0.09, delay: k * 0.18 })),
  // A ring one gem short: the reels slow, two notes that don't resolve.
  near: () => [11, 10].forEach((n, k) => audio.tone({ freq: note(n), dur: 0.34, type: 'sine', gain: 0.12, delay: 0.1 + k * 0.3 }))
}
// A lounge loop on the music bus: a walking bass with off-beat stabs. Free spins double its pace.
const BASS = [0, 0, 7, 7, 5, 5, 7, 10, 0, 0, 7, 7, 3, 3, 5, 7]
let beat = 0
let beatT = 0
function music(dt) {
  beatT -= dt * (state.session?.free ? 1.5 : 1)
  if (beatT > 0) return
  beatT += 0.3
  const n = BASS[beat % BASS.length]
  audio.tone({ freq: note(n - 24), dur: 0.26, type: 'triangle', bus: 'music', gain: 0.16 })
  if (beat % 2) for (const k of [0, 4, 7]) audio.tone({ freq: note(n + k), dur: 0.08, type: 'sine', bus: 'music', gain: 0.035 })
  beat++
}

// ---------- gem sprites: cut stones, lit from the top ----------
const sprites = new Map()
const SPR = Math.ceil(R * 2 + 10)
const hexPoints = (x, y, r) => [0, 1, 2, 3, 4, 5].map((i) => [x + r * Math.cos((Math.PI / 3) * i), y + r * Math.sin((Math.PI / 3) * i)])
function hexPath(c, x, y, r) {
  c.beginPath()
  hexPoints(x, y, r).forEach(([px, py], i) => c[i ? 'lineTo' : 'moveTo'](px, py))
  c.closePath()
}
// Each of the six facets, clockwise from the lower right: shade or shine, and how much.
const FACETS = [['#000', 0.16], ['#000', 0.34], ['#000', 0.2], ['#fff', 0.16], ['#fff', 0.42], ['#fff', 0.2]]
function starPath(c, x, y, r) {
  c.beginPath()
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.43 : r
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    c[i ? 'lineTo' : 'moveTo'](x + rr * Math.cos(a), y + rr * Math.sin(a))
  }
  c.closePath()
}
function sprite(tile) {
  const k = `${tile.c}|${tile.s || ''}|${settings.data.marks ? 1 : 0}`
  let s = sprites.get(k)
  if (s) return s
  s = document.createElement('canvas')
  s.width = s.height = SPR * 2
  const c = s.getContext('2d')
  c.scale(2, 2)
  const x = SPR / 2
  const y = SPR / 2
  const col = GEMS[tile.c]
  const outer = hexPoints(x, y, R * 0.95)
  const inner = hexPoints(x, y, R * 0.62)
  hexPath(c, x, y, R * 0.95)
  c.fillStyle = col[1]
  c.fill()
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6
    c.beginPath()
    c.moveTo(...outer[i])
    c.lineTo(...outer[j])
    c.lineTo(...inner[j])
    c.lineTo(...inner[i])
    c.closePath()
    c.globalAlpha = FACETS[i][1]
    c.fillStyle = FACETS[i][0]
    c.fill()
  }
  c.globalAlpha = 1
  // The table of the stone, its shine and a glint.
  const g = c.createLinearGradient(0, y - R * 0.6, 0, y + R * 0.6)
  g.addColorStop(0, col[0])
  g.addColorStop(0.55, col[1])
  g.addColorStop(1, col[2])
  hexPath(c, x, y, R * 0.62)
  c.fillStyle = g
  c.fill()
  c.fillStyle = 'rgba(255,255,255,0.5)'
  c.beginPath()
  c.ellipse(x, y - R * 0.2, R * 0.4, R * 0.17, 0, 0, 7)
  c.fill()
  c.fillStyle = 'rgba(255,255,255,0.7)'
  c.beginPath()
  c.arc(x + R * 0.3, y + R * 0.28, R * 0.05, 0, 7)
  c.fill()
  hexPath(c, x, y, R * 0.95)
  c.lineWidth = 2.5
  c.lineJoin = 'round'
  c.strokeStyle = col[2]
  c.stroke()

  c.textAlign = 'center'
  c.textBaseline = 'middle'
  if (tile.s === 'seven') {
    c.font = serif(R * 1.05, true)
    c.lineJoin = 'round'
    c.lineWidth = R * 0.13
    c.strokeStyle = col[2]
    c.strokeText('7', x - 1, y + 3)
    c.fillStyle = '#ffffff'
    c.fillText('7', x - 1, y + 3)
  } else if (tile.s === 'star') {
    starPath(c, x, y + 2, R * 0.56)
    c.lineJoin = 'round'
    c.lineWidth = 5
    c.strokeStyle = '#3a2200'
    c.stroke()
    const sg = c.createLinearGradient(0, y - R * 0.5, 0, y + R * 0.5)
    sg.addColorStop(0, '#fffbd0')
    sg.addColorStop(1, '#ffb400')
    c.fillStyle = sg
    c.fill()
  } else if (settings.data.marks) {
    // A shape per colour, for players who can't tell the colours apart.
    c.fillStyle = 'rgba(255,255,255,0.92)'
    c.strokeStyle = col[2]
    c.lineWidth = 2
    const m = R * 0.2
    const yy = y + 5
    c.beginPath()
    if (tile.c === 0) c.arc(x, yy, m, 0, 7)
    else if (tile.c === 1) (c.moveTo(x, yy - m * 1.2), c.lineTo(x + m * 1.1, yy + m), c.lineTo(x - m * 1.1, yy + m), c.closePath())
    else if (tile.c === 2) c.rect(x - m, yy - m, m * 2, m * 2)
    else if (tile.c === 3) (c.moveTo(x, yy - m * 1.3), c.lineTo(x + m * 1.1, yy), c.lineTo(x, yy + m * 1.3), c.lineTo(x - m * 1.1, yy), c.closePath())
    else if (tile.c === 4) c.rect(x - m * 1.3, yy - m * 0.45, m * 2.6, m * 0.9)
    else (c.rect(x - m * 0.45, yy - m * 1.3, m * 0.9, m * 2.6), c.rect(x - m * 1.3, yy - m * 0.45, m * 2.6, m * 0.9))
    c.fill()
    c.stroke()
  }
  sprites.set(k, s)
  return s
}

// ---------- a session on screen ----------
function snapshot() {
  const s = state.session
  return { spinsLeft: s.spinsLeft, stars: s.stars, free: s.free ? { ...s.free } : null }
}
function rebuildView() {
  view = state.session.board.map((col, c) => col.map((t, r) => ({ id: t.id, c: t.c, s: t.s, col: c, row: r, px: null, py: null, sc: 1, al: 1 })))
}
function startSession() {
  state.session = createSession((Date.now() ^ (Math.random() * 1e9)) >>> 0)
  rebuildView()
  hud = snapshot()
  shown = { winnings: 0, target: 0, spin: 0, spinTarget: 0, jackpot: state.session.jackpot }
  popups = []
  particles = []
  banner = null
  toast = null
  anim = null
  Object.assign(state, { screen: 'playing', howto: false, phase: 'idle', near: nearMisses(state.session.board), shake: 0, flash: 0, newBest: false, cursor: Math.floor(JUNCTIONS.length / 2) })
  const pad = input.mode === 'gamepad' || input.mode === 'keyboard'
  tip('start', pad ? `Three gems of a colour that touch pay out. ${input.label('a')} spins right, ${input.label('b')} spins left.` : `${input.label('a')} where three gems meet to spin them. Three of a colour that touch pay out.`)
}
function pause() {
  pauseMenu.select('resume')
  state.screen = 'paused'
  save.save()
}
function openSettings(from) {
  state.from = from
  state.screen = 'settings'
}
function endSession() {
  const s = state.session
  state.best = save.data.best
  state.newBest = s.winnings > state.best
  if (state.newBest) save.data.best = s.winnings
  save.save()
  overMenu.select('again')
  state.screen = 'gameover'
}
input.onPause(() => {
  if (state.screen === 'playing') pause()
})

/** A one-time hint, shown the first time something appears. */
function tip(id, text) {
  if (save.data.seen[id]) return
  save.data.seen[id] = 1
  toast = { text, t: 0, dur: 9 }
}
const TIPS = {
  seven: 'A cluster with a 7 in it pays seven times as much. Six of a colour in a ring round a 7 wins the jackpot.',
  star: `Clear ${RULES.starsNeed} stars to win free spins.`
}
function tipsForBoard() {
  for (const col of view) for (const t of col) if (t.s && TIPS[t.s] && !save.data.seen[t.s] && !toast) tip(t.s, TIPS[t.s])
}

function play(steps) {
  anim = { steps, i: -1, t: 0, dur: 0, step: null, data: null }
  state.phase = 'anim'
  shown.spin = shown.spinTarget = 0
  nextStep()
}
function trySpin(dir) {
  const res = spin(state.session, state.cursor, dir)
  if (res.steps.length) play(res.steps)
}

function nextStep() {
  anim.i++
  const st = anim.steps[anim.i]
  if (!st) {
    anim = null
    state.phase = 'idle'
    hud = snapshot()
    shown.target = state.session.winnings
    const near = nearMisses(state.session.board)
    if (near.length > state.near.length && !state.session.over) sfx.near()
    state.near = near
    if (state.session.over) endSession()
    else tipsForBoard()
    return
  }
  anim.step = st
  anim.t = 0
  anim.data = null
  const g = geom()
  switch (st.type) {
    case 'rotate': {
      const j = JUNCTIONS[st.junction]
      anim.data = { tiles: j.cells.map(([c, r]) => view[c][r]), from: j.cells.map(([c, r]) => cellPos(c, r)) }
      anim.dur = TUNING.rotateTime * st.turns
      st.win ? sfx.spin() : sfx.dud()
      break
    }
    case 'clear': {
      anim.data = { tiles: st.cells.map(([c, r]) => view[c][r]) }
      anim.dur = TUNING.clearTime
      shown.target += st.payout
      shown.spinTarget += st.payout
      if (!hud.free) hud.stars = Math.min(RULES.starsNeed, hud.stars + st.stars)
      sfx.clear(st.tumble, st.cells.length)
      if (!settings.data.reducedShake) state.shake = Math.min(0.5, 0.08 + st.cells.length * 0.012 + st.tumble * 0.03)
      for (const grp of st.groups) {
        if (grp.jackpot) continue
        const pts = grp.cells.map(([c, r]) => cellPos(c, r))
        const x = pts.reduce((a, p) => a + p.x, 0) / pts.length
        const y = pts.reduce((a, p) => a + p.y, 0) / pts.length
        const tags = [grp.sevens ? `7 ×${RULES.sevenMult * grp.sevens}` : '', grp.ring ? `RING ×${RULES.ringMult}` : '', st.mult > 1 ? `×${st.mult}` : ''].filter(Boolean).join('  ·  ')
        popups.push({ x, y, text: `+${fmt(grp.payout)}`, tag: tags, t: 0, dur: 1.1, size: Math.min(58, 30 + Math.log10(Math.max(10, grp.payout)) * 4) })
        const col = GEMS[grp.color][0]
        const per = settings.data.quality === 'low' ? 2 : 5
        for (const p of pts) for (let k = 0; k < per && particles.length < TUNING.maxParticles; k++) {
          const a = Math.random() * 7
          const v = 80 + Math.random() * 260
          particles.push({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, t: 0, dur: 0.5 + Math.random() * 0.4, col })
        }
      }
      break
    }
    case 'fall': {
      const list = []
      for (const m of st.moves) list.push({ t: view[m.col][m.from], col: m.col, from: m.from, to: m.to })
      for (const m of list) view[m.col][m.from] = null
      let far = 1
      for (const m of list) {
        m.t.row = m.to
        view[m.col][m.to] = m.t
        m.fromY = cellPos(m.col, m.from).y
        far = Math.max(far, m.to - m.from)
      }
      for (const sp of st.spawns) {
        const t = { id: sp.tile.id, c: sp.tile.c, s: sp.tile.s, col: sp.col, row: sp.to, px: null, py: null, sc: 1, al: 1 }
        view[sp.col][sp.to] = t
        list.push({ t, col: sp.col, to: sp.to, fromY: cellPos(sp.col, sp.to - sp.drop).y - 10 })
        far = Math.max(far, sp.drop)
      }
      anim.data = { list }
      anim.dur = TUNING.fallBase + TUNING.fallPerRow * far
      break
    }
    case 'award': {
      hud = snapshot()
      shown.target += st.jackpot
      shown.spinTarget += st.jackpot
      if (st.jackpot) {
        banner = { title: 'JACKPOT', sub: `+${fmt(st.jackpot)}`, t: 0, dur: TUNING.jackpotTime, big: true }
        anim.dur = TUNING.jackpotTime
        sfx.jackpot()
        if (!settings.data.reducedShake) (state.shake = 0.9), (state.flash = 0.6)
      } else if (st.big) {
        const i = RULES.bigWins.indexOf(st.big)
        banner = { title: st.big.name.toUpperCase(), sub: `+${fmt(st.payout)}`, t: 0, dur: TUNING.bigWinTime + i * 0.25, big: i === 2 }
        anim.dur = banner.dur
        sfx.tier(i)
        if (!settings.data.reducedShake) state.flash = 0.25 + i * 0.12
      } else anim.dur = 0.12
      if (st.retrigger) popups.push({ x: g.x0 + g.bw / 2, y: g.y0 + g.bh / 2, text: `+${st.retrigger} FREE SPIN${st.retrigger > 1 ? 'S' : ''}`, tag: '', t: 0, dur: 1.2, size: 40, gold: true })
      break
    }
    case 'freeStart':
      banner = { title: 'FREE SPINS', sub: `${st.spins} spins on the house. Every win raises the multiplier.`, t: 0, dur: 1.9, big: true }
      anim.dur = 1.9
      hud = snapshot()
      sfx.free()
      break
    case 'freeEnd':
      banner = { title: 'FREE SPINS WON', sub: fmt(st.total), t: 0, dur: 2.3, big: true, count: st.total }
      anim.dur = 2.3
      hud = snapshot()
      sfx.tier(2)
      break
    case 'end':
      banner = { title: 'OUT OF SPINS', sub: `You won ${fmt(state.session.winnings)}.`, t: 0, dur: 1.8 }
      anim.dur = 1.8
      sfx.end()
      break
    case 'reshuffle':
      rebuildView()
      for (const col of view) for (const t of col) t.al = 0
      banner = { title: 'RESHUFFLE', sub: 'No winning spin was left, so the gems were dealt again.', t: 0, dur: 1.2 }
      anim.dur = 1.2
      break
    default:
      anim.dur = 0
  }
}

const easeOut = (k) => 1 - (1 - k) * (1 - k)
function tickAnim(dt) {
  anim.t += dt
  const st = anim.step
  const k = anim.dur > 0 ? Math.min(1, anim.t / anim.dur) : 1
  const d = anim.data
  if (st.type === 'rotate') {
    const jp = junctionPos(st.junction)
    const e = st.win ? easeOut(k) : k
    const ang = st.dir * st.turns * ((Math.PI * 2) / 3) * e
    d.tiles.forEach((t, i) => {
      const vx = d.from[i].x - jp.x
      const vy = d.from[i].y - jp.y
      t.px = jp.x + vx * Math.cos(ang) - vy * Math.sin(ang)
      t.py = jp.y + vx * Math.sin(ang) + vy * Math.cos(ang)
      t.sc = 1 + 0.12 * Math.sin(Math.PI * k)
    })
    if (k >= 1) {
      const cells = JUNCTIONS[st.junction].cells
      const n = st.dir > 0 ? st.turns % 3 : (3 - (st.turns % 3)) % 3
      d.tiles.forEach((t, i) => {
        const [c, r] = cells[(i + n) % 3]
        view[c][r] = t
        t.col = c
        t.row = r
        t.px = t.py = null
        t.sc = 1
      })
    }
  } else if (st.type === 'clear') {
    for (const t of d.tiles) {
      t.sc = k < 0.35 ? 1 + 0.3 * (k / 0.35) : 1.3 * (1 - (k - 0.35) / 0.65)
      t.al = k < 0.35 ? 1 : 1 - (k - 0.35) / 0.65
      t.hot = 1 - k
    }
    if (k >= 1) for (const [c, r] of st.cells) view[c][r] = null
  } else if (st.type === 'fall') {
    const e = k * k
    for (const m of d.list) m.t.py = m.fromY + (cellPos(m.col, m.to).y - m.fromY) * e
    if (k >= 1) {
      for (const m of d.list) m.t.py = null
      sfx.land()
    }
  } else if (st.type === 'reshuffle') {
    for (const col of view) for (const t of col) t.al = Math.min(1, k * 2)
  }
  if (k >= 1) nextStep()
}

// ---------- update ----------
function update(dt) {
  state.time += dt
  if (state.howto) {
    howMenu.place({ x: W / 2, y: H - fit.safe.bottom - 78 })
    const choice = howMenu.update(input, dt)
    if (choice === 'back') state.howto = false
    return
  }
  switch (state.screen) {
    case 'title': {
      const choice = titleMenu.update(input, dt)
      if (choice === 'play') startSession()
      if (choice === 'howto') state.howto = true
      if (choice === 'settings') openSettings('title')
      return
    }
    case 'settings':
      if (settingsScreen.update(input, dt) === 'back') state.screen = state.from
      return
    case 'paused': {
      const choice = pauseMenu.update(input, dt)
      if (choice === 'resume' || choice === 'back') state.screen = 'playing'
      if (choice === 'restart') startSession()
      if (choice === 'howto') state.howto = true
      if (choice === 'settings') openSettings('paused')
      if (choice === 'title') state.screen = 'title'
      return
    }
    case 'gameover': {
      const choice = overMenu.update(input, dt)
      if (choice === 'again') startSession()
      if (choice === 'title' || choice === 'back') state.screen = 'title'
      return
    }
  }
  playing(dt)
}

function playing(dt) {
  const p = input.pointer
  if (p.pressed && inside(p, pauseButton())) input.requestMenu()
  if (input.pressed('menu')) return pause()
  music(dt)

  // Numbers chase their real values, ticking as they go.
  const chase = (key, target) => {
    const before = shown[key]
    shown[key] += (target - shown[key]) * Math.min(1, dt * TUNING.countSpeed)
    if (Math.abs(target - shown[key]) < 1) shown[key] = target
    return Math.floor(before / 50) !== Math.floor(shown[key] / 50)
  }
  if (chase('winnings', shown.target) && Math.random() < 0.5) sfx.coin(Math.random() * 6)
  chase('spin', shown.spinTarget)
  chase('jackpot', state.session.jackpot)
  state.shake = Math.max(0, state.shake - dt * 1.6)
  state.flash = Math.max(0, state.flash - dt * 1.5)
  for (const q of popups) q.t += dt
  popups = popups.filter((q) => q.t < q.dur)
  for (const q of particles) {
    q.t += dt
    q.vy += 520 * dt
    q.x += q.vx * dt
    q.y += q.vy * dt
  }
  particles = particles.filter((q) => q.t < q.dur)
  if (banner && (banner.t += dt) >= banner.dur) banner = null
  if (toast && (toast.t += dt) >= toast.dur) toast = null

  if (state.phase === 'anim') return tickAnim(dt)

  // Idle: choose where three gems meet and spin them.
  const pointerMode = input.mode === 'mouse' || input.mode === 'touch'
  const g = geom()
  const onBoard = p.active && p.x > g.x0 - 20 && p.x < g.x0 + g.bw + 20 && p.y > g.y0 - 20 && p.y < g.y0 + g.bh + 20
  if (input.mode === 'touch' && p.pressed && inside(p, dirButton())) {
    state.touchDir = -state.touchDir
    sfx.move()
    return
  }
  if (pointerMode) {
    if (onBoard && (input.mode === 'mouse' || p.down || p.released)) {
      const j = nearestJunction(p)
      if (j >= 0) {
        if (j !== state.cursor && input.mode === 'mouse') sfx.move()
        state.cursor = j
        if (input.mode === 'mouse' ? p.pressed : p.released) return trySpin(input.mode === 'touch' ? state.touchDir : 1)
      }
    }
    if (input.mode === 'mouse' && input.pressed('b') && onBoard) trySpin(-1)
    return
  }
  const dirIndex = input.navX > 0 ? 0 : input.navX < 0 ? 1 : input.navY > 0 ? 2 : input.navY < 0 ? 3 : -1
  if (dirIndex >= 0) {
    const next = NAV[state.cursor][dirIndex]
    if (next !== state.cursor) sfx.move()
    state.cursor = next
  }
  if (input.pressed('a') || input.pressed('rb')) trySpin(1)
  else if (input.pressed('b') || input.pressed('lb')) trySpin(-1)
}

// ---------- drawing ----------
/** Text filled with a top-to-bottom metal gradient, shrunk to fit a width. Returns the size used. */
function metal(text, x, y, font, px, maxW, stops, shadow = true) {
  ctx.font = font(px)
  while (ctx.measureText(text).width > maxW && px > 18) ctx.font = font((px -= 2))
  if (shadow) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)'
    ctx.fillText(text, x, y + 3)
  }
  const g = ctx.createLinearGradient(0, y - px * 0.45, 0, y + px * 0.45)
  g.addColorStop(0, stops[0])
  g.addColorStop(1, stops[1])
  ctx.fillStyle = g
  ctx.fillText(text, x, y)
  return px
}
function label(text, x, y, color = SOFT, px = 16) {
  ctx.font = sans(600, px)
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px * 0.2}px`
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'
}
function fitText(text, x, y, maxW, font, px, color) {
  ctx.font = font(px)
  while (ctx.measureText(text).width > maxW && px > 16) ctx.font = font((px -= 2))
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}
function rule(x, y, w) {
  const g = ctx.createLinearGradient(x, 0, x + w, 0)
  g.addColorStop(0, '#d9a94a')
  g.addColorStop(1, 'rgba(217,169,74,0)')
  ctx.fillStyle = g
  ctx.fillRect(x, y, w, 2)
}

let felt = null
/** The felt: a deep green that falls away to the corners, with a fine weave. Painted once per screen size. */
function drawFelt() {
  const w = Math.ceil(W + 80)
  const h = Math.ceil(H + 80)
  if (!felt || felt.width !== w || felt.height !== h) {
    felt = document.createElement('canvas')
    felt.width = w
    felt.height = h
    const k = felt.getContext('2d')
    const cx = 40 + W * 0.4
    const bg = k.createRadialGradient(cx, h / 2, 40, cx, h / 2, Math.max(W, H) * 0.8)
    bg.addColorStop(0, '#17805a')
    bg.addColorStop(0.5, '#0b4a35')
    bg.addColorStop(1, '#04211a')
    k.fillStyle = bg
    k.fillRect(0, 0, w, h)
    for (let y = 0; y < h; y += 6) {
      k.fillStyle = 'rgba(255,255,255,0.03)'
      k.fillRect(0, y, w, 1)
      k.fillStyle = 'rgba(0,0,0,0.05)'
      k.fillRect(0, y + 3, w, 1)
    }
  }
  ctx.drawImage(felt, -40, -40)
}
/** The brass frame and the well the gems sit in. */
function drawFrame() {
  const g = geom()
  const e = FRAME + PAD
  const x = g.x0 - e
  const y = g.y0 - e
  const w = g.bw + e * 2
  const h = g.bh + e * 2
  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  ctx.fillRect(x + 6, y + 14, w, h)
  const brass = ctx.createLinearGradient(x, y, x + w, y + h)
  ;[[0, '#ffe9b0'], [0.3, '#c08a2e'], [0.55, '#6e4310'], [0.8, '#d9a94a'], [1, '#5a3608']].forEach(([o, c]) => brass.addColorStop(o, c))
  ctx.fillStyle = brass
  ctx.fillRect(x, y, w, h)
  // Free spins: the brass glows.
  if (hud.free && state.screen !== 'title') {
    ctx.strokeStyle = `rgba(255,236,160,${settings.data.reducedShake ? 0.7 : 0.45 + 0.35 * Math.sin(state.time * 6)})`
    ctx.lineWidth = 4
    ctx.strokeRect(x + 2, y + 2, w - 4, h - 4)
  }
  ctx.fillStyle = WELL
  ctx.fillRect(x + FRAME, y + FRAME, w - FRAME * 2, h - FRAME * 2)
  // The well is shaded at its top edge, as if recessed.
  const sh = ctx.createLinearGradient(0, y + FRAME, 0, y + FRAME + 46)
  sh.addColorStop(0, 'rgba(0,0,0,0.6)')
  sh.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = sh
  ctx.fillRect(x + FRAME, y + FRAME, w - FRAME * 2, 46)
  ctx.strokeStyle = '#03140f'
  ctx.lineWidth = 2
  ctx.strokeRect(x + FRAME + 1, y + FRAME + 1, w - FRAME * 2 - 2, h - FRAME * 2 - 2)
}

function drawTile(t) {
  const p = cellPos(t.col, t.row)
  const x = t.px ?? p.x
  const y = t.py ?? p.y
  const s = SPR * t.sc
  ctx.globalAlpha = Math.max(0, Math.min(1, t.al))
  ctx.drawImage(sprite(t), x - s / 2, y - s / 2, s, s)
  if (t.hot > 0) {
    ctx.globalAlpha = t.hot * 0.7
    hexPath(ctx, x, y, R * 0.95 * t.sc)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

function drawBoard() {
  const g = geom()
  ctx.save()
  ctx.beginPath()
  ctx.rect(g.x0 - PAD, g.y0 - PAD, g.bw + PAD * 2, g.bh + PAD * 2)
  ctx.clip()
  const lifted = []
  for (const col of view) {
    for (const t of col) {
      if (!t) continue
      if (t.px != null || t.sc !== 1) lifted.push(t)
      else drawTile(t)
    }
  }
  for (const t of lifted) drawTile(t)
  ctx.restore()

  if (state.phase === 'idle' && state.screen === 'playing') {
    // A ring one gem short: its gap is dashed in the ring's colour, and the rail says what it is.
    for (const n of state.near) {
      const p = cellPos(n.gap[0], n.gap[1])
      const k = settings.data.reducedShake ? 0.7 : 0.5 + 0.5 * Math.sin(state.time * 5)
      hexPath(ctx, p.x, p.y, R * (0.8 + 0.1 * k))
      ctx.setLineDash([9, 7])
      ctx.strokeStyle = GEMS[n.color][0] // the colour the ring is waiting for
      ctx.globalAlpha = 0.5 + 0.5 * k
      ctx.lineWidth = 5
      ctx.stroke()
      ctx.setLineDash([])
      ctx.globalAlpha = 1
    }
    if (input.mode !== 'touch' || input.pointer.down) {
      const j = JUNCTIONS[state.cursor]
      const jp = junctionPos(state.cursor)
      const pulse = 1 + 0.04 * Math.sin(state.time * 6)
      ctx.lineJoin = 'round'
      for (const [c, r] of j.cells) {
        const p = cellPos(c, r)
        hexPath(ctx, p.x, p.y, R * 0.98 * pulse)
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 4
        ctx.stroke()
      }
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(jp.x, jp.y, 13, 0, 7)
      ctx.fill()
      // The way it will turn.
      const d = input.mode === 'touch' ? state.touchDir : 1
      ctx.strokeStyle = WELL
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.arc(jp.x, jp.y, 6.5, d > 0 ? -2.4 : -0.7, d > 0 ? 1.6 : 5.5, d < 0)
      ctx.stroke()
    }
  }

  for (const q of particles) {
    ctx.globalAlpha = 1 - q.t / q.dur
    ctx.fillStyle = q.col
    ctx.fillRect(q.x - 3, q.y - 3, 6, 6)
  }
  ctx.globalAlpha = 1
  ctx.textAlign = 'center'
  for (const q of popups) {
    const k = q.t / q.dur
    const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.5 : 1.1 - Math.min(0.1, (k - 0.15) * 0.5)
    ctx.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1
    ctx.font = serif(q.size * pop)
    ctx.lineJoin = 'round'
    ctx.lineWidth = 8
    ctx.strokeStyle = '#03140f'
    const y = q.y - k * 46
    ctx.strokeText(q.text, q.x, y)
    ctx.fillStyle = q.gold ? GOLD : CREAM
    ctx.fillText(q.text, q.x, y)
    if (q.tag) {
      ctx.font = sans(600, 19)
      ctx.lineWidth = 6
      ctx.strokeText(q.tag, q.x, y - q.size * 0.85)
      ctx.fillStyle = GOLD
      ctx.fillText(q.tag, q.x, y - q.size * 0.85)
    }
  }
  ctx.globalAlpha = 1
}

function drawStar(x, y, r, on) {
  starPath(ctx, x, y, r)
  ctx.lineJoin = 'round'
  ctx.lineWidth = 2.5
  if (on) {
    ctx.fillStyle = GOLD
    ctx.fill()
  }
  ctx.strokeStyle = on ? GOLD_HI : DIM
  ctx.stroke()
}

/** The rail: winnings, spins left and the stars, the jackpot. */
function drawRail() {
  const g = geom()
  const x = g.railX
  const w = Math.min(RAIL_W, W - fit.safe.right - 24 - x)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  let y = g.y0 + 40
  label('WINNINGS', x, y)
  metal(fmt(shown.winnings), x, y + 62, serif, 80, w, CREAM_METAL)
  // What this spin has paid so far, while it plays out.
  if (state.phase === 'anim' && shown.spin > 0) {
    ctx.font = serif(26)
    ctx.fillStyle = GOLD
    ctx.fillText(`+${fmt(shown.spin)}`, x, y + 120)
  }
  y += 150
  rule(x, y, w)
  y += 38
  if (hud.free) {
    label('FREE SPINS', x, y, GOLD)
    metal(`${hud.free.left}`, x, y + 62, serif, 80, 150, GOLD_METAL)
    label('EVERY WIN', x + w - 140, y + 22, SOFT, 16)
    metal(`×${hud.free.mult}`, x + w - 140, y + 66, serif, 54, 140, GOLD_METAL)
  } else {
    label('SPINS LEFT', x, y)
    metal(`${hud.spinsLeft}`, x, y + 62, serif, 80, 150, hud.spinsLeft <= 3 ? ['#ffe1d6', '#ff8a6a'] : CREAM_METAL)
    label('FREE SPINS', x + w - 150, y + 22, SOFT, 16)
    for (let i = 0; i < RULES.starsNeed; i++) drawStar(x + w - 130 + i * 50, y + 68, 20, i < hud.stars)
  }
  y += 124
  rule(x, y, w)
  y += 38
  label('JACKPOT', x, y)
  metal(fmt(shown.jackpot), x, y + 46, serif, 50, w, GOLD_METAL)

  // Touch: which way a spin turns.
  if (input.mode === 'touch') {
    const db = dirButton()
    ctx.fillStyle = 'rgba(3,20,15,0.6)'
    ctx.fillRect(db.x, db.y, db.w, db.h)
    ctx.strokeStyle = GOLD
    ctx.lineWidth = 2
    ctx.strokeRect(db.x + 1, db.y + 1, db.w - 2, db.h - 2)
    ctx.font = sans(600, 24)
    ctx.fillStyle = CREAM
    ctx.fillText(state.touchDir > 0 ? 'Spins right  ↻' : 'Spins left  ↺', db.x + 18, db.y + 33)
  }
  // A one-time hint, under the jackpot.
  if (toast) {
    ctx.globalAlpha = Math.min(1, toast.t * 4, (toast.dur - toast.t) * 2)
    ctx.font = sans(500, 20)
    ctx.fillStyle = '#d9efe3'
    wrapText(ctx, toast.text, x, y + 116, w, 28)
    ctx.globalAlpha = 1
  } else if (state.near.length && state.phase === 'idle' && state.screen === 'playing') {
    // The dashed gem on the board always has its caption here.
    const n = state.near.find((q) => q.seven) || state.near[0]
    ctx.font = sans(500, 20)
    ctx.fillStyle = '#d9efe3'
    wrapText(ctx, `Dashed gem: make it ${GEM_NAMES[n.color]} to finish a ring of six${n.seven ? ' round the 7 and win the jackpot.' : `, which pays ${RULES.ringMult} times as much.`}`, x, y + 116, w, 28)
  }
}

function drawBanner() {
  if (!banner) return
  const g = geom()
  const k = banner.t / banner.dur
  const a = Math.min(1, banner.t * 6, (banner.dur - banner.t) * 4)
  const pop = banner.t < 0.18 ? 0.7 + (banner.t / 0.18) * 0.4 : 1.1 - Math.min(0.1, (banner.t - 0.18) * 0.8)
  const cx = g.x0 + g.bw / 2
  const cy = g.y0 + g.bh / 2
  const h = banner.big ? 210 : 150
  ctx.globalAlpha = a
  ctx.fillStyle = 'rgba(3,20,15,0.9)'
  ctx.fillRect(g.x0 - PAD, cy - h / 2, g.bw + PAD * 2, h)
  ctx.fillStyle = '#d9a94a'
  ctx.fillRect(g.x0 - PAD, cy - h / 2, g.bw + PAD * 2, 4)
  ctx.fillRect(g.x0 - PAD, cy + h / 2 - 4, g.bw + PAD * 2, 4)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.save()
  ctx.translate(cx, cy - (banner.big ? 30 : 20))
  ctx.scale(pop, pop)
  metal(banner.title, 0, 0, serif, banner.big ? 84 : 58, g.bw - 30, GOLD_METAL)
  ctx.restore()
  const sub = banner.count ? fmt(banner.count * Math.min(1, k * 1.6)) : banner.sub
  fitText(sub, cx, cy + (banner.big ? 56 : 40), g.bw - 10, banner.count ? serif : (px) => sans(500, px), banner.count ? 48 : 23, CREAM)
  ctx.globalAlpha = 1
}

// ---------- How to play ----------
const HEX_H = Math.sqrt(3)
const trio = (a, b, c, sym) => [[0, 0, a, sym], [1.5, -HEX_H / 2, b], [1.5, HEX_H / 2, c]]
const HOW = [
  { title: 'SPIN', text: 'Pick three gems that meet and spin them. They turn until they make a match. No match costs nothing.', gems: trio(1, 2, 3), arrow: true },
  { title: 'MATCH', text: 'Three or more of a colour that touch pay out. Bigger clusters pay much more.', gems: [...trio(3, 3, 3), [0, HEX_H, 3], [3, 0, 3]] },
  { title: 'LUCKY 7', text: 'A cluster with a 7 in it pays seven times as much.', gems: trio(1, 1, 1, 'seven') },
  { title: 'JACKPOT', text: 'Six of a colour in a ring round a 7 wins the jackpot.', gems: [[0, 0, 0, 'seven'], ...[0, 1, 2, 3, 4, 5].map((i) => [Math.cos(Math.PI / 6 + (i * Math.PI) / 3) * HEX_H, Math.sin(Math.PI / 6 + (i * Math.PI) / 3) * HEX_H, 2])] },
  { title: 'FREE SPINS', text: `Clear ${RULES.starsNeed} stars for free spins. Every win raises the multiplier.`, gems: [[0, 0, 4, 'star'], [2.4, 0, 1, 'star'], [4.8, 0, 3, 'star']] }
]
function drawHowTo() {
  drawFelt()
  ctx.fillStyle = 'rgba(0,0,0,0.25)'
  ctx.fillRect(-40, -40, W + 80, H + 80)
  const bw = Math.min(1168, W - fit.safe.left - fit.safe.right - 64)
  const x0 = (W - bw) / 2
  const top = fit.safe.top + 40
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  metal('How to play', x0, top + 34, (px) => serif(px, true), 58, bw * 0.6, CREAM_METAL)
  ctx.textAlign = 'right'
  ctx.font = sans(500, 21)
  ctx.fillStyle = SOFT
  ctx.fillText(`${RULES.spins} spins. Win as much as you can.`, x0 + bw, top + 42)

  const gap = 18
  const cw = (bw - gap * 4) / 5
  const cy = top + 100
  const ch = 410
  HOW.forEach((card, i) => {
    const x = x0 + i * (cw + gap)
    ctx.fillStyle = 'rgba(3,20,15,0.72)'
    ctx.fillRect(x, cy, cw, ch)
    ctx.strokeStyle = '#8a6a26'
    ctx.lineWidth = 2
    ctx.strokeRect(x + 1, cy + 1, cw - 2, ch - 2)
    // The picture: a few gems, centred in the top of the card.
    const k = 26
    const xs = card.gems.map((q) => q[0])
    const ys = card.gems.map((q) => q[1])
    const mx = (Math.min(...xs) + Math.max(...xs)) / 2
    const my = (Math.min(...ys) + Math.max(...ys)) / 2
    const s = (SPR * k) / R
    for (const [gx, gy, c, sym] of card.gems) ctx.drawImage(sprite({ c, s: sym || null }), x + cw / 2 + (gx - mx) * k - s / 2, cy + 100 + (gy - my) * k - s / 2, s, s)
    if (card.arrow) {
      const ax = x + cw / 2 + (1 - mx) * k
      const ay = cy + 100
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 4
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.arc(ax, ay, 20, -1.9, 2.6)
      ctx.stroke()
      ctx.lineCap = 'butt'
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.moveTo(ax - 24, ay + 2)
      ctx.lineTo(ax - 8, ay + 8)
      ctx.lineTo(ax - 20, ay + 22)
      ctx.fill()
    }
    ctx.textAlign = 'center'
    label(card.title, x + cw / 2, cy + 204, GOLD, 22)
    ctx.font = sans(500, 19)
    ctx.fillStyle = CREAM
    wrapText(ctx, card.text, x + cw / 2, cy + 248, cw - 32, 27)
  })

  // The controls, for whatever is in the player's hands.
  const m = input.mode
  const line =
    m === 'touch'
      ? 'Touch where three gems meet, slide to choose, lift to spin. The Spins button turns it the other way.'
      : m === 'mouse'
        ? 'Point where three gems meet. Click spins right, right-click spins left.'
        : `${input.label('left')} ${input.label('right')} ${input.label('up')} ${input.label('down')} choose three gems   ·   ${input.label('a')} spin right   ·   ${input.label('b')} spin left   ·   ${input.label('menu')} pause`
  ctx.textAlign = 'center'
  ctx.font = sans(500, 20)
  ctx.fillStyle = SOFT
  ctx.fillText(line, W / 2, cy + ch + 44)
  howMenu.draw(ctx, sans(600, 24))
}

// A ring of topaz round a lucky 7: the jackpot, and the game's picture.
function drawRing(cx, cy, k) {
  glowAt(cx, cy, 330 * k, 'rgba(242,182,50,0.22)')
  const tiles = [{ c: 0, s: 'seven', x: 0, y: 0 }]
  for (let i = 0; i < 6; i++) tiles.push({ c: 2, s: null, x: Math.cos((Math.PI / 3) * i + Math.PI / 6) * 1.732, y: Math.sin((Math.PI / 3) * i + Math.PI / 6) * 1.732 })
  for (const t of tiles) {
    const sz = SPR * k * 1.05
    ctx.drawImage(sprite(t), cx + t.x * R * k - sz / 2, cy + t.y * R * k - sz / 2, sz, sz)
  }
}
function glowAt(x, y, r, color) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
}
function centreRule(x, y, w) {
  const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0)
  g.addColorStop(0, 'rgba(242,182,50,0)')
  g.addColorStop(0.5, 'rgba(242,182,50,0.8)')
  g.addColorStop(1, 'rgba(242,182,50,0)')
  ctx.fillStyle = g
  ctx.fillRect(x - w / 2, y, w, 2)
}

function drawTitle() {
  drawFelt()
  const cx = W / 2
  const top = fit.safe.top
  drawRing(cx, top + 132, 0.6)
  metal('Lucky Hex', cx, top + 304, (px) => serif(px, true), 124, W - 120, CREAM_METAL)
  centreRule(cx, top + 378, 420)
  ctx.font = sans(500, 24)
  ctx.fillStyle = SOFT
  ctx.fillText(`${RULES.spins} spins. Win as much as you can.`, cx, top + 412)
  if (save.data.best) label(`BEST  ${fmt(save.data.best)}`, cx, top + 450, GOLD, 17)
  titleMenu.place({ x: cx, y: top + 516 })
  titleMenu.draw(ctx, sans(600, 24))
}

function drawResults() {
  const s = state.session
  drawFelt()
  ctx.fillStyle = 'rgba(0,0,0,0.25)'
  ctx.fillRect(-40, -40, W + 80, H + 80)
  const cx = W / 2
  const top = fit.safe.top
  label('OUT OF SPINS', cx, top + 120, SOFT, 18)
  metal(fmt(s.winnings), cx, top + 220, serif, 150, W - 160, GOLD_METAL)
  centreRule(cx, top + 312, 420)
  const best = state.newBest && s.winnings > 0
  if (best) label('NEW BEST', cx, top + 350, GOLD, 20)
  ctx.font = sans(500, 22)
  ctx.fillStyle = SOFT
  const line = best ? (state.best ? `${fmt(s.winnings - state.best)} more than your last best.` : 'Your first winnings on the table.') : `Your best is ${fmt(save.data.best)}.`
  ctx.fillText(line, cx, top + (best ? 386 : 360))
  const stats = [
    ['BIGGEST PAYOUT', fmt(s.stats.bestSpin)],
    ['BIGGEST CLUSTER', `${s.stats.bestCluster} gems`],
    ['FREE SPIN ROUNDS', `${s.stats.freeRounds}`],
    ['JACKPOTS', `${s.stats.jackpots}`]
  ]
  const gap = Math.min(250, (W - 120) / stats.length)
  stats.forEach(([name, value], i) => {
    const x = cx + (i - (stats.length - 1) / 2) * gap
    label(name, x, top + 470, SOFT, 16)
    metal(value, x, top + 512, serif, 40, gap - 20, CREAM_METAL)
  })
  overMenu.place({ x: cx, y: top + 630 })
  overMenu.draw(ctx, sans(600, 24))
}

function drawPause() {
  const s = state.session
  ctx.fillStyle = 'rgba(2,18,14,0.82)'
  ctx.fillRect(-40, -40, W + 80, H + 80)
  const cx = W / 2
  const top = fit.safe.top
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  metal('Paused', cx, top + 130, (px) => serif(px, true), 76, W - 120, CREAM_METAL)
  centreRule(cx, top + 186, 360)
  ctx.font = sans(500, 21)
  ctx.fillStyle = SOFT
  ctx.fillText(`Winnings ${fmt(s.winnings)}   ·   ${s.free ? `${s.free.left} free spins` : `${s.spinsLeft} spins`} left   ·   Best ${fmt(save.data.best)}`, cx, top + 222)
  pauseMenu.place({ x: cx, y: top + 300 })
  pauseMenu.draw(ctx, sans(600, 24))
}

function draw() {
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (state.howto) {
    drawHowTo()
  } else if (state.screen === 'title') {
    drawTitle()
  } else if (state.screen === 'settings') {
    drawFelt()
    settingsScreen.draw(ctx, { ui })
  } else if (state.screen === 'gameover') {
    drawResults()
  } else {
    if (state.shake > 0) ctx.translate((Math.random() - 0.5) * 16 * state.shake, (Math.random() - 0.5) * 16 * state.shake)
    drawFelt()
    drawFrame()
    drawBoard()
    drawRail()
    drawBanner()
    if (state.flash > 0) {
      ctx.fillStyle = `rgba(255,240,180,${state.flash * 0.5})`
      ctx.fillRect(-40, -40, W + 80, H + 80)
    }
    if (state.screen === 'playing') ui.pauseButton(ctx, pauseButton())
    if (state.screen === 'paused') drawPause()
  }
  ctx.restore()
  canvas.style.cursor = 'default'
  if (debug) drawDebug()
}

function drawDebug() {
  ctx.save()
  ctx.font = '500 16px monospace'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillStyle = 'rgba(0,0,0,0.7)'
  ctx.fillRect(8, 8, 420, 96)
  ctx.fillStyle = '#9fe'
  ctx.fillText(`screen ${state.screen}  phase ${state.phase}  mode ${input.mode}`, 16, 16)
  ctx.fillText(`fps ${fps.toFixed(0)}  scale ${fit.scale.toFixed(2)}  dpr ${fit.dpr}  ${W}×${H}`, 16, 36)
  ctx.fillText(`cursor ${state.cursor}  particles ${particles.length}  step ${anim?.step?.type ?? '-'}`, 16, 56)
  ctx.fillText(`seed ${state.session?.seed ?? '-'}  gems ${state.session?.stats.tiles ?? 0}`, 16, 76)
  ctx.restore()
}

let last = performance.now()
let fps = 60
function frame(now) {
  const dt = Math.min(1 / 20, (now - last) / 1000)
  last = now
  fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05
  input.update(dt)
  update(dt)
  draw()
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
