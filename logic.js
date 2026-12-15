// Lucky Hex: the rules, with no drawing and no input. game.js plays a session by calling spin(),
// which changes the session and returns the steps that happened, in order, for the screen to
// show. Everything random comes from the session's seeded generator, so a seed replays.
//
// The whole game: a fixed number of spins. Spin three gems that meet; three or more of a colour
// that touch pay, bigger clusters much more. A cluster with a 7 pays seven times. Six of a
// colour in a ring round a 7 wins the jackpot, multiplied by a spin of the ring as a wheel, and
// starts golden spins. Three stars start free spins.

export const COLS = 9
export const ROWS = 8

/** Every number worth tuning. */
export const TUNING = {
  spins: 25, // winning spins in a session; a spin that wins nothing costs nothing
  colors: 6, // enough that a tumble rarely chains by luck, so a big win was set up
  // 7s and stars come from a shuffled bag, so a dry spell has a known end: per 40 new gems.
  bag: { seven: 2, star: 2, size: 40 },
  startSymbols: ['seven', 'seven', 'star', 'star'],
  // What a cluster of n gems pays: steep, so one cluster of six beats four of three.
  clusterWin: (n) => [100, 300, 800, 2000][n - 3] ?? 5000 + (n - 7) * 1500,
  sevenMult: 7,
  ringMult: 5, // six of a colour in a ring pay this many times their cluster win
  tumbleEvery: 2, // tumbles per +1 of the chain multiplier
  jackpotSeed: 25000,
  jackpotFeed: 0.2, // share of every payout added to the jackpot
  // A jackpot spins the ring as a wheel: one of its six gems is picked, and the pot pays that many times over.
  jackpotWheel: [2, 3, 2, 5, 2, 10],
  goldenSpins: 5, // free spins a jackpot also gives
  jackpotSpins: 5, // and spins added to the ones you have left
  goldenMult: 7, // what every win in them is multiplied by
  starsNeed: 3,
  freeSpins: 6,
  freeRetrigger: 1, // extra free spins per star cleared during free spins
  freeMultStart: 2, // free spins start here and gain one with every win
  // A banner for a big spin, by gems cleared in it. It pays nothing extra.
  bigWins: [
    { name: 'Nice Win', tiles: 9 },
    { name: 'Big Win', tiles: 15 },
    { name: 'Mega Win', tiles: 24 }
  ]
}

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

function refillBag(s) {
  const b = TUNING.bag
  const bag = []
  for (let i = 0; i < b.seven; i++) bag.push('seven')
  for (let i = 0; i < b.star; i++) bag.push('star')
  while (bag.length < b.size) bag.push(null)
  for (let i = bag.length - 1; i > 0; i--) {
    const j = s.rng.int(i + 1)
    ;[bag[i], bag[j]] = [bag[j], bag[i]]
  }
  s.bag = bag
}

function newTile(s, plain = false) {
  if (!s.bag.length) refillBag(s)
  return { id: nextId++, c: s.rng.int(TUNING.colors), s: plain ? null : s.bag.pop() }
}

/** The wins on the board as it stands: { groups: [[cells]], rings: [{ center, cells, color }] }. */
export function findWins(board) {
  const marked = new Set()
  for (const j of JUNCTIONS) {
    const [a, b, c] = j.cells.map(([cc, rr]) => board[cc][rr])
    if (a.c === b.c && b.c === c.c) for (const [cc, rr] of j.cells) marked.add(key(cc, rr))
  }
  const rings = []
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS; r++) {
      const n = neighbors(c, r)
      if (n.some((x) => !x)) continue
      const color = board[n[0][0]][n[0][1]].c
      if (!n.every(([cc, rr]) => board[cc][rr].c === color)) continue
      // A centre of the ring's own colour is a plain cluster of seven, unless it is a 7.
      if (board[c][r].c === color && board[c][r].s !== 'seven') continue
      rings.push({ center: [c, r], cells: n, color })
    }
  }
  // Groups: marked cells joined through neighbours of the same colour.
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
        if (!marked.has(nk) || seen.has(nk) || board[c][r].c !== board[nb[0]][nb[1]].c) continue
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
 * them out so a set-up is easier to see. → [{ center, gap, color, seven }]
 */
export function nearMisses(board) {
  const out = []
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS; r++) {
      const n = neighbors(c, r)
      if (n.some((x) => !x)) continue
      const count = {}
      for (const [cc, rr] of n) count[board[cc][rr].c] = (count[board[cc][rr].c] || 0) + 1
      for (const [color, k] of Object.entries(count)) {
        if (k !== 5) continue
        out.push({ center: [c, r], gap: n.find(([cc, rr]) => board[cc][rr].c !== +color), color: +color, seven: board[c][r].s === 'seven' })
      }
    }
  }
  return out
}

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

