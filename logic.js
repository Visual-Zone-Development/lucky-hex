// Lucky Hex: the rules, with no drawing and no input. game.js plays a session by calling spin()
// and nudge(), which change the session and return the steps that happened, in order, for the
// screen to show. Everything random comes from the session's seeded generator, so a seed replays.

export const COLS = 9
export const ROWS = 8

/** Every number worth tuning. */
export const TUNING = {
  // Gem colours at the start, and the level (Classic) or round (High Roller) each extra one joins
  // at. Classic starts with more, so a tumble rarely chains by luck and a long chain was built.
  colors: { classic: 6, roller: 5 },
  moreColors: { classic: [5], roller: [3, 7] },
  // Symbols come from a shuffled bag, so a dry spell has a known end: per 40 new tiles.
  bag: { seven: 2, bar: 3, scatter: 2, wild: 1, size: 40 },
  // What a cluster of n gems pays before the bet and multipliers. Classic is steep: one cluster
  // of six beats four of three.
  lineWin: {
    classic: (n) => [100, 300, 800, 2000][n - 3] ?? 5000 + (n - 7) * 1500,
    roller: (n) => 50 * n * (n - 2) // 3 → 150, 4 → 400, 5 → 750, 6 → 1200
  },
  barWin: 500,
  sevenMult: 7,
  ringMult: { classic: 5, roller: 3 }, // a ring of six pays this many times its line win
  tumbleEvery: { classic: 2, roller: 1 }, // tumbles per +1 of the chain multiplier
  paylineMult: 2,
  // High Roller's bets. Each lights one more line of the ladder; a cluster that crosses several
  // live lines multiplies them. cost is the share of the round's target a winning spin costs.
  bets: [
    { name: 'Bet One', cost: 0 },
    { name: 'Bet Two', cost: 0.04 },
    { name: 'Bet Max', cost: 0.2 }
  ],
  ladder: [
    { row: 3, mult: 2 },
    { row: 5, mult: 3 },
    { row: 1, mult: 5, grows: 1 } // the top line gains this much for every round cleared
  ],
  // Bet Max only: Scatters pay wherever they sit, by how many are on the board.
  scatterPay: { 2: 150, 3: 400, 4: 1000, 5: 2500 },
  rideCap: 0.25, // let it ride: the most of the next target a surplus can cover
  // Win tiers by tiles cleared in one spin, tumbles included.
  tiers: [
    { id: 'nice', name: 'Nice Win', tiles: 9, mult: 2 },
    { id: 'big', name: 'Big Win', tiles: 15, mult: 3 },
    { id: 'mega', name: 'Mega Win', tiles: 24, mult: 5 }
  ],
  jackpotSeed: 25000,
  jackpotFeed: 0.2, // share of every payout added to the jackpot
  scatterNeed: 3,
  freeSpins: 8,
  freeRetrigger: 1, // extra free spins per Scatter cleared during the bonus
  freeMultStart: 2,
  classic: {
    credits: 12,
    nudges: 2,
    holds: 1, // per level
    levelTiles: 45, // tiles to clear per level, times the level
    levelCredits: 2,
    // Credits come back only for what was set up.
    setupSize: 5, // a cluster this big pays a credit back
    setupCredits: 1,
    ringCredits: 2
  },
  roller: {
    spins: 8,
    nudges: 1,
    target: (round) => Math.round((2500 * Math.pow(2.4, round - 1)) / 100) * 100
  }
}

