// Lucky Hex: a glossy hex puzzle in a slot cabinet. The rules live in logic.js; this file shows a
// session, takes every input and plays back what each spin did, step by step.
import { input } from './input.js'
import { createMenu } from './menu.js'
import { fitCanvas } from './fit.js'
import { createAudio } from './audio.js'
import { createSave, createSettings } from './save.js'
import { createSettingsScreen } from './settings.js'
import { createTheme, createUI, wrapText } from './ui.js'
import { COLS, ROWS, BOARD_W, BOARD_H, JUNCTIONS, FEATURES, TUNING as RULES, cellXY, createSession, spin, nudge, bet, baseMult, rollFeatures, takeFeature, lines, wager, setBet, hold, nearMisses, rideOffer } from './logic.js'

const ID = 'lucky-hex'
const MIN_W = 1280
const MIN_H = 800
const canvas = document.getElementById('game')
const fit = fitCanvas(canvas, { w: MIN_W, h: MIN_H, letterbox: '#1f0509', fill: true })
const ctx = fit.ctx
input.attach(canvas, MIN_W, MIN_H)
let W = fit.w
let H = fit.h

const settings = createSettings(ID, { marks: false })
const audio = createAudio({ settings })
const save = createSave(ID, 1, { best: { classic: 0, roller: 0 }, bestRound: 0, seen: {} })

/** How the game looks, sounds and moves. The rules' numbers are in logic.js (TUNING there). */
const TUNING = {
  R: 42, // a hex, centre to corner, in game px
  rotateTime: 0.13, // seconds per third of a turn
  clearTime: 0.3,
  fallBase: 0.16,
  fallPerRow: 0.045,
  tierTime: 1.15,
  jackpotTime: 2.8,
  countSpeed: 6, // how fast shown numbers chase the real ones
  maxParticles: 260,
  rules: RULES
}
const R = TUNING.R

const GEMS = [
  ['#ff9aa0', '#e8222e', '#7d0710'], // ruby
  ['#9ccdff', '#1f72ee', '#0a2f86'], // sapphire
  ['#fff0a8', '#f0a80e', '#8a5200'], // topaz
  ['#a8f5b4', '#23ad45', '#0a5a20'], // emerald
  ['#e0bbff', '#8f3fee', '#44118c'], // amethyst
  ['#ffffff', '#b9c4d6', '#56607a'], // pearl
  ['#a5fbf2', '#12b5b0', '#06595c'] // aqua
]
const GOLD = '#ffd23d'
const CREAM = '#fff4dc'
const MUTED = '#e5c9a0'

const theme = createTheme({ accent: GOLD, info: '#ff5a3c' })
const ui = createUI({ fit, input, settings, theme, template: 'marquee', name: 'Lucky Hex', tagline: 'Spin three gems, match colours, ride the tumbles.' })
const font = (weight, px) => ui.font('display', weight, px)
const fmt = (n) => Math.round(n).toLocaleString('en-US')

const state = {
  screen: 'title', // title | playing | paused | settings | gameover
  from: 'title',
  mode: 'classic',
  session: null,
  phase: 'idle', // idle | anim | reels
  cursor: 0,
  nudgeMode: false,
  nudgeCol: 4,
  holdMode: false,
  holdCell: [0, 0],
  near: [], // rings one gem short, pointed out on the board
  touchDir: 1,
  time: 0,
  shake: 0,
  flash: 0,
  newBest: false,
  freeBase: 0
}
let view = [] // view[c][r] → the tile drawn there
let anim = null // { steps, i, t, dur, step, data }
let hud = {} // what the HUD shows; it follows the session step by step
let shown = { winnings: 0, target: 0, spin: 0, spinTarget: 0, tiles: 0, jackpot: 0 }
let popups = []
let particles = []
let banner = null // { title, sub, t, dur, color, big }
let toast = null // { text, t }
let reels = null
const debug = new URLSearchParams(location.search).has('debug')
window.__game = { state, TUNING, save, settings, get session() { return state.session }, get titleMenu() { return titleMenu }, get pauseMenu() { return pauseMenu }, get pauseButton() { return pauseButton() } }

const titleMenu = createMenu(
  [
    {
      id: 'classic',
      label: 'Classic',
      verb: 'Play',
      description: 'Every winning spin costs a credit. Only clusters of five or more and rings pay credits back, so build before you spin.',
      get chips() {
        return save.data.best.classic ? [{ text: `Best ${fmt(save.data.best.classic)}`, accent: true }] : ['Endless']
      }
    },
    {
      id: 'roller',
      label: 'High Roller',
      verb: 'Play',
      description: 'Beat a payout target in a few spins. Bet more to light more paylines, then pick a feature on the bonus reels.',
      get chips() {
        return save.data.bestRound ? [{ text: `Best round ${save.data.bestRound}`, accent: true }] : ['Rounds']
      }
    },
    { id: 'settings', label: 'Settings', secondary: true }
  ],
  { style: 'console' }
)
const pauseMenu = createMenu(
  [
    { id: 'resume', label: 'Resume' },
    { id: 'restart', label: 'Restart' },
    { id: 'settings', label: 'Settings' },
    { id: 'title', label: 'Quit to title' }
  ],
  { style: 'console' }
)
const overMenu = createMenu(
  [
    { id: 'again', label: 'Play again' },
    { id: 'title', label: 'Title', button: 'b' }
  ],
  { style: 'console', direction: 'row' }
)
const settingsScreen = createSettingsScreen({
  settings,
  audio,
  style: 'console',
  name: 'Lucky Hex',
  extra: [{ id: 'marks', label: 'Gem marks', type: 'toggle', value: false, section: 'Game', description: 'A shape on every gem, so colours can be told apart without colour.', onChange: () => sprites.clear() }]
})

