// Run with: node --test tests/
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSession, spin, nudge, hold, setBet, wager, lines, nearMisses, rideOffer, findWins, hasMoves, bestSpin, rollFeatures, takeFeature, JUNCTIONS, COLS, ROWS, TUNING, neighbors } from '../logic.js'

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

// ---- Classic: credits come back only for what was built

const awardOf = (steps) => steps.find((x) => x.type === 'award')
const farTrio = (pred) => JUNCTIONS.find((x) => x.cells.every(([c, r]) => pred(c, r))).cells

test('Classic: a cluster of three pays no credit back, a cluster of five pays one', () => {
  const run = (extra) => {
    const s = createSession('classic', 9)
    plain(s)
    s.paylines = []
    // A gem and the next few round it: every neighbouring pair makes a trio with the centre.
    const cells = [[6, 5]]
    const all = [[6, 5], ...neighbors(6, 5).slice(0, 2 + extra)]
    set(s, all, 5) // a colour the plain board doesn't use, so nothing joins it by chance
    const credits = s.credits
    const steps = settleBoard(s, all)
    const first = groupAt(steps, cells[0])
    return { size: first.cells.length, credits: first.credits, spent: credits - s.credits }
  }
  const three = run(0)
  assert.equal(three.size, 3)
  assert.equal(three.credits, 0)
  const five = run(2)
  assert.ok(five.size >= TUNING.classic.setupSize)
  assert.equal(five.credits, TUNING.classic.setupCredits)
})

test('Classic: one cluster of six pays more than four clusters of three', () => {
  const pay = TUNING.lineWin.classic
  assert.ok(pay(6) > 4 * pay(3))
})

test('Classic: a held gem sits out, cannot be spun, stays put and is let go after the next winning spin', () => {
  const p = createSession('classic', 9)
  plain(p)
  const trio = farTrio((c, r) => r > 5 && c > 5)
  set(p, trio, 5)
  assert.equal(findWins(p.board).groups.length, 1)
  p.board[trio[0][0]][trio[0][1]].held = true
  assert.equal(findWins(p.board).groups.length, 0, 'the held gem takes no part in a match')

  const s = createSession('classic', 9)
  const [hc, hr] = [4, 4]
  const id = s.board[hc][hr].id
  assert.ok(hold(s, hc, hr).ok)
  assert.equal(s.holds, 0)
  const j = JUNCTIONS.findIndex((x) => x.cells.some(([c, r]) => c === hc && r === hr))
  assert.equal(spin(s, j, 1).ok, false, 'its trio cannot be spun')
  assert.equal(nudge(s, hc).ok, false, 'its reel cannot be nudged')
  assert.equal(hold(s, 0, 0).ok, false, 'one hold at a time')
  const b = bestSpin(s)
  const out = spin(s, b.junction, b.dir)
  assert.ok(out.ok)
  assert.ok(out.steps.some((x) => x.type === 'release'))
  if (!out.steps.some((x) => x.type === 'reshuffle')) assert.equal(s.board[hc][hr].id, id, 'it stayed in its cell')
  assert.ok(!s.board[hc][hr].held)
})

test('a ring one gem short is pointed out, with the gap that would finish it', () => {
  const s = createSession('classic', 11)
  plain(s)
  const ring = neighbors(4, 4)
  set(s, ring.slice(0, 5), 1)
  s.board[ring[5][0]][ring[5][1]].c = 3
  const near = nearMisses(s.board).find((n) => n.center[0] === 4 && n.center[1] === 4)
  assert.ok(near)
  assert.deepEqual(near.gap, ring[5])
  assert.equal(near.color, 1)
})

// ---- High Roller: betting the lines

test('High Roller: a bigger bet lights more lines, and the top line grows with the rounds', () => {
  const s = createSession('roller', 4)
  assert.equal(lines(s).filter((l) => l.live).length, 1)
  setBet(s, 3)
  assert.equal(lines(s).filter((l) => l.live).length, 3)
  const top = lines(s).find((l) => l.row === TUNING.ladder[2].row).mult
  s.round = 4
  assert.equal(lines(s).find((l) => l.row === TUNING.ladder[2].row).mult, top + 3 * TUNING.ladder[2].grows)
})