/** The features the bonus reels offer between High Roller rounds. */
export const FEATURES = [
  { id: 'payline', name: 'Extra Payline', text: 'One more ×2 line, live at every bet.' },
  { id: 'loose', name: 'Loose Slots', text: 'Two more spins every round.' },
  { id: 'sevens', name: 'Lucky Sevens', text: 'Twice as many 7s drop in.' },
  { id: 'wilds', name: 'Wild Reels', text: 'Three times as many Wilds drop in.' },
  { id: 'sticky', name: 'Sticky Multiplier', text: 'Everything pays one more multiple.' },
  { id: 'hot', name: 'Hot Tumbles', text: 'Each tumble adds two to the multiplier, not one.' },
  { id: 'scatter', name: 'Scatter Pays', text: 'Free spins start with four more.' },
  { id: 'nudge', name: 'Extra Nudge', text: 'One more nudge every round.' },
  { id: 'stakes', name: 'High Stakes', text: 'Every line win is doubled.' },
  { id: 'bartab', name: 'Bar Tab', text: 'BAR symbols pay three times as much.' }
]

export function createRng(seed = 1) {
  let s = seed >>> 0 || 1
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return { next, int: (n) => Math.floor(next() * n), get state() { return s }, set state(v) { s = v >>> 0 } }
}

const inBoard = (c, r) => c >= 0 && c < COLS && r >= 0 && r < ROWS
const key = (c, r) => c * ROWS + r

/** The six cells round a cell, clockwise from the one above; null where the board ends. */
export function neighbors(c, r) {
  const d = c % 2 ? 0 : -1
  const list = [[c, r - 1], [c + 1, r + d], [c + 1, r + d + 1], [c, r + 1], [c - 1, r + d + 1], [c - 1, r + d]]
  return list.map(([nc, nr]) => (inBoard(nc, nr) ? [nc, nr] : null))
}

/** A cell's centre, with a hex one unit from centre to corner. */
export function cellXY(c, r) {
  return { x: 1 + c * 1.5, y: Math.sqrt(3) * (r + 0.5 + (c % 2 ? 0.5 : 0)) }
}
export const BOARD_W = 1.5 * (COLS - 1) + 2
export const BOARD_H = Math.sqrt(3) * (ROWS + 0.5)

/**
 * Every place three cells meet. cells are in clockwise order, so a clockwise spin moves the tile
 * in cells[0] to cells[1], cells[1] to cells[2] and cells[2] to cells[0].
 */
export const JUNCTIONS = (() => {
  const out = []
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS; r++) {
      const n = neighbors(c, r)
      const p = cellXY(c, r)
      // East corner: this cell (west), the upper right, the lower right.
      if (n[1] && n[2]) out.push({ cells: [[c, r], n[1], n[2]], x: p.x + 1, y: p.y })
      // West corner: this cell (east), the lower left, the upper left.
      if (n[4] && n[5]) out.push({ cells: [[c, r], n[4], n[5]], x: p.x - 1, y: p.y })
    }
  }
  return out
})()

let nextId = 1
const SYMBOLS = ['seven', 'bar', 'scatter', 'wild']

function refillBag(s) {
  const b = TUNING.bag
  const counts = {
    seven: b.seven * (s.features.sevens ? 2 : 1),
    bar: b.bar,
    scatter: b.scatter,
    wild: b.wild * (s.features.wilds ? 3 : 1)
  }
  const bag = []
  for (const sym of SYMBOLS) for (let i = 0; i < counts[sym]; i++) bag.push(sym)
  while (bag.length < b.size) bag.push(null)
  for (let i = bag.length - 1; i > 0; i--) {
    const j = s.rng.int(i + 1)
    ;[bag[i], bag[j]] = [bag[j], bag[i]]
  }
  s.bag = bag
}

function newTile(s, plain = false) {
  if (!s.bag.length) refillBag(s)
  const sym = plain ? null : s.bag.pop()
  return { id: nextId++, c: sym === 'wild' ? -1 : s.rng.int(s.colors), s: sym }
}

const same = (a, b) => !a.held && !b.held && (a.c === -1 || b.c === -1 || a.c === b.c)

/** Whether three tiles make a win: all one colour, Wilds standing in for any. */
function trioMatches(a, b, c) {
  if (a.held || b.held || c.held) return false // a held gem sits out
  const colors = [a, b, c].filter((t) => t.c !== -1).map((t) => t.c)
  return colors.every((x) => x === colors[0])
}

