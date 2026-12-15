// Run with: node --test tests/
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSession, spin, nudge, findWins, hasMoves, bestSpin, rollFeatures, takeFeature, JUNCTIONS, COLS, ROWS, TUNING, neighbors } from '../logic.js'

const plain = (s, color = (c, r) => (c * 2 + r * 3 + (c % 2)) % 5) => {
  // A board with no wins: colours laid out so no three that meet agree.
  let id = 100000
  for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) s.board[c][r] = { id: id++, c: color(c, r), s: null }
}
const set = (s, cells, c, sym = null) => cells.forEach(([cc, rr]) => Object.assign(s.board[cc][rr], { c, s: sym }))

test('a new board has no wins waiting and at least one winning spin', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const s = createSession('classic', seed)
    const w = findWins(s.board)
    assert.equal(w.groups.length + w.rings.length, 0)
    assert.ok(hasMoves(s.board))
  }
})

test('the same seed plays the same session', () => {
  const play = () => {
    const s = createSession('classic', 42)
    for (let i = 0; i < 15 && !s.over; i++) { const b = bestSpin(s); spin(s, b.junction, b.dir) }
    return [s.winnings, s.credits, s.level]
  }
  assert.deepEqual(play(), play())
})

test('a spin that makes no win comes back round and costs nothing', () => {
  const s = createSession('classic', 3)
  let dud = -1
  for (let i = 0; i < JUNCTIONS.length && dud < 0; i++) {
    const before = JSON.stringify(s.board)
    const credits = s.credits
    const res = spin(s, i, 1)
    if (!res.ok) {
      dud = i
      assert.equal(JSON.stringify(s.board), before)
      assert.equal(s.credits, credits)
      assert.equal(res.steps[0].turns, 3)
    } else break
  }
})

test('a winning spin in Classic costs one credit and pays the line win', () => {
  const s = createSession('classic', 5)
  const b = bestSpin(s)
  const credits = s.credits
  const res = spin(s, b.junction, b.dir)
  assert.ok(res.ok)
  const award = res.steps.find((x) => x.type === 'award')
  assert.equal(s.credits, credits - 1 + award.credits + res.steps.filter((x) => x.type === 'level').length * TUNING.classic.levelCredits)
  assert.ok(award.payout > 0)
  assert.equal(s.winnings, award.payout)
})

// Resolve wins already set up on the board, by spinning a trio far from them.
const settleBoard = (s, avoid) => {
  const j = JUNCTIONS.findIndex((x) => x.cells.every(([c, r]) => !avoid.some(([ac, ar]) => Math.abs(ac - c) < 3 && Math.abs(ar - r) < 3)))
  return spin(s, j, 1).steps
}
const groupAt = (steps, [c, r]) => steps.find((x) => x.type === 'clear').groups.find((g) => g.cells.some(([gc, gr]) => gc === c && gr === r))

test('the plain test board has no wins', () => {
  const s = createSession('classic', 9)
  plain(s)
  const w = findWins(s.board)
  assert.equal(w.groups.length + w.rings.length, 0)
})

test('a 7 in a cluster multiplies that cluster by seven', () => {
  const run = (sym) => {
    const s = createSession('classic', 9)
    plain(s)
    s.paylines = []
    const cells = JUNCTIONS.find((x) => x.cells.every(([c, r]) => r > 5 && c > 5)).cells
    set(s, cells, 0)
    s.board[cells[0][0]][cells[0][1]].s = sym
    return groupAt(settleBoard(s, cells), cells[0]).payout
  }
  assert.equal(run('seven'), run(null) * TUNING.sevenMult)
})

test('a cluster on a payline pays double', () => {
  const run = (lines) => {
    const s = createSession('classic', 9)
    plain(s)
    const cells = JUNCTIONS.find((x) => x.cells.every(([c, r]) => r > 5 && c > 5)).cells
    s.paylines = lines ? [cells[0][1]] : []
    set(s, cells, 0)
    return groupAt(settleBoard(s, cells), cells[0]).payout
  }
  assert.equal(run(true), run(false) * TUNING.paylineMult)
})

test('a Wild stands in for any colour', () => {
  const s = createSession('classic', 9)
  plain(s)
  const j = JUNCTIONS[40]
  set(s, j.cells, 2)
  Object.assign(s.board[j.cells[1][0]][j.cells[1][1]], { c: -1, s: 'wild' })
  assert.equal(findWins(s.board).groups.length, 1)
})

