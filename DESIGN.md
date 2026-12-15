# Lucky Hex: design brief

*Status: approved by the owner on 2026-12-15, phase 1 built for testing.*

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
- **Minutes:** Classic: spend credits, earn them back with big wins, level up (bigger bet, more paylines, then more colours). High Roller: beat the round's target in a few spins, then pick a feature on the bonus reels.
- **Across sessions:** best winnings per mode and best High Roller round.

## The 8 formal elements

| Element | Decision |
|---|---|
| Players | One |
| Objective | Classic: the biggest winnings before the credits run out. High Roller: clear as many rounds as possible |
| Procedures | Spin a trio right or left; nudge a reel (column) down one; pick a feature between rounds |
| Rules | Three gems of a colour meeting at a junction win and clear; a spin turns until it wins, and if no position wins it comes back and costs nothing. See *Rules* below |
| Resources | Credits (Classic), spins (High Roller), nudges, the Scatter meter, the multiplier |
| Conflict | The cost of every spin against what it pays; more colours as the session goes on |
| Boundaries | A 9×8 hex board, one screen |
| Outcome | Bust, with winnings, biggest payout, longest tumble and free-spin rounds on the results |

### Rules (numbers are in `logic.js`, `TUNING`)

- **Line win:** `50 × n × (n − 2)` for a cluster of n, times the bet.
- **7:** its cluster pays ×7. **BAR:** +500. **Wild:** any colour. **Scatter (star):** fills the free-spins meter.
- **Tumble:** each tumble in a spin adds one to the multiplier.
- **Payline:** a cluster touching a lit row pays double.
- **Ring:** six of a colour round another gem pays triple and turns the centre Wild. Round a 7 it pays the **jackpot**, which grows with every payout.
- **Win tiers** by gems cleared in one spin: Nice (9, ×2), Big (15, ×3, +1 credit), Mega (24, ×5, +2 credits).
- **Free spins:** three Scatters start 8 spins that cost nothing. The multiplier starts at ×2, rises with every winning spin and never resets; each Scatter cleared adds one more spin. *Changed from the brief:* Scatters fill a meter over several spins rather than needing three in one spin, which almost never happened; and a retrigger is +1, because +2 made the bonus endless.
- **Nudge:** slide a reel down one, the bottom gem coming round to the top. Costs a nudge, never a spin.
- **Classic:** 15 credits; a winning spin costs one; each level adds 3 credits and a bigger bet. A sixth gem colour joins at level 3 and a seventh at level 7, so matches get rarer.
- **High Roller:** 8 spins a round; the target grows about 2.1× a round. Ten features on the bonus reels, with one Hold and respin.

## Controls

| Action | Controller | Keyboard | Mouse | Touch |
|---|---|---|---|---|
| Choose a junction | Stick or d-pad | Arrows / WASD | Move the pointer | Touch and slide |
| Spin right | A or RB | Space or E | Click | Lift the finger |
| Spin left | B, X or LB | Backspace, Shift or Q | Right-click | The Spins button flips the direction |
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

- **v1 (built):** Classic and High Roller; 7, BAR, Wild, Scatter; tumbles; paylines; ring and jackpot; win tiers; free spins; nudge; bonus reels with Hold; best scores.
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
- Balance comes from a greedy simulated player: about 70 spins a Classic session, about round 10 in High Roller. Real players will differ.

## Changelog

- 0.1.0: the first playable version.