// ---------- layout ----------
function geom() {
  const bw = BOARD_W * R
  const bh = BOARD_H * R
  const top = fit.safe.top + 108
  return { x0: W / 2 - bw / 2, y0: top + Math.max(0, (H - top - 36 - bh) / 2), bw, bh }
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
const pauseButton = () => ({ x: W - fit.safe.right - 88, y: fit.safe.top + 26, w: 56, h: 56 })
const leftX = () => Math.max(fit.safe.left + 32, geom().x0 - 330)
const rightX = () => geom().x0 + geom().bw + 50
const nudgeButton = () => ({ x: leftX(), y: geom().y0 + geom().bh - 76, w: 250, h: 72 })
// Above it, the mode's own button: Hold in Classic, the bet in High Roller.
const specialButton = () => ({ x: leftX(), y: geom().y0 + geom().bh - 160, w: 250, h: 72 })
const dirButton = () => ({ x: rightX(), y: geom().y0 + geom().bh - 76, w: 250, h: 72 })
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
  bust: () => [7, 4, 0, -5].forEach((n, k) => audio.tone({ freq: note(n - 12), dur: 0.3, type: 'sawtooth', gain: 0.09, delay: k * 0.18 })),
  nudge: () => audio.tone({ freq: 220, dur: 0.12, type: 'square', slide: -80, gain: 0.09 }),
  reel: () => audio.tone({ freq: 500 + Math.random() * 300, dur: 0.03, type: 'square', gain: 0.04 }),
  stop: () => audio.tone({ freq: 180, dur: 0.1, type: 'square', gain: 0.12 }),
  hold: () => [0, 12].forEach((n, k) => audio.tone({ freq: note(n), dur: 0.09, type: 'square', gain: 0.1, delay: k * 0.07 })),
  bet: (level) => audio.tone({ freq: note([0, 4, 7][level - 1] + 12), dur: 0.1, type: 'square', gain: 0.1 }),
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

// ---------- tile sprites ----------
const sprites = new Map()
const SPR = Math.ceil(R * 2 + 10)
function hexPath(c, x, y, r) {
  c.beginPath()
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i
    c[i ? 'lineTo' : 'moveTo'](x + r * Math.cos(a), y + r * Math.sin(a))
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
  const wild = tile.c === -1
  const col = wild ? ['#fffbe6', '#ffd23d', '#8a5200'] : GEMS[tile.c]
  // The body: light at the top, deep at the bottom, a dark rim.
  let g = c.createLinearGradient(0, y - R, 0, y + R)
  if (wild && c.createConicGradient) {
    g = c.createConicGradient(0, x, y)
    ;['#ff5a6a', '#ffd23d', '#5fe08a', '#4aa8ff', '#b06bff', '#ff5a6a'].forEach((v, i) => g.addColorStop(i / 5, v))
  } else {
    g.addColorStop(0, col[0])
    g.addColorStop(0.5, col[1])
    g.addColorStop(1, col[2])
  }
  hexPath(c, x, y, R * 0.94)
  c.fillStyle = g
  c.fill()
  c.lineWidth = 2.5
  c.strokeStyle = wild ? '#fff4c2' : col[2]
  c.stroke()
  // The table of the gem: a smaller, flatter hex.
  hexPath(c, x, y + 1.5, R * 0.72)
  c.fillStyle = wild ? 'rgba(40,10,60,0.55)' : col[1]
  c.globalAlpha = wild ? 1 : 0.6
  c.fill()
  c.globalAlpha = 1
  // The gloss across the top.
  const gl = c.createLinearGradient(0, y - R * 0.8, 0, y)
  gl.addColorStop(0, 'rgba(255,255,255,0.85)')
  gl.addColorStop(1, 'rgba(255,255,255,0.05)')
  c.beginPath()
  const q = R * 0.8
  c.moveTo(x - q, y - 2)
  c.lineTo(x - q / 2, y - 2 - q * 0.866)
  c.lineTo(x + q / 2, y - 2 - q * 0.866)
  c.lineTo(x + q, y - 2)
  c.quadraticCurveTo(x, y - q * 0.25, x - q, y - 2)
  c.fillStyle = gl
  c.fill()
  c.fillStyle = 'rgba(255,255,255,0.55)'
  c.beginPath()
  c.arc(x + R * 0.42, y + R * 0.44, 2.6, 0, 7)
  c.fill()

  const ink = wild ? '#3a0a50' : col[2]
  const outlined = (draw) => {
    c.lineJoin = 'round'
    c.lineWidth = 5
    c.strokeStyle = ink
    c.fillStyle = '#ffffff'
    draw()
  }
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  if (tile.s === 'seven') {
    outlined(() => {
      c.font = `italic 900 ${R * 0.95}px Arial Black, Arial, sans-serif`
      c.strokeText('7', x - 1, y + 3)
      c.fillText('7', x - 1, y + 3)
    })
  } else if (tile.s === 'bar') {
    c.fillStyle = '#15100c'
    c.strokeStyle = GOLD
    c.lineWidth = 2.5
    c.beginPath()
    c.rect(x - R * 0.56, y - R * 0.24, R * 1.12, R * 0.52)
    c.fill()
    c.stroke()
    c.fillStyle = GOLD
    c.font = `900 ${R * 0.38}px Arial Black, Arial, sans-serif`
    c.fillText('BAR', x, y + 2.5)
  } else if (tile.s === 'scatter') {
    c.beginPath()
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 ? R * 0.24 : R * 0.56
      const a = -Math.PI / 2 + (i * Math.PI) / 5
      c[i ? 'lineTo' : 'moveTo'](x + rr * Math.cos(a), y + 2 + rr * Math.sin(a))
    }
    c.closePath()
    c.lineJoin = 'round'
    c.lineWidth = 5
    c.strokeStyle = '#3a2200'
    c.stroke()
    const sg = c.createLinearGradient(0, y - R * 0.5, 0, y + R * 0.5)
    sg.addColorStop(0, '#fffbd0')
    sg.addColorStop(1, '#ffb400')
    c.fillStyle = sg
    c.fill()
  } else if (tile.s === 'wild') {
    outlined(() => {
      c.font = `900 ${R * 0.4}px Arial Black, Arial, sans-serif`
      c.strokeText('WILD', x, y + 3)
      c.fillText('WILD', x, y + 3)
    })
  } else if (settings.data.marks && !wild) {
    // A shape per colour, for players who can't tell the colours apart.
    c.fillStyle = 'rgba(255,255,255,0.92)'
    c.strokeStyle = ink
    c.lineWidth = 2
    const m = R * 0.22
    c.beginPath()
    if (tile.c === 0) c.arc(x, y + 4, m, 0, 7)
    else if (tile.c === 1) (c.moveTo(x, y + 4 - m * 1.2), c.lineTo(x + m * 1.1, y + 4 + m), c.lineTo(x - m * 1.1, y + 4 + m), c.closePath())
    else if (tile.c === 2) c.rect(x - m, y + 4 - m, m * 2, m * 2)
    else if (tile.c === 3) (c.moveTo(x, y + 4 - m * 1.3), c.lineTo(x + m * 1.1, y + 4), c.lineTo(x, y + 4 + m * 1.3), c.lineTo(x - m * 1.1, y + 4), c.closePath())
    else if (tile.c === 4) (c.rect(x - m * 1.3, y + 4 - m * 0.45, m * 2.6, m * 0.9))
    else if (tile.c === 5) (c.rect(x - m * 0.45, y + 4 - m * 1.3, m * 0.9, m * 2.6), c.rect(x - m * 1.3, y + 4 - m * 0.45, m * 2.6, m * 0.9))
    else (c.arc(x - m * 0.8, y + 4, m * 0.6, 0, 7), c.moveTo(x + m * 1.4, y + 4), c.arc(x + m * 0.8, y + 4, m * 0.6, 0, 7))
    c.fill()
    c.stroke()
  }
  sprites.set(k, s)
  return s
}

// ---------- a session on screen ----------
function snapshot() {
  const s = state.session
  return { credits: s.credits, level: s.level, round: s.round, spinsLeft: s.spinsLeft, roundWinnings: s.roundWinnings, target: s.target, scatter: s.scatter, nudges: s.nudges, bet: bet(s), mult: baseMult(s), free: s.free ? { ...s.free } : null, paylines: lines(s), levelTiles: s.levelTiles, holds: s.holds, betLevel: s.betLevel, wager: wager(s), ride: s.ride }
}
function rebuildView() {
  const s = state.session
  view = s.board.map((col, c) => col.map((t, r) => ({ id: t.id, c: t.c, s: t.s, held: !!t.held, col: c, row: r, px: null, py: null, sc: 1, al: 1 })))
}
function startSession(mode) {
  state.mode = mode
  state.session = createSession(mode, (Date.now() ^ (Math.random() * 1e9)) >>> 0)
  rebuildView()
  hud = snapshot()
  shown = { winnings: 0, target: 0, spin: 0, spinTarget: 0, tiles: 0, jackpot: state.session.jackpot }
  popups = []
  particles = []
  banner = null
  toast = null
  anim = null
  reels = null
  Object.assign(state, { screen: 'playing', phase: 'idle', nudgeMode: false, holdMode: false, near: nearMisses(state.session.board), shake: 0, flash: 0, newBest: false, cursor: Math.floor(JUNCTIONS.length / 2) })
  tip('start', input.mode === 'gamepad' || input.mode === 'keyboard' ? `Three gems of a colour that touch is a win. ${input.label('a')} spins right, ${input.label('b')} spins left.` : `${input.label('a')} where three gems meet to spin them. Three of a colour that touch is a win.`)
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
  const best = save.data.best[state.mode]
  state.newBest = s.winnings > best
  state.best = best
  if (state.newBest) save.data.best[state.mode] = s.winnings
  if (state.mode === 'roller') save.data.bestRound = Math.max(save.data.bestRound, s.round - 1)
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
  seven: 'A 7 multiplies its cluster by seven. Steer it into your biggest match.',
  bar: 'A BAR adds a flat bonus to its cluster.',
  scatter: `Clear ${RULES.scatterNeed} stars to win free spins.`,
  wild: 'A Wild matches any colour.'
}
function tipsForBoard() {
  if (!toast && save.data.seen.spun) {
    const pad = input.mode === 'gamepad' || input.mode === 'keyboard'
    if (state.mode === 'classic') tip('hold', `${pad ? input.label('x') : 'The Hold button'} holds a gem: it sits out the next winning spin and stays put while the others fall.`)
    else tip('bet', `${pad ? input.label('x') : 'The Bet button'} changes your bet. A bigger bet lights more lines, and a cluster that crosses two lines multiplies them. Only Bet Max can win the jackpot.`)
  }
  for (const col of view) for (const t of col) if (t.s && TIPS[t.s] && !save.data.seen[t.s] && !toast) tip(t.s, TIPS[t.s])
}