function fillBoard(s, symbols) {
  for (let tries = 0; tries < 200; tries++) {
    s.board = []
    for (let c = 0; c < COLS; c++) {
      s.board.push([])
      for (let r = 0; r < ROWS; r++) s.board[c].push(newTile(s, true))
    }
    // Break up anything that already wins, then make sure there is something to play.
    for (let pass = 0; pass < 50 && hasWins(s.board); pass++) {
      const w = findWins(s.board)
      for (const cell of [...w.groups.flat(), ...w.rings.flatMap((x) => x.cells)]) s.board[cell[0]][cell[1]].c = s.rng.int(TUNING.colors)
    }
    if (!hasWins(s.board) && hasMoves(s.board)) break
  }
  for (const sym of symbols) {
    const t = s.board[s.rng.int(COLS)][s.rng.int(ROWS)]
    if (!t.s) t.s = sym
  }
}

/** A new session. */
export function createSession(seed = Date.now()) {
  const s = {
    seed,
    rng: createRng(seed),
    board: [],
    bag: [],
    winnings: 0,
    spinsLeft: TUNING.spins,
    jackpot: TUNING.jackpotSeed,
    stars: 0,
    free: null, // { left, mult, total, spins } while free spins run
    golden: null, // { left, total } while a jackpot's golden spins run; free spins wait for them
    over: false,
    stats: { spins: 0, bestSpin: 0, bestCluster: 0, jackpots: 0, freeRounds: 0, tiles: 0 }
  }
  fillBoard(s, TUNING.startSymbols)
  return s
}

/** What every win is multiplied by before any tumble: golden spins fix it, free spins raise it. */
export const baseMult = (s) => (s.golden ? TUNING.goldenMult : s.free ? s.free.mult : 1)

/** Clear every win, drop the gems and repeat until the board is still. */
function resolve(s, steps) {
  let payout = 0
  let tiles = 0
  let tumble = 0
  let jackpotPaid = 0
  const wheels = [] // one per jackpot: { index, mult, pot, color }
  let stars = 0
  for (;;) {
    const wins = findWins(s.board)
    if (!wins.groups.length && !wins.rings.length) break
    tumble++
    const mult = baseMult(s) * (1 + Math.floor((tumble - 1) / TUNING.tumbleEvery))
    const clear = new Map() // key → [c, r]
    const groups = []
    const pay = (cells, ring) => {
      const sevens = cells.filter(([c, r]) => s.board[c][r].s === 'seven').length
      const win = TUNING.clusterWin(cells.length) * (ring ? TUNING.ringMult : 1) * mult * (sevens ? TUNING.sevenMult * sevens : 1)
      groups.push({ cells, color: s.board[cells[0][0]][cells[0][1]].c, payout: win, sevens, ring: !!ring })
      payout += win
      s.stats.bestCluster = Math.max(s.stats.bestCluster, cells.length)
      for (const cell of cells) clear.set(key(cell[0], cell[1]), cell)
    }
    for (const g of wins.groups) pay(g)
    for (const ring of wins.rings) {
      // A ring whose gems are all in a cluster already was paid as that cluster.
      if (ring.cells.some(([c, r]) => !clear.has(key(c, r)))) pay(ring.cells, true)
      if (s.board[ring.center[0]][ring.center[1]].s === 'seven') {
        const index = s.rng.int(TUNING.jackpotWheel.length)
        const wheel = { index, mult: TUNING.jackpotWheel[index], pot: s.jackpot, color: s.board[ring.cells[0][0]][ring.cells[0][1]].c }
        wheels.push(wheel)
        jackpotPaid += wheel.pot * wheel.mult
        s.jackpot = TUNING.jackpotSeed
        s.stats.jackpots++
        clear.set(key(ring.center[0], ring.center[1]), ring.center)
        groups.push({ cells: [ring.center], color: -1, payout: 0, jackpot: true, sevens: 0 })
      }
    }
    let stepStars = 0
    for (const [c, r] of clear.values()) if (s.board[c][r].s === 'star') stepStars++
    stars += stepStars
    tiles += clear.size
    steps.push({ type: 'clear', tumble, mult, groups, cells: [...clear.values()], stars: stepStars, payout: groups.reduce((a, g) => a + g.payout, 0) })
    // Drop: each column closes up downwards and new gems come in from the top.
    const moves = []
    const spawns = []
    for (let c = 0; c < COLS; c++) {
      const kept = []
      for (let r = ROWS - 1; r >= 0; r--) if (!clear.has(key(c, r))) kept.push({ tile: s.board[c][r], from: r })
      const gone = ROWS - kept.length
      for (let i = 0; i < kept.length; i++) {
        const to = ROWS - 1 - i
        s.board[c][to] = kept[i].tile
        if (kept[i].from !== to) moves.push({ id: kept[i].tile.id, col: c, from: kept[i].from, to })
      }
      for (let i = 0; i < gone; i++) {
        const to = gone - 1 - i
        const tile = newTile(s)
        s.board[c][to] = tile
        spawns.push({ tile, col: c, to, drop: gone })
      }
    }
    steps.push({ type: 'fall', moves, spawns })
  }
  return { payout, tiles, tumble, jackpotPaid, wheels, stars }
}