/** The wins on the board as it stands: { groups: [[cells]], rings: [{ center, cells }] }. */
export function findWins(board) {
  const marked = new Set()
  for (const j of JUNCTIONS) {
    const [a, b, c] = j.cells.map(([cc, rr]) => board[cc][rr])
    if (trioMatches(a, b, c)) for (const [cc, rr] of j.cells) marked.add(key(cc, rr))
  }
  const rings = []
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS; r++) {
      const n = neighbors(c, r)
      if (n.some((x) => !x)) continue
      const tiles = n.map(([cc, rr]) => board[cc][rr])
      if (board[c][r].held || tiles.some((t) => t.held)) continue
      const colors = tiles.filter((t) => t.c !== -1).map((t) => t.c)
      if (colors.length < 4 || !colors.every((x) => x === colors[0])) continue
      // A centre of the ring's own colour is a plain cluster of seven, not a ring.
      if (board[c][r].c === colors[0] && board[c][r].s !== 'seven') continue
      rings.push({ center: [c, r], cells: n, color: colors[0] })
    }
  }
  // Groups: marked cells joined through neighbours whose colours agree.
  const groups = []
  const seen = new Set()
  for (const k of marked) {
    if (seen.has(k)) continue
    const group = []
    const stack = [k]
    seen.add(k)
    while (stack.length) {
      const cur = stack.pop()
      const c = Math.floor(cur / ROWS)
      const r = cur % ROWS
      group.push([c, r])
      for (const nb of neighbors(c, r)) {
        if (!nb) continue
        const nk = key(nb[0], nb[1])
        if (!marked.has(nk) || seen.has(nk) || !same(board[c][r], board[nb[0]][nb[1]])) continue
        seen.add(nk)
        stack.push(nk)
      }
    }
    groups.push(group)
  }
  return { groups, rings }
}

/**
 * Rings one gem short: five of the six round a cell agree. Changes no rule; the screen points
 * them out so a set-up is easier to see. → [{ center, gap, color }]
 */
export function nearMisses(board) {
  const out = []
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS; r++) {
      const n = neighbors(c, r)
      if (n.some((x) => !x)) continue
      const tiles = n.map(([cc, rr]) => board[cc][rr])
      if (tiles.some((t) => t.held)) continue
      const count = {}
      for (const t of tiles) if (t.c !== -1) count[t.c] = (count[t.c] || 0) + 1
      const wilds = tiles.filter((t) => t.c === -1).length
      for (const [color, k] of Object.entries(count)) {
        if (k + wilds !== 5 || k < 3) continue
        const i = tiles.findIndex((t) => t.c !== -1 && t.c !== +color)
        out.push({ center: [c, r], gap: n[i], color: +color })
      }
    }
  }
  return out
}

const junctionHeld = (board, j) => j.cells.some(([c, r]) => board[c][r].held)

const hasWins = (board) => {
  const w = findWins(board)
  return w.groups.length > 0 || w.rings.length > 0
}

function rotate(board, j, turns) {
  for (let t = 0; t < turns; t++) {
    const [a, b, c] = j.cells
    const ta = board[a[0]][a[1]]
    board[a[0]][a[1]] = board[c[0]][c[1]]
    board[c[0]][c[1]] = board[b[0]][b[1]]
    board[b[0]][b[1]] = ta
  }
}

/** Whether any spin on the board would win. */
export function hasMoves(board) {
  for (const j of JUNCTIONS) {
    if (junctionHeld(board, j)) continue
    for (let t = 1; t <= 2; t++) {
      rotate(board, j, 1)
      if (hasWins(board)) {
        rotate(board, j, 3 - t)
        return true
      }
    }
    rotate(board, j, 1)
  }
  return false
}

