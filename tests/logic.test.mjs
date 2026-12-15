// Run with: node --test tests/*.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSession, spin, findWins, hasMoves, bestSpin, winningSpins, nearMisses, JUNCTIONS, COLS, ROWS, TUNING, neighbors } from '../logic.js'

// A board with no wins: colours laid out so no three that meet agree. It uses colours 0 to 4,
// so a test can build with colour 5 and nothing joins it by chance.
const plain = (s) => {
  let id = 100000
  for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) s.board[c][r] = { id: id++, c: (c * 2 + r * 3 + (c % 2)) % 5, s: null }
}
const set = (s, cells, c) => cells.forEach(([cc, rr]) => (s.board[cc][rr].c = c))
// Resolve wins already laid on the board, by spinning a trio far from them.
const settle = (s, avoid) => {
  const j = JUNCTIONS.findIndex((x) => x.cells.every(([c, r]) => !avoid.some(([ac, ar]) => Math.abs(ac - c) < 3 && Math.abs(ar - r) < 3)))
  return spin(s, j, 1).steps
}
const groupAt = (steps, [c, r]) => steps.find((x) => x.type === 'clear').groups.find((g) => g.cells.some(([gc, gr]) => gc === c && gr === r))
const award = (steps) => steps.find((x) => x.type === 'award')
// A gem and the next few round it: each neighbouring pair makes a trio with the centre.
const cluster = (n) => [[6, 5], ...neighbors(6, 5).slice(0, n - 1)]
const playOut = (s, pick = bestSpin) => {
  let last = null
  for (let i = 0; i < 2000 && !s.over; i++) { const m = pick(s); last = spin(s, m.junction, m.dir) }
  return last
}

test('a new board has no wins waiting, at least one winning spin, and some 7s and stars', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const s = createSession(seed)
    const w = findWins(s.board)
    assert.equal(w.groups.length + w.rings.length, 0)
    assert.ok(hasMoves(s.board))
    assert.ok(s.board.flat().some((t) => t.s === 'seven'))
  }
})

test('the same seed plays the same session', () => {
  const play = () => {
    const s = createSession(42)
    for (let i = 0; i < 15 && !s.over; i++) { const b = bestSpin(s); spin(s, b.junction, b.dir) }
    return [s.winnings, s.spinsLeft, s.jackpot]
  }
  assert.deepEqual(play(), play())
})

test('a spin that makes no match comes back round and costs nothing', () => {
  const s = createSession(3)
  const winners = new Set(winningSpins(s).filter((m) => m.dir === 1).map((m) => m.junction))
  const dud = JUNCTIONS.findIndex((_, i) => !winners.has(i))
  const before = JSON.stringify(s.board)
  const res = spin(s, dud, 1)
  assert.equal(res.ok, false)
  assert.equal(res.steps[0].turns, 3)
  assert.equal(JSON.stringify(s.board), before)
  assert.equal(s.spinsLeft, TUNING.spins)
})

test('a winning spin costs one spin and adds what it pays to the winnings', () => {
  const s = createSession(5)
  const b = bestSpin(s)
  const res = spin(s, b.junction, b.dir)
  assert.ok(res.ok)
  assert.equal(s.spinsLeft, TUNING.spins - 1)
  assert.ok(award(res.steps).payout > 0)
  assert.equal(s.winnings, award(res.steps).payout)
})

test('the plain test board has no wins', () => {
  const s = createSession(9)
  plain(s)
  const w = findWins(s.board)
  assert.equal(w.groups.length + w.rings.length, 0)
})

test('bigger clusters pay much more: one of six beats four of three', () => {
  const pay = (n) => {
    const s = createSession(9)
    plain(s)
    set(s, cluster(n), 5)
    const g = groupAt(settle(s, cluster(n)), [6, 5])
    assert.equal(g.cells.length, n)
    return g.payout
  }
  assert.equal(pay(3), TUNING.clusterWin(3))
  assert.ok(pay(5) > pay(4) && pay(4) > pay(3))
  assert.ok(TUNING.clusterWin(6) > 4 * TUNING.clusterWin(3))
})

test('a cluster with a 7 in it pays seven times as much', () => {
  const pay = (sym) => {
    const s = createSession(9)
    plain(s)
    set(s, cluster(3), 5)
    s.board[6][5].s = sym
    return groupAt(settle(s, cluster(3)), [6, 5]).payout
  }
  assert.equal(pay('seven'), pay(null) * TUNING.sevenMult)
})