test('a ring of six turns its centre Wild, and round a 7 it pays the jackpot', () => {
  const ring = (sym) => {
    const s = createSession('classic', 11)
    plain(s)
    set(s, neighbors(6, 5), 1)
    Object.assign(s.board[6][5], { c: 3, s: sym })
    const id = s.board[6][5].id
    s.jackpot = 900000
    const jackpot = s.jackpot
    const before = s.winnings
    const steps = settleBoard(s, [[6, 5]])
    return { s, steps, jackpot, id, won: s.winnings - before }
  }
  const a = ring(null)
  const clear = a.steps.find((x) => x.type === 'clear')
  assert.equal(clear.wilds.length, 1)
  assert.equal(a.steps.find((x) => x.type === 'award').jackpot, 0)

  const b = ring('seven')
  assert.equal(b.steps.find((x) => x.type === 'award').jackpot, b.jackpot)
  assert.ok(b.won >= b.jackpot)
  assert.ok(b.s.jackpot < b.jackpot, 'the jackpot starts again from its seed')
  assert.equal(b.s.stats.jackpots, 1)
})

test('three Scatters start free spins, which cost nothing and end with a total', () => {
  const s = createSession('classic', 21)
  s.scatter = TUNING.scatterNeed - 1
  // Put a Scatter into the next win.
  const b = bestSpin(s)
  for (const [c, r] of JUNCTIONS[b.junction].cells) s.board[c][r].s = 'scatter'
  const res = spin(s, b.junction, b.dir)
  assert.ok(res.steps.some((x) => x.type === 'freeStart'))
  assert.ok(s.free && s.free.left >= TUNING.freeSpins)
  const credits = s.credits
  let ended = false
  for (let i = 0; i < 200 && s.free; i++) {
    const m = bestSpin(s)
    const r2 = spin(s, m.junction, m.dir)
    if (r2.steps.some((x) => x.type === 'freeEnd')) ended = true
  }
  assert.ok(ended)
  assert.ok(s.credits >= credits, 'free spins never cost a credit')
})

test('a nudge slides one column down and round, and costs a nudge', () => {
  const s = createSession('classic', 8)
  const before = s.board[2].map((t) => t.id)
  const nudges = s.nudges
  const credits = s.credits
  const res = nudge(s, 2)
  assert.ok(res.ok)
  assert.equal(s.nudges, nudges - 1)
  if (res.steps.length === 1) assert.deepEqual(s.board[2].map((t) => t.id), [before[ROWS - 1], ...before.slice(0, ROWS - 1)])
  assert.ok(s.credits >= credits)
})

test('Classic ends in a bust when the credits run out', () => {
  const s = createSession('classic', 2)
  let last = null
  for (let i = 0; i < 5000 && !s.over; i++) {
    const b = bestSpin(s)
    last = spin(s, b.junction, b.dir)
  }
  assert.ok(s.over)
  assert.ok(last.steps.some((x) => x.type === 'bust'))
  assert.equal(spin(s, 0, 1).ok, false)
})

test('High Roller: reaching the target offers three different features and the next round', () => {
  const s = createSession('roller', 4)
  s.roundWinnings = s.target
  const b = bestSpin(s)
  const res = spin(s, b.junction, b.dir)
  assert.ok(res.steps.some((x) => x.type === 'roundClear') || s.free)
  while (s.free) { const m = bestSpin(s); spin(s, m.junction, m.dir) }
  assert.ok(s.awaitingFeature)
  const offer = rollFeatures(s)
  assert.equal(new Set(offer).size, 3)
  const again = rollFeatures(s, [offer[0], null, null])
  assert.equal(again[0], offer[0])
  assert.ok(takeFeature(s, again[1]))
  assert.equal(s.round, 2)
  assert.equal(s.roundWinnings, 0)
  assert.ok(s.target > TUNING.roller.target(1))
})

test('High Roller busts when the spins run out under the target', () => {
  const s = createSession('roller', 6)
  s.target = Infinity
  for (let i = 0; i < 500 && !s.over; i++) { const b = bestSpin(s); spin(s, b.junction, b.dir) }
  assert.ok(s.over)
})