function fillBoard(s) {
  for (let tries = 0; tries < 200; tries++) {
    s.board = []
    for (let c = 0; c < COLS; c++) {
      s.board.push([])
      for (let r = 0; r < ROWS; r++) s.board[c].push(newTile(s, true))
    }
    // Break up anything that already wins, then make sure there is something to play.
    for (let pass = 0; pass < 50 && hasWins(s.board); pass++) {
      const w = findWins(s.board)
      for (const cell of [...w.groups.flat(), ...w.rings.flatMap((x) => x.cells)]) s.board[cell[0]][cell[1]].c = s.rng.int(s.colors)
    }
    if (!hasWins(s.board) && hasMoves(s.board)) break
  }
  // A few symbols to start with, so the first spins already have something to steer.
  for (const sym of ['seven', 'bar', 'scatter', 'scatter', 'bar']) {
    const t = s.board[s.rng.int(COLS)][s.rng.int(ROWS)]
    if (!t.s) t.s = sym
  }
}

/** Rows that are paylines, from the middle outwards. */
function paylineRows(n) {
  const order = [3, 5, 1, 6, 2, 4, 0, 7]
  return order.slice(0, Math.min(n, ROWS))
}

/** A new session. mode: 'classic' (credits, endless) or 'roller' (High Roller: rounds with a target). */
export function createSession(mode = 'classic', seed = Date.now()) {
  const s = {
    mode,
    seed,
    rng: createRng(seed),
    board: [],
    bag: [],
    colors: TUNING.colors[mode],
    features: {},
    featureList: [],
    winnings: 0,
    jackpot: TUNING.jackpotSeed,
    scatter: 0,
    free: null, // { left, mult, total, spins } while free spins run
    paylines: paylineRows(1),
    over: false,
    stats: { spins: 0, bestSpin: 0, bestTumble: 0, jackpots: 0, freeRounds: 0, tiles: 0 },
    // Classic
    credits: TUNING.classic.credits,
    level: 1,
    levelTiles: 0,
    // High Roller
    round: 1,
    spinsLeft: 0,
    roundWinnings: 0,
    target: 0,
    awaitingFeature: false,
    nudges: 0,
    betLevel: 1, // 1 Bet One, 2 Bet Two, 3 Bet Max
    ride: 0, // a surplus let ride: a head start this round, lost on a bust
    holds: 0
  }
  if (mode === 'roller') {
    s.credits = 0
    startRound(s)
  } else {
    s.nudges = TUNING.classic.nudges
    s.holds = TUNING.classic.holds
  }
  fillBoard(s)
  return s
}

function startRound(s) {
  s.spinsLeft = TUNING.roller.spins + (s.features.loose || 0) * 2
  s.nudges = TUNING.roller.nudges + (s.features.nudge || 0)
  s.target = TUNING.roller.target(s.round)
  s.roundWinnings = s.ride
  s.colors = colorsAt('roller', s.round)
}

const colorsAt = (mode, n) => TUNING.colors[mode] + TUNING.moreColors[mode].filter((x) => n >= x).length

/**
 * The paylines as they stand: [{ row, mult, live, bet }]. Classic's are all live. High Roller's
 * ladder lines are live up to the bet; bet is the bet level that lights a line (0: always).
 */
export function lines(s) {
  if (s.mode === 'classic') return s.paylines.map((row) => ({ row, mult: TUNING.paylineMult, live: true, bet: 0 }))
  const out = TUNING.ladder.map((l, i) => ({ row: l.row, mult: l.mult + (l.grows || 0) * (s.round - 1), live: i < s.betLevel, bet: i + 1 }))
  const spare = [6, 2, 4, 0, 7]
  for (let i = 0; i < Math.min(spare.length, s.features.payline || 0); i++) out.push({ row: spare[i], mult: TUNING.paylineMult, live: true, bet: 0 })
  return out
}