test('six of a colour in a ring round a 7 wins the jackpot: golden spins, more spins, and the pot paid when they end', () => {
  const ring = (sym) => {
    const s = createSession(11)
    plain(s)
    set(s, neighbors(6, 5), 5)
    s.board[6][5].s = sym
    s.jackpot = 900000
    const steps = settle(s, [[6, 5]])
    return { s, steps }
  }
  const plainRing = ring(null)
  assert.equal(award(plainRing.steps).jackpots, 0)
  assert.equal(plainRing.s.golden, null)
  assert.ok(groupAt(plainRing.steps, neighbors(6, 5)[0]).ring, 'a ring round any other gem still pays as a ring')

  const { s, steps } = ring('seven')
  assert.equal(award(steps).jackpots, 1)
  assert.equal(s.stats.jackpots, 1)
  assert.equal(steps.find((x) => x.type === 'goldenStart').spins, TUNING.goldenSpins)
  assert.equal(s.spinsLeft, TUNING.spins - 1 + TUNING.jackpotSpins, 'a jackpot adds spins to the ones left')
  assert.ok(s.winnings < 900000, 'the pot is not paid yet')
  assert.ok(s.jackpot >= 900000, 'it stays on show, and keeps growing')

  const spinsLeft = s.spinsLeft
  let ended = null
  let again = false
  let n = 0
  for (; n < 50 && s.golden; n++) {
    const before = s.winnings
    const pot = s.jackpot
    const m = bestSpin(s)
    const res = spin(s, m.junction, m.dir)
    assert.equal(res.steps.find((x) => x.type === 'clear').mult, TUNING.goldenMult, 'a golden win pays seven times over')
    again = again || res.steps.some((x) => x.type === 'goldenStart')
    ended = res.steps.find((x) => x.type === 'goldenEnd')
    if (ended) {
      assert.ok(ended.jackpot >= pot, 'the pot paid is the one on show, with its share of the last win')
      assert.equal(s.winnings, before + award(res.steps).payout + ended.jackpot)
    }
  }
  assert.ok(ended && ended.total > 0)
  if (!again) assert.equal(n, TUNING.goldenSpins)
  assert.equal(s.jackpot, TUNING.jackpotSeed, 'a new pot starts')
  assert.equal(s.spinsLeft, spinsLeft, 'golden spins never cost a spin')
})

test('free spins that are due wait for the golden spins', () => {
  const s = createSession(11)
  plain(s)
  set(s, neighbors(6, 5), 5)
  s.board[6][5].s = 'seven'
  s.stars = TUNING.starsNeed
  settle(s, [[6, 5]])
  assert.ok(s.golden)
  assert.equal(s.free, null)
  for (let n = 0; n < 50 && s.golden; n++) { const m = bestSpin(s); spin(s, m.junction, m.dir) }
  assert.ok(s.free, 'they start once the golden spins end')
})

test('a ring one gem short is pointed out, with the gap that would finish it', () => {
  const s = createSession(11)
  plain(s)
  const ring = neighbors(4, 4)
  set(s, ring.slice(0, 5), 5)
  s.board[4][4].s = 'seven'
  const near = nearMisses(s.board).find((n) => n.center[0] === 4 && n.center[1] === 4)
  assert.ok(near)
  assert.deepEqual(near.gap, ring[5])
  assert.equal(near.color, 5)
  assert.equal(near.seven, true)
})

test('three stars start free spins, which cost no spins, raise the multiplier with every win and end with a total', () => {
  const s = createSession(21)
  s.stars = TUNING.starsNeed - 1
  const b = bestSpin(s)
  for (const [c, r] of JUNCTIONS[b.junction].cells) s.board[c][r].s = 'star'
  const res = spin(s, b.junction, b.dir)
  assert.ok(res.steps.some((x) => x.type === 'freeStart'))
  assert.equal(s.free.mult, TUNING.freeMultStart)
  const spinsLeft = s.spinsLeft
  let ended = null
  let mults = []
  for (let i = 0; i < 200 && s.free; i++) {
    mults.push(s.free.mult)
    const m = bestSpin(s)
    ended = spin(s, m.junction, m.dir).steps.find((x) => x.type === 'freeEnd') || ended
  }
  assert.ok(ended && ended.total > 0)
  assert.equal(s.spinsLeft, spinsLeft, 'free spins never cost a spin')
  assert.deepEqual(mults, mults.map((_, i) => TUNING.freeMultStart + i), 'the multiplier climbs by one a win')
})

test('the session ends when the spins run out, and no spin works after that', () => {
  const s = createSession(2)
  const last = playOut(s)
  assert.ok(s.over)
  assert.equal(s.spinsLeft, 0)
  assert.ok(last.steps.some((x) => x.type === 'end'))
  assert.equal(spin(s, 0, 1).ok, false)
  assert.ok(s.stats.spins >= TUNING.spins)
})

test('choosing the biggest match beats taking any match, over many sessions', () => {
  const total = (pick) => {
    let sum = 0
    for (let seed = 1; seed <= 25; seed++) { const s = createSession(seed * 31); playOut(s, pick); sum += s.winnings }
    return sum
  }
  const any = (s) => { const ms = winningSpins(s); return ms[s.rng.int(ms.length)] }
  assert.ok(total(bestSpin) > total(any) * 1.3)
})
