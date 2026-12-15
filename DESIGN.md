# Lucky Hex: design brief

*Status: approved by the owner on 2026-12-15. Phase 1 was played by the owner; 0.2.0 is the rework that followed.*

**Pitch:** a glossy hex puzzle in a gold-and-velvet slot cabinet. Spin three gems at a time to match colours, steer symbol tiles into big clusters, and ride tumbles and free spins to enormous payouts.

## Kickoff

| Topic | Answer |
|---|---|
| Concept / genre | Hex rotate-to-match puzzle (in the vein of Hexic HD) with slot-machine mechanics |
| 2D or 3D, built with | 2D, canvas, the PushPlay runtime files, no packages |
| Art style | Glossy bevelled gems, "high-roller gold": red velvet, gold frame, chasing bulbs (owner picked look A) |
| Players | Solo. Multiplayer is open for later (a shared daily jackpot is the cheapest way in) |
| Devices | Deck and PC first (1280×800, filling any screen); controller, keyboard, mouse, touch. A proper phone layout is the next step |
| Feel | Clever setups first, then a rush as the numbers rack up |
| View | One fixed screen: the board in the middle, the session on the left, the win ladder on the right |
| Session | Classic: endless until bust, about 5 to 10 minutes. High Roller: rounds until bust |
| Like which game | Hexic HD's spin-three verb; a run-builder's stacking multipliers; a slot machine's presentation |
| Naming | Everything is named after slot machines (owner's rule): spin, tumble, payline, nudge, Wild, Scatter, BAR, jackpot, bust, session |
| Symbols | Gems are plain. A symbol appears only on a tile that does something (owner's rule) |
| Jackpot | Resets every session (owner's choice) |
| Menus | The kit's `marquee` template *(assumed: it is the arcade one)* |

## Fun targets

- **Challenge (primary):** every spin moves three tiles, so a 7 can be walked into a cluster and tumbles can be set up. Behind it: symbol tiles, paylines, the ring, nudges.
- **Sensation:** payouts count up, tumbles climb a scale, win tiers slam a banner, free spins keep racking one total. Behind it: the tumble multiplier, win tiers, the ticker.
- **Fantasy of luck:** luck decides what drops in, skill decides what it pays. A good spin never fails on a dice roll. Symbols come from a shuffled bag, so a dry spell has a known end.

## Core loop

- **Seconds:** choose a junction → spin → clusters clear → tiles tumble and may win again → payout.
- **Minutes:** Classic: spend credits, earn them back only with what you set up (a cluster of five or more, a ring, a level), level up. High Roller: choose a bet each spin, beat the round's target in a few spins, cash out or let the surplus ride, then pick a feature on the bonus reels.
- **Across sessions:** best winnings per mode and best High Roller round.

## The 8 formal elements

| Element | Decision |
|---|---|
| Players | One |
| Objective | Classic: the biggest winnings before the credits run out. High Roller: clear as many rounds as possible |
| Procedures | Spin a trio right or left; nudge a reel (column) down one; hold a gem (Classic); set the bet (High Roller); cash out or let it ride and pick a feature between rounds |
| Rules | Three gems of a colour meeting at a junction win and clear; a spin turns until it wins, and if no position wins it comes back and costs nothing. See *Rules* below |
| Resources | Credits and a hold (Classic), spins and the bet (High Roller), nudges, the Scatter meter, the multiplier |
| Conflict | The cost of every spin against what it pays; more colours as the session goes on |
| Boundaries | A 9×8 hex board, one screen |
| Outcome | Bust, with winnings, biggest payout, longest tumble and free-spin rounds on the results |

### Rules (numbers are in `logic.js`, `TUNING`)

The two modes share the board and the symbols and differ on purpose: **Classic is the planning game** (the owner found phase 1 "way too easy… big combos always happened, instead of me setting it up"), **High Roller is the slot machine**.

Shared:

- **7:** its cluster pays ×7. **BAR:** +500. **Wild:** any colour. **Scatter (star):** fills the free-spins meter.
- **Ring:** six of a colour round another gem turns the centre Wild. Round a 7 it pays the **jackpot**, which grows with every payout.
- **Near miss:** a ring one gem short has its gap pulse, with a two-note tell when one appears. It changes no rule.
- **Win tiers** by gems cleared in one spin: Nice (9, ×2), Big (15, ×3), Mega (24, ×5).
- **Free spins:** three Scatters start 8 spins that cost nothing. The multiplier starts at ×2, rises with every winning spin and never resets; each Scatter cleared adds one more spin. Scatters fill a meter over several spins, and a retrigger is +1 (+2 made the bonus endless).
- **Nudge:** slide a reel down one, the bottom gem coming round to the top. Costs a nudge, never a spin.
- **Rotation:** a trio turns until it matches and you choose the direction, as in the genre's original. The owner considered single steps on 2026-12-15 and kept this.

Classic:

- **Six colours** from the start and a seventh at level 5, so a tumble rarely chains by luck.
- **Line win** is steep: 3 → 100, 4 → 300, 5 → 800, 6 → 2,000, 7 → 5,000, then +1,500 a gem. A ring pays ×5.
- **Chain multiplier:** +1 on every second tumble. **Bet:** the level number. **Payline:** a cluster touching a lit row pays double.
- **Credits:** 12 to start; a winning spin costs one. Back only for what was built: +1 for a cluster of five or more, +2 for a ring, +2 a level. None during free spins.
- **Hold:** once a level, hold a gem. Until the next winning spin has played out it takes no part in a match, can't be spun or nudged and stays in its cell while the others fall. A hold that would leave no winning spin is refused.

High Roller:

- **Five colours**, a sixth at round 3 and a seventh at round 7. Line win `50 × n × (n − 2)`; a ring pays ×3; every tumble adds one to the multiplier.
- **Bets:** Bet One is free and lights the ×2 line; Bet Two costs 4% of the round's target per winning spin and adds the ×3 line; Bet Max costs 20% and adds the top line. The bet comes out of the winnings. A spin that wins nothing costs nothing.
- **Line ladder:** a cluster that crosses several live lines multiplies them (×2 × ×3 = ×6). The top line starts at ×5 and gains +1 for every round cleared.
- **Bet Max only:** a ring round a 7 pays the jackpot (at a lower bet the ring pays and the 7 stays), and Scatters pay wherever they sit (2 → 150, 3 → 400, 4 → 1,000, 5 → 2,500, times the bet).
- **Cash out or let it ride:** after a round, up to a quarter of the next target can ride from the surplus as a head start. A bust takes it back.
- 8 spins a round; the target grows about 2.4× a round. Ten features on the bonus reels, with one Hold and respin. *Extra Payline* adds a ×2 line that is live at every bet.

## Controls

| Action | Controller | Keyboard | Mouse | Touch |
|---|---|---|---|---|
| Choose a junction | Stick or d-pad | Arrows / WASD | Move the pointer | Touch and slide |
| Spin right | A or RB | Space or E | Click | Lift the finger |
| Spin left | B or LB | Backspace or Q | Right-click | The Spins button flips the direction |
| Hold a gem (Classic) | X, then a direction and A | Shift, then arrows and Space | Hold button, then a gem | Hold button, then a gem |
| Change the bet (High Roller) | X | Shift | Bet button | Bet button |
| Nudge | Y, then left/right and A | F, then arrows and Space | Nudge button, then a reel | Nudge button, then a reel |
| Pause | Start | Esc | Pause button | Pause button |

## Inspirations

- **Hexic HD:** borrow the spin-three-around-a-junction verb and the ring pattern, because moving three tiles at once lets you plan. Its pieces, names and look are not used.
- **Run-builders:** borrow base × multiplier scoring and a pick-one-of-three between rounds, because stacking is where big numbers come from.
- **Slot machines:** borrow the presentation and the vocabulary. Avoid anything that is a pure gamble: there is no double-up and no real money.

## Art direction

Red velvet ground, a gold frame with chasing bulbs, glossy bevelled gems (ruby, sapphire, topaz, emerald, amethyst, then pearl and aqua). Gold for anything that pays. Chakra Petch from the kit. A *Gem marks* setting puts a shape on every gem for players who can't tell the colours apart.

## Audio

Generated: a rising chime per tumble, coin ticks while numbers count, fanfares per win tier, a jackpot run, a lounge bass loop that speeds up in free spins. All through the kit's sliders.

## Scope

- **v1 (built):** Classic and High Roller; 7, BAR, Wild, Scatter; tumbles; paylines and the line ladder; bets; ring and jackpot; win tiers; free spins; nudge; hold; near-miss tells; cash out or let it ride; bonus reels with Hold; best scores.
- **Stretch:** a phone layout (portrait); a daily seeded jackpot to compare; more features; a tutorial session; rumble.

## Definition of done

- [x] The spin and tumble feel good on a bare board
- [x] Plays start to finish with a controller, a keyboard, a mouse and touch (`pushplay check`)
- [x] Title, pause (Resume, Restart, Settings, Quit to title), settings and results screens
- [x] One-time hints teach the spin and each symbol when it first appears
- [x] Best winnings saved per mode; saved on pause
- [x] Sound on every action; music; both obey the sliders
- [x] Reduced shake and flash honoured; Text size honoured in menus; Gem marks for colour
- [x] The rules are covered by tests (`node --test tests/*.mjs`)
- [ ] Balance checked by people, not only by the simulated player
- [ ] Phone layout and the Phone label
- [ ] Game-page screenshots

## Open questions / assumptions

- Classic's pressure is credits (the owner has not confirmed this over a timer).
- Balance comes from simulated players. Classic: a greedy one lasts about 29 winning spins and reaches level 3 with about 500,000; one that takes any win lasts about 22 and makes under half that. High Roller: about round 9 at Bet One and round 12 at Bet Max, which wins far more. Real players will differ, and a player who plans should beat the greedy one.
- Bet Two is the weak bet in the simulation (it costs more than its one extra line returns to a player who doesn't aim for it). Left as is until a person has tried it.

## Changelog

- 0.2.0: after the owner's first playtest. Classic reworked into a planning game (six colours, steep cluster pay, slower chain multiplier, flat bet, credits only for set-ups, Hold). High Roller gains bets and the line ladder, Bet Max jackpot and Scatter pays, cash out or let it ride. Near-miss tells in both.
- 0.1.0: the first playable version.