/** What the lines multiply a cluster by. High Roller multiplies every live line crossed; Classic pays one. */
function lineMult(s, cells) {
  const hit = lines(s).filter((l) => l.live && cells.some(([, r]) => r === l.row))
  if (s.mode === 'classic') return hit.length ? TUNING.paylineMult : 1
  return hit.reduce((a, l) => a * l.mult, 1)
}

/** High Roller: what a winning spin costs at the bet as it stands. */
export function wager(s) {
  if (s.mode !== 'roller') return 0
  const cost = TUNING.bets[s.betLevel - 1].cost
  return cost ? Math.round((s.target * cost) / 10) * 10 : 0
}

/** High Roller: choose the bet, 1 to 3. */
export function setBet(s, level) {
  if (s.mode !== 'roller' || s.over || s.free) return false
  s.betLevel = Math.max(1, Math.min(TUNING.bets.length, level))
  return true
}

/**
 * Classic: hold a gem. Until the next winning spin has finished it takes no part in a match,
 * can't be spun or nudged and stays where it is while the others fall.
 */
export function hold(s, c, r) {
  if (s.mode !== 'classic' || s.over || s.holds <= 0 || !inBoard(c, r) || s.board[c][r].held) return { ok: false, steps: [] }
  if (s.board.some((col) => col.some((t) => t.held))) return { ok: false, steps: [] }
  s.board[c][r].held = true
  s.holds--
  if (!hasMoves(s.board)) {
    // Never hold the game into a corner.
    s.board[c][r].held = false
    s.holds++
    return { ok: false, steps: [] }
  }
  return { ok: true, steps: [{ type: 'hold', cell: [c, r] }] }
}

/** The stake every line win is multiplied by. */
export function bet(s) {
  if (s.mode === 'classic') return s.level
  return s.round * (s.features.stakes ? Math.pow(2, s.features.stakes) : 1)
}

/** The multiplier that applies before any tumble: features and free spins. */
export function baseMult(s) {
  return (1 + (s.features.sticky || 0)) * (s.free ? s.free.mult : 1)
}

/**
 * Clear every win, drop the tiles and repeat until the board is still. Adds the steps to `steps`
 * and returns the totals for the spin.
 */