function play(steps) {
  anim = { steps, i: -1, t: 0, dur: 0, step: null, data: null }
  state.phase = 'anim'
  state.freeBase = hud.free ? hud.free.total : 0
  shown.spin = shown.spinTarget = 0
  shown.tiles = 0
  nextStep()
}
function trySpin(dir) {
  const res = spin(state.session, state.cursor, dir)
  if (res.ok) save.data.seen.spun = 1
  if (res.steps.length) play(res.steps)
}
function tryHold([c, r]) {
  state.holdMode = false
  const res = hold(state.session, c, r)
  if (res.ok) play(res.steps)
  else sfx.dud()
}
function cycleBet() {
  const s = state.session
  if (setBet(s, (s.betLevel % RULES.bets.length) + 1)) {
    hud = snapshot()
    sfx.bet(s.betLevel)
  } else sfx.dud()
}
function tryNudge(col) {
  state.nudgeMode = false
  const res = nudge(state.session, col)
  if (res.ok) play(res.steps)
}

function nextStep() {
  anim.i++
  const st = anim.steps[anim.i]
  if (!st) {
    anim = null
    state.phase = state.session.awaitingFeature ? 'reels' : 'idle'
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
  const s = state.session
  switch (st.type) {
    case 'rotate': {
      const j = JUNCTIONS[st.junction]
      anim.data = { tiles: j.cells.map(([c, r]) => view[c][r]), from: j.cells.map(([c, r]) => cellPos(c, r)) }
      anim.dur = TUNING.rotateTime * st.turns
      st.win ? sfx.spin() : sfx.dud()
      break
    }
    case 'blocked':
      anim.dur = 0.1
      sfx.dud()
      break
    case 'hold':
      view[st.cell[0]][st.cell[1]].held = true
      hud.holds = Math.max(0, hud.holds - 1)
      anim.dur = 0.2
      sfx.hold()
      break
    case 'release':
      for (const col of view) for (const t of col) if (t) t.held = false
      anim.dur = 0
      break
    case 'scatterPay': {
      shown.target += st.payout
      shown.spinTarget += st.payout
      for (const [c, r] of st.cells) {
        const p = cellPos(c, r)
        for (let k = 0; k < 6 && particles.length < TUNING.maxParticles; k++) {
          const a = Math.random() * 7
          particles.push({ x: p.x, y: p.y, vx: Math.cos(a) * 160, vy: Math.sin(a) * 160 - 80, t: 0, dur: 0.6, col: GOLD })
        }
      }
      popups.push({ x: geom().x0 + geom().bw / 2, y: geom().y0 + geom().bh - 30, text: `+${fmt(st.payout)}`, tag: `${st.cells.length} SCATTERS PAY`, t: 0, dur: 1.2, size: 34, gold: true })
      anim.dur = 0.45
      sfx.tier(0)
      break
    }
    case 'jackpotMissed': {
      const p = cellPos(st.center[0], st.center[1])
      popups.push({ x: p.x, y: p.y, text: 'BET MAX WINS THE JACKPOT', tag: '', t: 0, dur: 2, size: 28, gold: true })
      anim.dur = 0
      break
    }
    case 'nudge': {
      const col = view[st.col]
      col.unshift(col.pop())
      col.forEach((t, r) => (t.row = r))
      anim.dur = 0.24
      sfx.nudge()
      hud.nudges = Math.max(0, hud.nudges - 1)
      break
    }
    case 'clear': {
      anim.data = { tiles: st.cells.map(([c, r]) => view[c][r]) }
      anim.dur = TUNING.clearTime
      for (const [c, r] of st.wilds) Object.assign(view[c][r], { c: -1, s: 'wild' })
      shown.target += st.payout
      shown.spinTarget += st.payout
      shown.tiles += st.cells.length
      if (!hud.free) hud.scatter = Math.min(RULES.scatterNeed, hud.scatter + st.scatters)
      sfx.clear(st.tumble, st.cells.length)
      if (!settings.data.reducedShake) state.shake = Math.min(0.5, 0.08 + st.cells.length * 0.012 + st.tumble * 0.03)
      for (const g of st.groups) {
        const pts = g.cells.map(([c, r]) => cellPos(c, r))
        const x = pts.reduce((a, p) => a + p.x, 0) / pts.length
        const y = pts.reduce((a, p) => a + p.y, 0) / pts.length
        if (g.jackpot) continue
        const tags = [g.sevens ? `7 ×${RULES.sevenMult * g.sevens}` : '', g.payline ? (state.mode === 'roller' ? `LINES ×${g.lineMult}` : 'PAYLINE ×2') : '', g.credits ? `+${g.credits} CREDIT${g.credits > 1 ? 'S' : ''}` : '', g.ring ? 'RING' : ''].filter(Boolean).join(' · ')
        popups.push({ x, y, text: `+${fmt(g.payout)}`, tag: tags, t: 0, dur: 1.1, size: Math.min(56, 30 + Math.log10(Math.max(10, g.payout)) * 3 + st.tumble * 2) })
        const col = g.color >= 0 ? GEMS[g.color][0] : GOLD
        const per = settings.data.quality === 'low' ? 2 : 5
        for (const p of pts) for (let k = 0; k < per && particles.length < TUNING.maxParticles; k++) {
          const a = Math.random() * 7
          const v = 80 + Math.random() * 260
          particles.push({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, t: 0, dur: 0.5 + Math.random() * 0.4, col })
        }
      }
      if (st.tumble >= 2) popups.push({ x: geom().x0 + geom().bw / 2, y: geom().y0 - 4, text: `TUMBLE ×${st.tumble}`, tag: '', t: 0, dur: 0.9, size: 30, gold: true })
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
        const t = { id: sp.tile.id, c: sp.tile.c, s: sp.tile.s, held: false, col: sp.col, row: sp.to, px: null, py: null, sc: 1, al: 1 }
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
      shown.target += st.payout - st.base - st.wager
      shown.spinTarget += st.payout - st.base
      if (st.jackpot) {
        banner = { title: 'JACKPOT', sub: `+${fmt(st.jackpot)}`, t: 0, dur: TUNING.jackpotTime, big: true }
        anim.dur = TUNING.jackpotTime
        sfx.jackpot()
        if (!settings.data.reducedShake) (state.shake = 0.9), (state.flash = 0.6)
      } else if (st.tier) {
        const i = RULES.tiers.indexOf(st.tier)
        banner = { title: st.tier.name.toUpperCase(), sub: `×${st.tier.mult}  ·  +${fmt(st.payout)}`, t: 0, dur: TUNING.tierTime + i * 0.25, big: i === 2 }
        anim.dur = banner.dur
        sfx.tier(i)
        if (!settings.data.reducedShake) state.flash = 0.25 + i * 0.12
      } else anim.dur = 0.12
      if (st.retrigger) popups.push({ x: geom().x0 + geom().bw / 2, y: geom().y0 + geom().bh / 2, text: `+${st.retrigger} FREE SPIN${st.retrigger > 1 ? 'S' : ''}`, tag: '', t: 0, dur: 1.2, size: 40, gold: true })
      break
    }
    case 'freeStart':
      banner = { title: 'FREE SPINS', sub: `${st.spins} spins on the house. The multiplier only climbs.`, t: 0, dur: 1.9, big: true }
      anim.dur = 1.9
      hud = snapshot()
      state.freeBase = -shown.spinTarget
      sfx.free()
      break
    case 'freeEnd':
      banner = { title: 'TOTAL WIN', sub: fmt(st.total), t: 0, dur: 2.3, big: true, count: st.total }
      anim.dur = 2.3
      hud = snapshot()
      sfx.tier(2)
      break
    case 'level':
      banner = { title: `LEVEL ${st.level}`, sub: `Bet ×${st.bet}  ·  +${st.credits} credits  ·  Hold is back${st.newColor ? '  ·  a new gem joins the reels' : ''}`, t: 0, dur: 1.2 }
      anim.dur = 1.2
      hud = snapshot()
      sfx.tier(0)
      break
    case 'roundClear':
      banner = { title: 'TARGET HIT', sub: `Round ${st.round} cleared. To the bonus reels.`, t: 0, dur: 1.4 }
      anim.dur = 1.4
      sfx.tier(1)
      break
    case 'bust':
      banner = { title: 'BUST', sub: state.mode === 'classic' ? 'Out of credits.' : st.lost ? `Short of the target. The ${fmt(st.lost)} you let ride is gone.` : 'Out of spins, short of the target.', t: 0, dur: 1.6, bad: true }
      anim.dur = 1.6
      sfx.bust()
      break
    case 'reshuffle':
      rebuildView()
      for (const col of view) for (const t of col) t.al = 0
      banner = { title: 'RESHUFFLE', sub: 'No winning spin was left, so the reels were dealt again.', t: 0, dur: 1.2 }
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
  } else if (st.type === 'nudge') {
    const step = Math.sqrt(3) * R
    view[st.col].forEach((t, r) => {
      t.py = cellPos(st.col, r).y - step * (1 - easeOut(k))
      if (r === 0) t.al = k
    })
    if (k >= 1) view[st.col].forEach((t) => ((t.py = null), (t.al = 1)))
  } else if (st.type === 'clear') {
    for (const t of d.tiles) {
      t.sc = k < 0.35 ? 1 + 0.3 * (k / 0.35) : 1.3 * (1 - (k - 0.35) / 0.65)
      t.al = k < 0.35 ? 1 : 1 - (k - 0.35) / 0.65
      t.hot = 1 - k
    }
    if (k >= 1) for (const [c, r] of st.cells) view[c][r] = null
  } else if (st.type === 'fall') {
    const e = k * k
    for (const m of d.list) {
      const to = cellPos(m.col, m.to).y
      m.t.py = m.fromY + (to - m.fromY) * e
    }
    if (k >= 1) {
      for (const m of d.list) m.t.py = null
      sfx.land()
    }
  } else if (st.type === 'reshuffle') {
    for (const col of view) for (const t of col) t.al = Math.min(1, k * 2)
  }
  if (k >= 1) {
    if (st.type === 'roundClear') return openReels()
    nextStep()
  }
}

// ---------- the bonus reels (High Roller, between rounds) ----------
function reelMenu(kind) {
  const names = reels.offer.map((id) => FEATURES.find((f) => f.id === id).name)
  const offer = rideOffer(state.session)
  const items =
    kind === 'ride'
      ? [
          { id: 'cash', label: 'Cash out' },
          { id: 'ride', label: `Let ${fmt(offer)} ride` }
        ]
      : kind === 'hold'
      ? [...names.map((n, i) => ({ id: `hold${i}`, label: `Hold ${n}` })), { id: 'cancel', label: 'Back' }]
      : [...names.map((n, i) => ({ id: `take${i}`, label: `Take ${n}` })), ...(reels.respun ? [] : [{ id: 'respin', label: 'Hold one and respin' }])]
  reels.kind = kind
  reels.menu = createMenu(items, { width: 560, height: 58, gap: 10, accent: GOLD })
}
function openReels() {
  anim = null
  banner = null
  state.phase = 'reels'
  reels = { offer: rollFeatures(state.session), respun: false, spinT: 1.5, held: -1, tick: 0, ride: false }
  // A surplus over the target is first cashed out or let ride.
  if (rideOffer(state.session) > 0) (reels.spinT = 0), reelMenu('ride')
  else reelMenu('take')
}
function updateReels(dt) {
  if (reels.spinT > 0) {
    reels.spinT -= dt
    reels.tick -= dt
    if (reels.tick <= 0) (reels.tick = 0.06), sfx.reel()
    if (reels.spinT <= 0) sfx.stop()
    return
  }
  reels.menu.place({ x: W / 2, y: geom().y0 + 330 })
  const choice = reels.menu.update(input, dt)
  if (!choice) return
  if (choice === 'cash' || choice === 'ride') {
    reels.ride = choice === 'ride'
    reels.spinT = 1.5
    return reelMenu('take')
  }
  if (reels.kind === 'ride') return
  if (choice === 'respin') return reelMenu('hold')
  if (choice === 'cancel' || (choice === 'back' && reels.kind === 'hold')) return reelMenu('take')
  if (choice.startsWith('hold')) {
    const i = +choice.slice(4)
    reels.held = i
    reels.offer = rollFeatures(state.session, reels.offer.map((id, k) => (k === i ? id : null)))
    reels.respun = true
    reels.spinT = 1.2
    return reelMenu('take')
  }
  if (choice.startsWith('take')) {
    takeFeature(state.session, reels.offer[+choice.slice(4)], reels.ride)
    reels = null
    hud = snapshot()
    state.phase = 'idle'
    banner = { title: `ROUND ${state.session.round}`, sub: `Target ${fmt(state.session.target)} in ${state.session.spinsLeft} spins${state.session.ride ? `  ·  ${fmt(state.session.ride)} riding` : ''}`, t: 0, dur: 1.5 }
    sfx.free()
  }
}

// ---------- update ----------
function update(dt) {
  state.time += dt
  switch (state.screen) {
    case 'title': {
      const choice = titleMenu.update(input, dt)
      if (choice === 'classic' || choice === 'roller') startSession(choice)
      if (choice === 'settings') openSettings('title')
      return
    }
    case 'settings':
      if (settingsScreen.update(input, dt) === 'back') state.screen = state.from
      return
    case 'paused': {
      const choice = pauseMenu.update(input, dt)
      if (choice === 'resume' || choice === 'back') state.screen = 'playing'
      if (choice === 'restart') startSession(state.mode)
      if (choice === 'settings') openSettings('paused')
      if (choice === 'title') state.screen = 'title'
      return
    }
    case 'gameover': {
      const choice = overMenu.update(input, dt)
      if (choice === 'again') startSession(state.mode)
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
  if (state.phase === 'reels') return updateReels(dt)

  // Idle: choose a junction and spin it, or nudge a column.
  const s = state.session
  const pointerMode = input.mode === 'mouse' || input.mode === 'touch'
  const g = geom()
  const onBoard = p.active && p.x > g.x0 - 20 && p.x < g.x0 + g.bw + 20 && p.y > g.y0 - 20 && p.y < g.y0 + g.bh + 20
  if (pointerMode && p.pressed && inside(p, nudgeButton())) {
    if (s.nudges > 0) state.nudgeMode = !state.nudgeMode
    return
  }
  if (pointerMode && p.pressed && inside(p, dirButton())) {
    state.touchDir = -state.touchDir
    sfx.move()
    return
  }
  if (pointerMode && p.pressed && inside(p, specialButton())) {
    if (state.mode === 'roller') cycleBet()
    else if (s.holds > 0) (state.holdMode = !state.holdMode), (state.nudgeMode = false)
    return
  }
  if (input.pressed('x') && !state.nudgeMode) {
    if (state.mode === 'roller') cycleBet()
    else if (s.holds > 0) {
      state.holdMode = !state.holdMode
      state.holdCell = JUNCTIONS[state.cursor].cells[0]
    }
    return
  }
  if (state.holdMode) {
    if (pointerMode) {
      if (onBoard) {
        let bd = Infinity
        for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
          const q = cellPos(c, r)
          const d = Math.hypot(q.x - p.x, q.y - p.y)
          if (d < bd) (bd = d), (state.holdCell = [c, r])
        }
        if (input.mode === 'mouse' ? p.pressed : p.released) tryHold(state.holdCell)
      }
      return
    }
    const step = input.navX || input.navY
    if (step) {
      const cells = JUNCTIONS[state.cursor].cells
      const i = cells.findIndex(([c, r]) => c === state.holdCell[0] && r === state.holdCell[1])
      state.holdCell = cells[(i + step + 3) % 3]
      sfx.move()
    }
    if (input.pressed('b')) state.holdMode = false
    else if (input.pressed('a')) tryHold(state.holdCell)
    return
  }
  if (input.pressed('y') && s.nudges > 0) {
    state.nudgeMode = !state.nudgeMode
    state.nudgeCol = JUNCTIONS[state.cursor].cells[0][0]
    return
  }
  if (state.nudgeMode) {
    if (input.navX) (state.nudgeCol = (state.nudgeCol + input.navX + COLS) % COLS), sfx.move()
    if (pointerMode && onBoard) state.nudgeCol = Math.max(0, Math.min(COLS - 1, Math.round(((p.x - g.x0) / R - 1) / 1.5)))
    if (input.pressed('b')) state.nudgeMode = false
    else if (pointerMode ? p.released && onBoard : input.pressed('a')) tryNudge(state.nudgeCol)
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
function drawKeyArt(c, r) {
  const g = c.createRadialGradient(r.x + r.w / 2, r.y + r.h / 2, 20, r.x + r.w / 2, r.y + r.h / 2, Math.max(r.w, r.h) * 0.7)
  g.addColorStop(0, '#8a1830')
  g.addColorStop(1, '#1f0509')
  c.fillStyle = g
  c.fillRect(r.x, r.y, r.w, r.h)
  // A ring of gems round a lucky 7.
  const cx = r.x + r.w / 2
  const cy = r.y + r.h / 2
  const k = Math.min(r.w, r.h) / 330
  const tiles = [{ c: 0, s: 'seven', x: 0, y: 0 }]
  for (let i = 0; i < 6; i++) tiles.push({ c: 2, s: null, x: Math.cos((Math.PI / 3) * i + Math.PI / 6) * 1.732, y: Math.sin((Math.PI / 3) * i + Math.PI / 6) * 1.732 })
  for (let i = 0; i < 6; i++) tiles.push({ c: [1, 3, 4, 1, 3, 4][i], s: i === 1 ? 'scatter' : i === 4 ? 'bar' : null, x: Math.cos((Math.PI / 3) * i) * 3, y: Math.sin((Math.PI / 3) * i) * 3 })
  c.globalAlpha = 0.3
  for (const t of tiles) {
    const s = SPR * k * 1.05
    c.drawImage(sprite(t), cx + t.x * R * k - s / 2, cy + t.y * R * k - s / 2, s, s)
  }
  c.globalAlpha = 1
}

function panel(x, y, w, h, line = '#7a4a2a') {
  ctx.fillStyle = 'rgba(0,0,0,0.38)'
  ctx.fillRect(x, y, w, h)
  ctx.strokeStyle = line
  ctx.lineWidth = 2
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2)
}
function label(text, x, y, color = MUTED, size = 24) {
  ctx.font = font(600, size)
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}
/** Text that shrinks to fit a width. */
function fitText(text, x, y, maxW, weight, size, color) {
  let px = size
  ctx.font = font(weight, px)
  while (ctx.measureText(text).width > maxW && px > 16) ctx.font = font(weight, (px -= 2))
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}

function drawCabinet() {
  const bg = ctx.createRadialGradient(W / 2, H * 0.55, 60, W / 2, H * 0.55, Math.max(W, H) * 0.75)
  bg.addColorStop(0, '#7a1426')
  bg.addColorStop(1, '#1f0509')
  ctx.fillStyle = bg
  ctx.fillRect(-40, -40, W + 80, H + 80)
  const g = geom()
  const pad = 24
  const fx = g.x0 - pad
  const fy = g.y0 - pad
  const fw = g.bw + pad * 2
  const fh = g.bh + pad * 2
  // The well the gems sit in, and its gold frame.
  ctx.fillStyle = '#14030a'
  ctx.fillRect(fx, fy, fw, fh)
  const gold = ctx.createLinearGradient(fx, fy, fx + fw, fy + fh)
  gold.addColorStop(0, '#fff2a8')
  gold.addColorStop(0.5, '#d99a1b')
  gold.addColorStop(1, '#7a4a00')
  ctx.strokeStyle = gold
  ctx.lineWidth = 10
  ctx.strokeRect(fx, fy, fw, fh)
  // Chasing bulbs round the frame (still, with reduced flash).
  const still = settings.data.reducedShake
  const phase = still ? 0 : Math.floor(state.time * (state.session?.free ? 8 : 3))
  const bulbs = []
  const nx = Math.round(fw / 34)
  const ny = Math.round(fh / 34)
  for (let i = 0; i <= nx; i++) bulbs.push([fx + (fw * i) / nx, fy])
  for (let i = 1; i < ny; i++) bulbs.push([fx + fw, fy + (fh * i) / ny])
  for (let i = nx; i >= 0; i--) bulbs.push([fx + (fw * i) / nx, fy + fh])
  for (let i = ny - 1; i >= 1; i--) bulbs.push([fx, fy + (fh * i) / ny])
  bulbs.forEach(([x, y], i) => {
    const on = (i + phase) % 3 === 0
    ctx.fillStyle = on ? '#fffbe0' : '#8a5a10'
    ctx.beginPath()
    ctx.arc(x, y, on ? 4.5 : 3.5, 0, 7)
    ctx.fill()
  })
}

function drawPaylines() {
  const g = geom()
  ctx.save()
  ctx.lineJoin = 'round'
  for (const line of hud.paylines || []) {
    const row = line.row
    ctx.globalAlpha = line.live ? 1 : 0.3
    ctx.beginPath()
    for (let c = 0; c < COLS; c++) {
      const p = cellPos(c, row)
      c ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)
    }
    ctx.strokeStyle = 'rgba(255,210,61,0.16)'
    ctx.lineWidth = R * 1.55
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255,210,61,0.55)'
    ctx.lineWidth = 2
    ctx.stroke()
    const y = cellPos(0, row).y
    ctx.fillStyle = GOLD
    for (const [x, d] of [[g.x0 - 14, 1], [g.x0 + g.bw + 14, -1]]) {
      const yy = x < g.x0 ? y : cellPos(COLS - 1, row).y
      ctx.beginPath()
      ctx.moveTo(x + 9 * d, yy)
      ctx.lineTo(x - 7 * d, yy - 9)
      ctx.lineTo(x - 7 * d, yy + 9)
      ctx.fill()
    }
  }
  ctx.restore()
}
/** High Roller: what each line multiplies by, on the frame's right edge. Dim lines need a bigger bet. */
function drawLineTags() {
  if (state.mode !== 'roller') return
  const g = geom()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const line of hud.paylines || []) {
    const x = g.x0 + g.bw + 16
    const y = cellPos(COLS - 1, line.row).y
    ctx.fillStyle = line.live ? GOLD : '#3a1a14'
    ctx.fillRect(x - 25, y - 15, 50, 30)
    ctx.strokeStyle = line.live ? '#fff2a8' : '#7a4a2a'
    ctx.lineWidth = 2
    ctx.strokeRect(x - 24, y - 14, 48, 28)
    ctx.font = font(700, 21)
    ctx.fillStyle = line.live ? '#2a1500' : '#a08a70'
    ctx.fillText(`×${line.mult}`, x, y + 1)
  }
}