test('High Roller: a cluster that crosses two live lines multiplies them', () => {
  const run = (level) => {
    const s = createSession('roller', 9)
    plain(s)
    setBet(s, level)
    // A column of gems from the ×2 line (row 3) down to the ×3 line (row 5), made a cluster by a neighbour.
    const cells = [[4, 3], [4, 4], [4, 5], [5, 3], [5, 4]]
    set(s, cells, 0)
    const steps = settleBoard(s, cells)
    return groupAt(steps, [4, 4])
  }
  const one = run(1)
  const two = run(2)
  assert.equal(one.lineMult, TUNING.ladder[0].mult)
  assert.equal(two.lineMult, TUNING.ladder[0].mult * TUNING.ladder[1].mult)
  assert.equal(two.payout, (one.payout / one.lineMult) * two.lineMult)
})

test('High Roller: the bet comes out of the winnings on a winning spin, and Bet One is free', () => {
  const s = createSession('roller', 4)
  assert.equal(wager(s), 0)
  setBet(s, 3)
  const cost = wager(s)
  assert.equal(cost, Math.round((s.target * TUNING.bets[2].cost) / 10) * 10)
  s.winnings = 100000
  const b = bestSpin(s)
  const award = awardOf(spin(s, b.junction, b.dir).steps)
  assert.equal(award.wager, cost)
  assert.equal(s.winnings, 100000 - cost + award.payout)
})

test('High Roller: a ring round a 7 pays the jackpot only at Bet Max', () => {
  const ring = (level) => {
    const s = createSession('roller', 11)
    plain(s)
    setBet(s, level)
    set(s, neighbors(6, 5), 1)
    Object.assign(s.board[6][5], { c: 3, s: 'seven' })
    s.jackpot = 900000
    const steps = settleBoard(s, [[6, 5]])
    return { s, steps }
  }
  const low = ring(1)
  assert.equal(awardOf(low.steps).jackpot, 0)
  assert.ok(low.steps.some((x) => x.type === 'jackpotMissed'))
  assert.equal(low.s.stats.jackpots, 0)
  const max = ring(3)
  assert.equal(awardOf(max.steps).jackpot, 900000)
})

test('High Roller: at Bet Max, Scatters pay wherever they sit', () => {
  const run = (level) => {
    const s = createSession('roller', 9)
    plain(s)
    setBet(s, level)
    for (const [c, r] of [[0, 0], [8, 0], [0, 7]]) s.board[c][r].s = 'scatter'
    const cells = farTrio((c, r) => r > 5 && c > 5)
    set(s, cells, 0)
    return settleBoard(s, cells).find((x) => x.type === 'scatterPay')
  }
  assert.equal(run(1), undefined)
  const paid = run(3)
  assert.equal(paid.cells.length, 3)
  assert.equal(paid.payout, TUNING.scatterPay[3])
})

test('High Roller: a surplus let ride is a head start next round, and a bust takes it back', () => {
  const clear = (ride) => {
    const s = createSession('roller', 4)
    s.winnings = 50000
    s.roundWinnings = s.target + 1000
    const b = bestSpin(s)
    spin(s, b.junction, b.dir)
    while (s.free) { const m = bestSpin(s); spin(s, m.junction, m.dir) }
    const offer = rideOffer(s)
    assert.ok(offer > 0)
    takeFeature(s, rollFeatures(s)[0], ride)
    return { s, offer }
  }
  const cash = clear(false)
  assert.equal(cash.s.roundWinnings, 0)
  const rode = clear(true)
  assert.equal(rode.s.roundWinnings, rode.offer)
  assert.ok(rode.offer <= TUNING.roller.target(2) * TUNING.rideCap)
  // Bust the round: what rode is lost.
  const s = rode.s
  s.target = Infinity
  let lost = 0
  for (let i = 0; i < 500 && !s.over; i++) {
    const b = bestSpin(s)
    const bust = spin(s, b.junction, b.dir).steps.find((x) => x.type === 'bust')
    if (bust) lost = bust.lost
  }
  assert.ok(s.over)
  assert.equal(lost, rode.offer)
})