function resolve(s, steps) {
  let payout = 0
  let tiles = 0
  let tumble = 0
  let jackpotPaid = 0
  let scatters = 0
  let setups = 0 // credits earned by clusters and rings that had to be built
  const rules = { lineWin: TUNING.lineWin[s.mode], ringMult: TUNING.ringMult[s.mode], every: TUNING.tumbleEvery[s.mode] }
  const max = s.mode === 'roller' && s.betLevel === TUNING.bets.length
  if (max) {
    // Bet Max: Scatters pay wherever they sit.
    const cells = []
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) if (s.board[c][r].s === 'scatter') cells.push([c, r])
    const base = TUNING.scatterPay[Math.min(5, cells.length)]
    if (base) {
      const win = base * bet(s) * baseMult(s)
      payout += win
      steps.push({ type: 'scatterPay', cells, payout: win })
    }
  }
  for (;;) {
    const wins = findWins(s.board)
    if (!wins.groups.length && !wins.rings.length) break
    tumble++
    const tumbleMult = 1 + Math.floor((tumble - 1) / rules.every) * (s.features.hot ? 2 : 1)
    const mult = baseMult(s) * tumbleMult
    const stake = bet(s)
    const clear = new Map() // key → [c, r]
    const made = [] // centres that turn Wild
    const groups = []
    const pay = (cells, ring) => {
      const ts = cells.map(([c, r]) => s.board[c][r])
      const sevens = ts.filter((t) => t.s === 'seven').length
      const bars = ts.filter((t) => t.s === 'bar').length
      const onLine = lineMult(s, cells)
      let win = rules.lineWin(cells.length) * (ring ? rules.ringMult : 1) + bars * TUNING.barWin * (s.features.bartab ? 3 : 1)
      win *= stake * mult * (sevens ? TUNING.sevenMult * sevens : 1) * onLine
      const color = ts.find((t) => t.c !== -1)?.c ?? -1
      const credits = s.mode !== 'classic' || s.free ? 0 : ring ? TUNING.classic.ringCredits : cells.length >= TUNING.classic.setupSize ? TUNING.classic.setupCredits : 0
      setups += credits
      groups.push({ cells, color, payout: win, sevens, bars, payline: onLine > 1, lineMult: onLine, ring: !!ring, credits })
      payout += win
      for (const cell of cells) clear.set(key(cell[0], cell[1]), cell)
    }
    for (const g of wins.groups) pay(g)
    for (const ring of wins.rings) {
      // A ring whose tiles are all in a cluster already was paid as that cluster.
      const fresh = ring.cells.filter(([c, r]) => !clear.has(key(c, r)))
      const center = s.board[ring.center[0]][ring.center[1]]
      if (center.s === 'seven' && s.mode === 'roller' && !max) {
        // Only Bet Max can win the jackpot: the ring pays, the 7 stays for another try.
        if (fresh.length) pay(ring.cells, true)
        steps.push({ type: 'jackpotMissed', center: ring.center })
      } else if (center.s === 'seven') {
        jackpotPaid += s.jackpot
        s.jackpot = TUNING.jackpotSeed
        s.stats.jackpots++
        clear.set(key(ring.center[0], ring.center[1]), ring.center)
        if (fresh.length) pay(ring.cells, true)
        groups.push({ cells: [ring.center], color: -1, payout: 0, jackpot: true, sevens: 0, bars: 0 })
      } else if (fresh.length) {
        pay(ring.cells, true)
        if (!clear.has(key(ring.center[0], ring.center[1]))) made.push(ring.center)
      }
    }
    let stepScatters = 0
    for (const [c, r] of clear.values()) if (s.board[c][r].s === 'scatter') stepScatters++
    scatters += stepScatters
    tiles += clear.size
    for (const [c, r] of made) {
      const t = s.board[c][r]
      t.c = -1
      t.s = 'wild'
    }
    steps.push({ type: 'clear', tumble, mult, groups, cells: [...clear.values()], wilds: made, scatters: stepScatters, payout: groups.reduce((a, g) => a + g.payout, 0) })
    // Drop: each column closes up downwards and new tiles come in from the top.
    const moves = []
    const spawns = []
    for (let c = 0; c < COLS; c++) {
      // A held gem stays in its cell; the others close up round it.
      const kept = []
      const slots = []
      for (let r = ROWS - 1; r >= 0; r--) {
        if (s.board[c][r].held) continue
        slots.push(r)
        if (!clear.has(key(c, r))) kept.push({ tile: s.board[c][r], from: r })
      }
      const gone = slots.length - kept.length
      for (let i = 0; i < kept.length; i++) {
        const to = slots[i]
        s.board[c][to] = kept[i].tile
        if (kept[i].from !== to) moves.push({ id: kept[i].tile.id, col: c, from: kept[i].from, to })
      }
      for (let i = 0; i < gone; i++) {
        const to = slots[slots.length - 1 - i]
        const tile = newTile(s)
        s.board[c][to] = tile
        spawns.push({ tile, col: c, to, drop: gone })
      }
    }
    steps.push({ type: 'fall', moves, spawns })
  }
  return { payout, tiles, tumble, jackpotPaid, scatters, setups }
}