function drawTile(t) {
  const p = cellPos(t.col, t.row)
  const x = t.px ?? p.x
  const y = t.py ?? p.y
  const s = SPR * t.sc
  ctx.globalAlpha = Math.max(0, Math.min(1, t.al))
  ctx.drawImage(sprite(t), x - s / 2, y - s / 2, s, s)
  if (t.held) {
    // Held: a gold collar and a lock, so it reads as fixed.
    hexPath(ctx, x, y, R * 0.9 * t.sc)
    ctx.strokeStyle = GOLD
    ctx.lineWidth = 6
    ctx.stroke()
    ctx.fillStyle = '#15100c'
    ctx.fillRect(x - 24, y + 12, 48, 20)
    ctx.font = font(700, 15)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = GOLD
    ctx.fillText('HELD', x, y + 23)
  }
  if (t.hot > 0) {
    ctx.globalAlpha = t.hot * 0.7
    hexPath(ctx, x, y, R * 0.94 * t.sc)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

function drawBoard() {
  const g = geom()
  ctx.save()
  ctx.beginPath()
  ctx.rect(g.x0 - 20, g.y0 - 20, g.bw + 40, g.bh + 40)
  ctx.clip()
  drawPaylines()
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
  drawLineTags()

  // A ring one gem short: the gap pulses in the ring's colour.
  if (state.phase === 'idle' && state.screen === 'playing' && !state.nudgeMode && !state.holdMode) {
    const still = settings.data.reducedShake
    for (const n of state.near) {
      const p = cellPos(n.gap[0], n.gap[1])
      const k = still ? 0.7 : 0.5 + 0.5 * Math.sin(state.time * 5)
      hexPath(ctx, p.x, p.y, R * (0.8 + 0.1 * k))
      ctx.setLineDash([9, 7])
      ctx.strokeStyle = '#ffffff'
      ctx.globalAlpha = 0.5 + 0.5 * k
      ctx.lineWidth = 5
      ctx.stroke()
      ctx.setLineDash([])
      ctx.globalAlpha = 1
    }
  }

  if (state.phase === 'idle' && state.screen === 'playing') {
    if (state.holdMode) {
      const p = cellPos(state.holdCell[0], state.holdCell[1])
      hexPath(ctx, p.x, p.y, R * (1 + 0.05 * Math.sin(state.time * 6)))
      ctx.strokeStyle = GOLD
      ctx.lineWidth = 6
      ctx.stroke()
    } else if (state.nudgeMode) {
      const x = cellPos(state.nudgeCol, 0).x
      ctx.fillStyle = 'rgba(255,210,61,0.2)'
      ctx.fillRect(x - R * 0.95, g.y0 - 16, R * 1.9, g.bh + 32)
      ctx.strokeStyle = GOLD
      ctx.lineWidth = 3
      ctx.strokeRect(x - R * 0.95, g.y0 - 16, R * 1.9, g.bh + 32)
      ctx.fillStyle = GOLD
      ctx.beginPath()
      ctx.moveTo(x, g.y0 + g.bh + 14)
      ctx.lineTo(x - 12, g.y0 + g.bh - 4)
      ctx.lineTo(x + 12, g.y0 + g.bh - 4)
      ctx.fill()
    } else if (input.mode !== 'touch' || input.pointer.down) {
      const j = JUNCTIONS[state.cursor]
      const jp = junctionPos(state.cursor)
      const pulse = 1 + 0.04 * Math.sin(state.time * 6)
      ctx.lineJoin = 'round'
      for (const [c, r] of j.cells) {
        const p = cellPos(c, r)
        hexPath(ctx, p.x, p.y, R * 0.97 * pulse)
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
      ctx.strokeStyle = '#1a0407'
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
    ctx.font = font(700, q.size * pop)
    ctx.lineJoin = 'round'
    ctx.lineWidth = 8
    ctx.strokeStyle = '#3a0508'
    const y = q.y - k * 46
    ctx.strokeText(q.text, q.x, y)
    ctx.fillStyle = q.gold ? GOLD : '#fff7d6'
    ctx.fillText(q.text, q.x, y)
    if (q.tag) {
      ctx.font = font(700, 20)
      ctx.lineWidth = 6
      ctx.strokeText(q.tag, q.x, y - q.size * 0.85)
      ctx.fillStyle = GOLD
      ctx.fillText(q.tag, q.x, y - q.size * 0.85)
    }
  }
  ctx.globalAlpha = 1
}

function drawHud() {
  const s = state.session
  const g = geom()
  const safe = fit.safe
  ctx.textBaseline = 'middle'
  // The jackpot ticker, top centre.
  const jw = 470
  const jx = W / 2 - jw / 2
  const jy = safe.top + 18
  ctx.fillStyle = '#0d0203'
  ctx.fillRect(jx, jy, jw, 58)
  ctx.strokeStyle = '#d99a1b'
  ctx.lineWidth = 3
  ctx.strokeRect(jx, jy, jw, 58)
  ctx.textAlign = 'left'
  label(hud.free ? 'TOTAL WIN' : 'JACKPOT', jx + 16, jy + 30, GOLD, 22)
  ctx.textAlign = 'right'
  ctx.font = font(700, 36)
  ctx.fillStyle = hud.free ? GOLD : '#ff5a3c'
  ctx.fillText(fmt(hud.free ? Math.max(0, state.freeBase + shown.spin) : shown.jackpot), jx + jw - 16, jy + 31)

  // Left: winnings and what the session is spending.
  const lx = leftX()
  const lw = Math.min(280, g.x0 - 40 - lx)
  ctx.textAlign = 'left'
  let y = g.y0 - 4
  label('WINNINGS', lx, y + 12)
  fitText(fmt(shown.winnings), lx, y + 56, lw, 700, 50, CREAM)
  y += 104
  if (hud.free) {
    panel(lx, y, lw, 148, GOLD)
    label('FREE SPINS', lx + 14, y + 24, GOLD)
    ctx.font = font(700, 46)
    ctx.fillStyle = CREAM
    ctx.fillText(`${hud.free.left}`, lx + 14, y + 68)
    ctx.textAlign = 'right'
    ctx.fillStyle = GOLD
    ctx.fillText(`×${hud.free.mult}`, lx + lw - 14, y + 68)
    ctx.textAlign = 'left'
    label('Total win', lx + 14, y + 112, MUTED, 20)
    ctx.textAlign = 'right'
    fitTextRight(fmt(hud.free.total + 0), lx + lw - 14, y + 112, lw - 130, 700, 26, CREAM)
    ctx.textAlign = 'left'
  } else if (state.mode === 'classic') {
    panel(lx, y, lw, 148)
    label('CREDITS', lx + 14, y + 24)
    ctx.font = font(700, 46)
    ctx.fillStyle = hud.credits <= 3 ? '#ff6a5a' : CREAM
    ctx.fillText(`${hud.credits}`, lx + 14, y + 68)
    label(`Level ${hud.level}  ·  Bet ×${hud.bet}`, lx + 14, y + 112, MUTED, 20)
    const need = RULES.classic.levelTiles * hud.level
    ctx.fillStyle = '#5a2a1e'
    ctx.fillRect(lx + 14, y + 130, lw - 28, 6)
    ctx.fillStyle = GOLD
    ctx.fillRect(lx + 14, y + 130, (lw - 28) * Math.min(1, hud.levelTiles / need), 6)
  } else {
    panel(lx, y, lw, 148)
    label(`ROUND ${hud.round}`, lx + 14, y + 24)
    ctx.textAlign = 'right'
    label(`${hud.spinsLeft} spins`, lx + lw - 14, y + 24, hud.spinsLeft <= 2 ? '#ff6a5a' : CREAM)
    ctx.textAlign = 'left'
    const k = Math.min(1, hud.roundWinnings / hud.target)
    fitText(fmt(hud.roundWinnings), lx + 14, y + 64, lw - 28, 700, 34, CREAM)
    label(`Target ${fmt(hud.target)}`, lx + 14, y + 104, MUTED, 20)
    ctx.fillStyle = '#5a2a1e'
    ctx.fillRect(lx + 14, y + 126, lw - 28, 8)
    ctx.fillStyle = GOLD
    ctx.fillRect(lx + 14, y + 126, (lw - 28) * k, 8)
  }
  y += 166
  // Multiplier and the scatter meter.
  panel(lx, y, lw, 74)
  label('MULTIPLIER', lx + 14, y + 38, MUTED, 20)
  ctx.textAlign = 'right'
  ctx.font = font(700, 36)
  ctx.fillStyle = GOLD
  ctx.fillText(`×${hud.mult}`, lx + lw - 14, y + 38)
  ctx.textAlign = 'left'
  y += 88
  panel(lx, y, lw, 74)
  label('FREE SPINS', lx + 14, y + 38, MUTED, 20)
  for (let i = 0; i < RULES.scatterNeed; i++) {
    const on = hud.free || i < hud.scatter
    const sx = lx + lw - 34 - (RULES.scatterNeed - 1 - i) * 42
    ctx.globalAlpha = on ? 1 : 0.28
    ctx.drawImage(sprite({ c: 2, s: 'scatter' }), sx - 22, y + 37 - 22, 44, 44)
    ctx.globalAlpha = 1
  }
  // Nudge: a button for mouse and touch, a reminder of the button otherwise.
  const nb = nudgeButton()
  const can = hud.nudges > 0
  ctx.fillStyle = state.nudgeMode ? GOLD : 'rgba(0,0,0,0.38)'
  ctx.fillRect(nb.x, nb.y, Math.min(nb.w, lw), nb.h)
  ctx.strokeStyle = can ? GOLD : '#7a4a2a'
  ctx.lineWidth = 2
  ctx.strokeRect(nb.x + 1, nb.y + 1, Math.min(nb.w, lw) - 2, nb.h - 2)
  ctx.font = font(700, 26)
  ctx.fillStyle = state.nudgeMode ? '#2a1500' : can ? CREAM : '#a08a70'
  ctx.fillText(state.nudgeMode ? 'Pick a reel' : `Nudge  ×${hud.nudges}`, nb.x + 16, nb.y + 37)
  if (can && (input.mode === 'gamepad' || input.mode === 'keyboard') && !state.nudgeMode) {
    ctx.textAlign = 'right'
    label(input.label('y'), nb.x + Math.min(nb.w, lw) - 16, nb.y + 37, GOLD, 22)
    ctx.textAlign = 'left'
  }

  // The mode's own button: Hold in Classic, the bet in High Roller.
  const sb = specialButton()
  const sw = Math.min(sb.w, lw)
  const roller = state.mode === 'roller'
  const live = roller ? !hud.free : hud.holds > 0
  ctx.fillStyle = state.holdMode ? GOLD : 'rgba(0,0,0,0.38)'
  ctx.fillRect(sb.x, sb.y, sw, sb.h)
  ctx.strokeStyle = live ? GOLD : '#7a4a2a'
  ctx.lineWidth = 2
  ctx.strokeRect(sb.x + 1, sb.y + 1, sw - 2, sb.h - 2)
  ctx.textAlign = 'left'
  const padMode = input.mode === 'gamepad' || input.mode === 'keyboard'
  if (roller) {
    ctx.font = font(700, 26)
    ctx.fillStyle = live ? CREAM : '#a08a70'
    ctx.fillText(RULES.bets[hud.betLevel - 1].name, sb.x + 16, sb.y + 26)
    label(hud.free ? 'Free spins cost nothing' : hud.wager ? `${fmt(hud.wager)} a winning spin` : 'Free', sb.x + 16, sb.y + 53, MUTED, 17)
    for (let i = 0; i < RULES.bets.length; i++) {
      ctx.fillStyle = i < hud.betLevel ? GOLD : '#5a2a1e'
      ctx.fillRect(sb.x + sw - 16 - (RULES.bets.length - i) * 16, sb.y + 44, 12, 16)
    }
  } else {
    ctx.font = font(700, 26)
    ctx.fillStyle = state.holdMode ? '#2a1500' : live ? CREAM : '#a08a70'
    ctx.fillText(state.holdMode ? 'Pick a gem' : `Hold  ×${hud.holds}`, sb.x + 16, sb.y + 37)
  }
  if (live && padMode && !state.holdMode) {
    ctx.textAlign = 'right'
    label(input.label('x'), sb.x + sw - 16, sb.y + (roller ? 24 : 37), GOLD, 22)
    ctx.textAlign = 'left'
  }

  // Right: the win ladder and this spin's running total.
  const rx = rightX()
  const rw = Math.min(250, W - safe.right - 32 - rx)
  y = g.y0 - 4
  label('WIN LADDER', rx, y + 12)
  y += 34
  const tiers = [...RULES.tiers].reverse()
  for (const t of tiers) {
    const lit = state.phase === 'anim' && shown.tiles >= t.tiles
    ctx.fillStyle = lit ? GOLD : 'rgba(0,0,0,0.38)'
    ctx.fillRect(rx, y, rw, 50)
    ctx.strokeStyle = lit ? GOLD : '#7a4a2a'
    ctx.lineWidth = 2
    ctx.strokeRect(rx + 1, y + 1, rw - 2, 48)
    ctx.font = font(700, 22)
    ctx.fillStyle = lit ? '#2a1500' : CREAM
    ctx.fillText(t.name.toUpperCase(), rx + 12, y + 26)
    ctx.textAlign = 'right'
    ctx.fillText(`×${t.mult}`, rx + rw - 12, y + 26)
    ctx.textAlign = 'left'
    y += 58
  }
  const next = RULES.tiers.find((t) => shown.tiles < t.tiles)
  label(state.phase === 'anim' && shown.tiles ? `${shown.tiles} gems${next ? `  ·  ${next.tiles} for ${next.name}` : ''}` : `${RULES.tiers[0].tiles} gems in one spin`, rx, y + 12, MUTED, 18)
  y += 44
  panel(rx, y, rw, 96)
  label('THIS SPIN', rx + 14, y + 26, MUTED, 20)
  fitText(fmt(shown.spin), rx + 14, y + 64, rw - 28, 700, 36, shown.spin > 0 ? GOLD : '#a08a70')
  y += 112
  if (s.featureList.length) {
    label('FEATURES', rx, y + 10, MUTED, 20)
    const counts = {}
    for (const id of s.featureList) counts[id] = (counts[id] || 0) + 1
    let fy = y + 38
    for (const [id, n] of Object.entries(counts).slice(-5)) {
      fitText(`${FEATURES.find((f) => f.id === id).name}${n > 1 ? ` ×${n}` : ''}`, rx, fy, rw, 600, 19, CREAM)
      fy += 26
    }
  }
  // Touch: which way a spin turns.
  if (input.mode === 'touch') {
    const db = dirButton()
    ctx.fillStyle = 'rgba(0,0,0,0.38)'
    ctx.fillRect(db.x, db.y, rw, db.h)
    ctx.strokeStyle = GOLD
    ctx.lineWidth = 2
    ctx.strokeRect(db.x + 1, db.y + 1, rw - 2, db.h - 2)
    ctx.font = font(700, 26)
    ctx.fillStyle = CREAM
    ctx.fillText(state.touchDir > 0 ? 'Spins right  ↻' : 'Spins left  ↺', db.x + 16, db.y + 37)
  }

  // A one-time hint, bottom right, beside the board.
  if (toast) {
    const th = 170
    const ty = g.y0 + g.bh - th - (input.mode === 'touch' ? 90 : 0)
    ctx.globalAlpha = Math.min(1, toast.t * 4, (toast.dur - toast.t) * 2)
    ctx.fillStyle = 'rgba(13,2,3,0.92)'
    ctx.fillRect(rx, ty, rw, th)
    ctx.fillStyle = GOLD
    ctx.fillRect(rx, ty, rw, 4)
    ctx.font = font(600, 20)
    ctx.fillStyle = CREAM
    ctx.textAlign = 'left'
    wrapText(ctx, toast.text, rx + 14, ty + 34, rw - 28, 27)
    ctx.globalAlpha = 1
  }
}
function fitTextRight(text, x, y, maxW, weight, size, color) {
  ctx.textAlign = 'right'
  fitText(text, x, y, maxW, weight, size, color)
}

function drawBanner() {
  if (!banner) return
  const g = geom()
  const k = banner.t / banner.dur
  const a = Math.min(1, banner.t * 6, (banner.dur - banner.t) * 4)
  const pop = banner.t < 0.18 ? 0.7 + (banner.t / 0.18) * 0.4 : 1.1 - Math.min(0.1, (banner.t - 0.18) * 0.8)
  const cy = g.y0 + g.bh / 2
  const h = banner.big ? 210 : 150
  ctx.globalAlpha = a
  ctx.fillStyle = 'rgba(13,2,3,0.88)'
  ctx.fillRect(g.x0 - 24, cy - h / 2, g.bw + 48, h)
  ctx.fillStyle = banner.bad ? '#ff5a3c' : GOLD
  ctx.fillRect(g.x0 - 24, cy - h / 2, g.bw + 48, 5)
  ctx.fillRect(g.x0 - 24, cy + h / 2 - 5, g.bw + 48, 5)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.save()
  ctx.translate(W / 2, cy - (banner.big ? 30 : 20))
  ctx.scale(pop, pop)
  fitText(banner.title, 0, 0, g.bw - 20, 700, banner.big ? 92 : 62, banner.bad ? '#ff5a3c' : GOLD)
  ctx.restore()
  const sub = banner.count ? fmt(banner.count * Math.min(1, k * 1.6)) : banner.sub
  fitText(sub, W / 2, cy + (banner.big ? 56 : 40), g.bw - 10, 600, banner.count ? 48 : 24, CREAM)
  ctx.globalAlpha = 1
}

function drawReels() {
  const g = geom()
  ctx.fillStyle = 'rgba(13,2,3,0.9)'
  ctx.fillRect(0, 0, W, H)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (reels.kind === 'ride') {
    const offer = rideOffer(state.session)
    fitText('TARGET HIT', W / 2, g.y0 + 6, 900, 700, 60, GOLD)
    label(`${fmt(offer)} of what you won over the target can ride into round ${state.session.round + 1}.`, W / 2, g.y0 + 70, CREAM, 24)
    ctx.font = font(600, 22)
    ctx.fillStyle = MUTED
    wrapText(ctx, 'Cash out and it is safe. Let it ride and the next round starts that far ahead, but a bust takes it back.', W / 2, g.y0 + 130, 640, 30)
    reels.menu.draw(ctx, font(700, 24))
    return
  }
  fitText('BONUS REELS', W / 2, g.y0 + 6, 900, 700, 60, GOLD)
  label(reels.spinT > 0 ? 'Spinning…' : reels.kind === 'hold' ? 'Hold one reel. The other two spin again.' : 'Take one feature for the rest of the session.', W / 2, g.y0 + 60, CREAM, 24)
  const rw = 280
  const gap = 24
  const x0 = W / 2 - (rw * 3 + gap * 2) / 2
  for (let i = 0; i < 3; i++) {
    const x = x0 + i * (rw + gap)
    const y = g.y0 + 100
    const spinning = reels.spinT > 0 && reels.held !== i
    const f = spinning ? FEATURES[Math.floor(state.time * 14 + i * 3) % FEATURES.length] : FEATURES.find((q) => q.id === reels.offer[i])
    ctx.fillStyle = '#fbf5e3'
    ctx.fillRect(x, y, rw, 200)
    const shade = ctx.createLinearGradient(0, y, 0, y + 200)
    shade.addColorStop(0, 'rgba(60,40,10,0.45)')
    shade.addColorStop(0.25, 'rgba(60,40,10,0)')
    shade.addColorStop(0.75, 'rgba(60,40,10,0)')
    shade.addColorStop(1, 'rgba(60,40,10,0.45)')
    ctx.fillStyle = shade
    ctx.fillRect(x, y, rw, 200)
    ctx.strokeStyle = reels.held === i ? '#ff5a3c' : '#d99a1b'
    ctx.lineWidth = 6
    ctx.strokeRect(x, y, rw, 200)
    fitText(f.name.toUpperCase(), x + rw / 2, y + 56, rw - 28, 700, 30, '#2a1500')
    if (!spinning) {
      ctx.font = font(600, 20)
      ctx.fillStyle = '#4a3418'
      wrapText(ctx, f.text, x + rw / 2, y + 104, rw - 36, 26)
    }
    if (reels.held === i) label('HELD', x + rw / 2, y + 180, '#c2200f', 20)
  }
  if (reels.spinT <= 0) reels.menu.draw(ctx, font(700, 24))
}

function draw() {
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (state.screen === 'title') {
    ctx.fillStyle = '#1f0509'
    ctx.fillRect(-20, -20, W + 40, H + 40)
    ui.title(ctx, { menu: titleMenu, art: drawKeyArt })
  } else if (state.screen === 'settings') {
    ctx.fillStyle = '#1f0509'
    ctx.fillRect(-20, -20, W + 40, H + 40)
    settingsScreen.draw(ctx, { ui })
  } else if (state.screen === 'gameover') {
    const s = state.session
    ctx.fillStyle = '#1f0509'
    ctx.fillRect(-20, -20, W + 40, H + 40)
    ui.results(ctx, {
      menu: overMenu,
      label: state.mode === 'classic' ? 'Classic · Bust' : 'High Roller · Bust',
      score: fmt(s.winnings),
      badge: state.newBest && s.winnings > 0 ? 'New best' : '',
      line: state.newBest ? (state.best ? `${fmt(s.winnings - state.best)} more than your last best.` : 'Your first winnings on the board.') : `Best ${fmt(save.data.best[state.mode])}.`,
      stats: [
        state.mode === 'classic' ? { label: 'Level', value: s.level } : { label: 'Rounds cleared', value: s.round - 1 },
        { label: 'Biggest payout', value: fmt(s.stats.bestSpin), accent: true },
        { label: 'Longest tumble', value: `×${s.stats.bestTumble}` },
        { label: 'Free spin rounds', value: s.stats.freeRounds }
      ]
    })
  } else {
    if (state.shake > 0) ctx.translate((Math.random() - 0.5) * 16 * state.shake, (Math.random() - 0.5) * 16 * state.shake)
    drawCabinet()
    drawBoard()
    ctx.textAlign = 'left'
    drawHud()
    drawBanner()
    if (state.flash > 0) {
      ctx.fillStyle = `rgba(255,240,180,${state.flash * 0.5})`
      ctx.fillRect(-40, -40, W + 80, H + 80)
    }
    if (state.phase === 'reels' && reels) drawReels()
    if (state.screen === 'playing') ui.pauseButton(ctx, pauseButton())
    if (state.screen === 'paused') {
      const s = state.session
      ui.pause(ctx, {
        menu: pauseMenu,
        title: state.mode === 'classic' ? 'Classic' : 'High Roller',
        stats: [
          { label: 'Winnings', value: fmt(s.winnings) },
          state.mode === 'classic' ? { label: 'Credits', value: s.credits } : { label: 'Round', value: s.round },
          { label: 'Best', value: fmt(save.data.best[state.mode]), accent: true }
        ]
      })
    }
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
  ctx.fillText(`seed ${state.session?.seed ?? '-'}  tiles ${state.session?.stats.tiles ?? 0}`, 16, 76)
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