/** What a finished spin pays and changes. */
function settle(s, steps, res) {
  const total = res.payout + res.jackpotPaid
  const big = [...TUNING.bigWins].reverse().find((t) => res.tiles >= t.tiles) || null
  s.winnings += total
  s.jackpot += Math.round(res.payout * TUNING.jackpotFeed)
  s.stats.tiles += res.tiles
  s.stats.bestSpin = Math.max(s.stats.bestSpin, total)
  const inGold = !!s.golden
  const inFree = !inGold && !!s.free
  if (inGold) {
    s.golden.total += total
    // Stars still count: towards the free spins that are waiting, or towards the next round.
    if (s.free) s.free.left += res.stars * TUNING.freeRetrigger
    else s.stars += res.stars
  } else if (inFree) {
    s.free.total += total
    s.free.mult++
    s.free.left += res.stars * TUNING.freeRetrigger
  } else {
    s.spinsLeft -= 1
    s.stars += res.stars
  }
  steps.push({ type: 'award', payout: total, jackpot: res.jackpotPaid, wheels: res.wheels, golden: inGold, big, tumbles: res.tumble, tiles: res.tiles, retrigger: inFree ? res.stars * TUNING.freeRetrigger : 0 })

  if (inGold) s.golden.left -= 1
  if (res.wheels.length) {
    const more = TUNING.goldenSpins * res.wheels.length
    s.spinsLeft += TUNING.jackpotSpins * res.wheels.length
    if (s.golden) s.golden.left += more
    else s.golden = { left: more, total: 0 }
    steps.push({ type: 'goldenStart', spins: s.golden.left, more: inGold, extraSpins: TUNING.jackpotSpins * res.wheels.length })
  } else if (inGold && s.golden.left <= 0) {
    steps.push({ type: 'goldenEnd', total: s.golden.total })
    s.golden = null
  }
  if (inFree) {
    s.free.left -= 1
    if (s.free.left <= 0) {
      steps.push({ type: 'freeEnd', total: s.free.total, spins: s.free.spins })
      s.free = null
    } else s.free.spins++
  } else if (!s.free && !s.golden && s.stars >= TUNING.starsNeed) {
    s.stars = 0
    s.stats.freeRounds++
    s.free = { left: TUNING.freeSpins, mult: TUNING.freeMultStart, total: 0, spins: 1 }
    steps.push({ type: 'freeStart', spins: s.free.left })
  }

  if (s.spinsLeft <= 0 && !s.free && !s.golden) {
    s.over = true
    steps.push({ type: 'end' })
  } else if (!hasMoves(s.board)) {
    fillBoard(s, [])
    steps.push({ type: 'reshuffle' })
  }
}

/**
 * Spin the three gems at a junction: dir 1 clockwise, -1 the other way. The trio turns until it
 * wins; if no position wins it comes back round and nothing is spent. Returns { ok, steps }.
 */
export function spin(s, junction, dir = 1) {
  if (s.over) return { ok: false, steps: [] }
  const j = JUNCTIONS[junction]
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
  settle(s, steps, resolve(s, steps))
  return { ok: true, steps }
}

/** Every winning spin on the board: [{ junction, dir, size }], size being the gems it clears at once. */
export function winningSpins(s) {
  const out = []
  for (let i = 0; i < JUNCTIONS.length; i++) {
    for (const dir of [1, -1]) {
      const step = dir > 0 ? 1 : 2
      let turns = 0
      for (let t = 1; t <= 2 && !turns; t++) {
        rotate(s.board, JUNCTIONS[i], step)
        if (hasWins(s.board)) turns = t
      }
      if (turns) {
        const w = findWins(s.board)
        out.push({ junction: i, dir, size: w.groups.reduce((a, g) => a + g.length, 0) + w.rings.length * 12 })
      }
      // Turn it back to where it was.
      rotate(s.board, JUNCTIONS[i], turns ? (3 - ((turns * step) % 3)) % 3 : step)
    }
  }
  return out
}

/** The spin a simple greedy player takes, or null: used by the tests and the balance check. */
export function bestSpin(s) {
  return winningSpins(s).reduce((best, m) => (!best || m.size > best.size ? m : best), null)
}