/** What a finished spin pays and changes. `paid` is false for a nudge or a free spin. */
function settle(s, steps, res, { cost }) {
  const tier = [...TUNING.tiers].reverse().find((t) => res.tiles >= t.tiles) || null
  const total = res.payout * (tier ? tier.mult : 1) + res.jackpotPaid
  s.winnings += total
  s.jackpot += Math.round(res.payout * TUNING.jackpotFeed)
  s.stats.tiles += res.tiles
  s.stats.bestSpin = Math.max(s.stats.bestSpin, total)
  s.stats.bestTumble = Math.max(s.stats.bestTumble, res.tumble)
  let credits = 0
  let bet$ = 0
  const inFree = !!s.free
  if (inFree) {
    s.free.total += total
    if (res.payout > 0) s.free.mult++
    s.free.left += res.scatters * TUNING.freeRetrigger
  } else {
    s.scatter += res.scatters
  }
  if (s.mode === 'classic') {
    if (cost) s.credits -= 1
    credits = res.setups
    s.credits += credits
    s.levelTiles += res.tiles
  } else {
    if (cost) {
      s.spinsLeft -= 1
      bet$ = Math.min(wager(s), s.winnings) // the bet comes out of the winnings
      s.winnings -= bet$
      s.roundWinnings -= bet$
    }
    s.roundWinnings += total
  }
  if (cost || inFree) {
    // The held gem is let go once a winning spin has played out.
    for (const col of s.board) for (const t of col) if (t.held) (delete t.held, steps.push({ type: 'release', id: t.id }))
  }
  steps.push({ type: 'award', wager: bet$, payout: total, base: res.payout, tier, credits, jackpot: res.jackpotPaid, tumbles: res.tumble, tiles: res.tiles, retrigger: inFree ? res.scatters * TUNING.freeRetrigger : 0 })

  if (inFree) {
    s.free.left -= 1
    if (s.free.left <= 0) {
      steps.push({ type: 'freeEnd', total: s.free.total, spins: s.free.spins })
      s.free = null
    } else s.free.spins++
  } else if (s.scatter >= TUNING.scatterNeed) {
    s.scatter = 0
    s.stats.freeRounds++
    s.free = { left: TUNING.freeSpins + (s.features.scatter || 0) * 4, mult: TUNING.freeMultStart, total: 0, spins: 1 }
    steps.push({ type: 'freeStart', spins: s.free.left })
  }

  if (s.mode === 'classic') {
    const need = TUNING.classic.levelTiles * s.level
    if (s.levelTiles >= need) {
      s.levelTiles -= need
      s.level++
      s.credits += TUNING.classic.levelCredits
      s.holds = TUNING.classic.holds
      s.colors = colorsAt('classic', s.level)
      if (s.level % 3 === 0) s.paylines = paylineRows(s.paylines.length + 1)
      if (s.level % 2 === 0) s.nudges++
      steps.push({ type: 'level', level: s.level, bet: bet(s), credits: TUNING.classic.levelCredits, newColor: TUNING.moreColors.classic.includes(s.level) })
    }
    if (s.credits <= 0 && !s.free) {
      s.over = true
      steps.push({ type: 'bust' })
    }
  } else if (!s.free) {
    if (s.roundWinnings >= s.target) {
      s.awaitingFeature = true
      s.ride = 0 // what was riding is safe now
      steps.push({ type: 'roundClear', round: s.round, spinsLeft: s.spinsLeft, surplus: rideOffer(s) })
    } else if (s.spinsLeft <= 0) {
      s.over = true
      const lost = Math.min(s.ride, s.winnings)
      s.winnings -= lost
      s.ride = 0
      steps.push({ type: 'bust', lost })
    }
  }
  if (!s.over && !hasMoves(s.board)) {
    fillBoard(s)
    steps.push({ type: 'reshuffle' })
  }
}

/** High Roller, a round just cleared: what could be let ride into the next one. */
export function rideOffer(s) {
  if (!s.awaitingFeature) return 0
  const cap = Math.floor(TUNING.roller.target(s.round + 1) * TUNING.rideCap)
  return Math.max(0, Math.min(s.roundWinnings - s.target, cap))
}

/**
 * Spin the three tiles at a junction: dir 1 clockwise, -1 the other way. The trio turns until it
 * wins; if no position wins it comes back round and nothing is spent. Returns { ok, steps }.
 */
export function spin(s, junction, dir = 1) {
  if (s.over || s.awaitingFeature) return { ok: false, steps: [] }
  const j = JUNCTIONS[junction]
  if (junctionHeld(s.board, j)) return { ok: false, steps: [{ type: 'blocked', junction }] }
  const steps = []
  const step = dir > 0 ? 1 : 2 // two clockwise turns are one turn the other way
  let turns = 0
  for (let t = 1; t <= 2; t++) {
    rotate(s.board, j, step)
    if (hasWins(s.board)) {
      turns = t
      break
    }
  }
  if (!turns) {
    rotate(s.board, j, step) // the third turn brings it home
    return { ok: false, steps: [{ type: 'rotate', junction, dir, turns: 3, win: false }] }
  }
  steps.push({ type: 'rotate', junction, dir, turns, win: true })
  s.stats.spins++
  const res = resolve(s, steps)
  settle(s, steps, res, { cost: !s.free })
  return { ok: true, steps }
}

/** Slide a column down one place, the bottom tile coming round to the top. Costs a nudge, never a spin. */
export function nudge(s, col) {
  if (s.over || s.awaitingFeature || s.nudges <= 0 || col < 0 || col >= COLS || s.board[col].some((t) => t.held)) return { ok: false, steps: [] }
  s.nudges--
  const column = s.board[col]
  column.unshift(column.pop())
  const steps = [{ type: 'nudge', col }]
  if (hasWins(s.board)) {
    const res = resolve(s, steps)
    settle(s, steps, res, { cost: false })
  } else if (!hasMoves(s.board)) {
    fillBoard(s)
    steps.push({ type: 'reshuffle' })
  }
  return { ok: true, steps }
}

/** High Roller, after a round is cleared: three features from the bonus reels. */
export function rollFeatures(s, held = null) {
  const pick = () => FEATURES[s.rng.int(FEATURES.length)].id
  const out = [0, 1, 2].map((i) => (held && held[i] ? held[i] : null))
  for (let i = 0; i < 3; i++) {
    if (out[i]) continue
    let id = pick()
    for (let n = 0; n < 20 && out.includes(id); n++) id = pick()
    out[i] = id
  }
  return out
}

/**
 * Take a feature and start the next round. ride: let the surplus ride (a head start on the next
 * target, lost on a bust) instead of cashing out.
 */
export function takeFeature(s, id, ride = false) {
  if (!s.awaitingFeature) return false
  s.ride = ride ? rideOffer(s) : 0
  s.features[id] = (s.features[id] || 0) + 1
  s.featureList.push(id)
  if (id === 'payline') s.paylines = paylineRows(s.paylines.length + 1)
  s.awaitingFeature = false
  s.round++
  startRound(s)
  return true
}

/** The best spin on the board for a simple greedy player, or null: used by the tests and the demo. */
export function bestSpin(s) {
  let best = null
  for (let i = 0; i < JUNCTIONS.length; i++) {
    for (const dir of [1, -1]) {
      if (junctionHeld(s.board, JUNCTIONS[i])) continue
      const step = dir > 0 ? 1 : 2
      let turns = 0
      for (let t = 1; t <= 2; t++) {
        rotate(s.board, JUNCTIONS[i], step)
        turns = t
        if (hasWins(s.board)) break
        if (t === 2) turns = 0
      }
      if (turns) {
        const w = findWins(s.board)
        const size = w.groups.reduce((a, g) => a + g.length, 0) + w.rings.length * 12
        if (!best || size > best.size) best = { junction: i, dir, size }
      }
      // Turn it back to where it was.
      rotate(s.board, JUNCTIONS[i], turns ? (3 - ((turns * step) % 3)) % 3 : step)
    }
  }
  return best
}
