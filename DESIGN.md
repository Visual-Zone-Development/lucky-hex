# Lucky Hex: design brief

*Status: 0.3.0, the single simple game the owner asked for on 2026-12-15 after playing 0.1.0 and seeing 0.2.0.*

**Pitch:** a hex puzzle with a slot machine's heart, on an emerald card table. You get twenty-five spins. Spin three gems at a time to match colours, build big clusters, work a lucky 7 into them, and win as much as you can.

## Kickoff

| Topic | Answer |
|---|---|
| Concept / genre | Hex rotate-to-match puzzle (in the vein of Hexic HD) with two slot-machine twists |
| 2D or 3D, built with | 2D, canvas, the PushPlay runtime files, no packages |
| Art style | "Emerald table" (owner picked it from four): green felt, a brass frame, cut gems, a serif for titles and numbers |
| Players | Solo. Multiplayer is open for later (a shared daily board is the cheapest way in) |
| Devices | Deck and PC first (1280×800, filling any screen); controller, keyboard, mouse, touch. A proper phone layout is the next step |
| Feel | Clever set-ups first, then a rush as the numbers rack up |
| View | One fixed screen: the board on the left, a rail of three numbers on the right (owner picked layout B) |
| Session | Twenty-five winning spins, about five minutes |
| Like which game | Hexic HD's spin-three verb; a slot machine's lucky 7, jackpot and free spins |
| Naming | Named after slot machines (owner's rule): spin, tumble, lucky 7, jackpot, free spins, winnings |
| Symbols | Gems are plain. A symbol appears only on a tile that does something (owner's rule) |
| Jackpot | Starts again every session (owner's choice) |
| Menus | The game's own: brass buttons on the felt, through `menu.js` |

## Owner decisions that shaped this version

- **One mode, kept simple.** 0.2.0 had two modes, bets, paylines, nudges, holds, Wilds, BARs and bonus reels, and the owner found the screen "overwhelming". All of it is gone. Do not add a second mode, a currency or a per-spin choice without asking.
- **What makes it more than the game it borrows from** (the owner chose these two from three): the **lucky 7** and **free spins**.
- **Rotation** stays as in the original: a spin turns the three gems until they make a match (one or two thirds of a turn), and the player picks the direction. A spin that makes no match comes back round and costs nothing.
- **Big combos must be earned.** In 0.1.0 "numbers went up too fast" and chains "always happened". Hence six colours, steep cluster pay and a slow chain multiplier.
- **How to play** is a page of its own, opened from the title screen and from the pause menu.

## Fun targets

- **Challenge (primary):** every spin moves three gems, so a 7 can be walked into a cluster and a ring can be built round it. With only twenty-five spins, which match to take is the whole game.
- **Sensation:** winnings count up, tumbles climb a scale, a banner lands on a big spin, free spins keep racking up one total.
- **Luck you can steer:** luck decides what drops in, skill decides what it pays. 7s and stars come from a shuffled bag, so a dry spell has a known end.

## Core loop

Pick three gems that meet → spin them left or right → clusters of three or more of a colour pay and clear → gems fall, new ones drop in, and anything that now matches pays too (a tumble) → one spin fewer. At zero spins the session ends on its winnings, against the best.

## Rules (the numbers are `TUNING` in `logic.js`)

- **Board:** 9 columns of 8 flat-top hexes, six colours.
- **Spins:** 25. A spin that wins costs one; a spin that wins nothing costs nothing. Free spins cost none.
- **Clusters:** three or more of a colour, where every gem is part of a trio that meets at a point. A cluster of 3 pays 100, 4 pays 300, 5 pays 800, 6 pays 2,000, 7 pays 5,000 and each gem after that 1,500 more.
- **Lucky 7:** a cluster with a 7 in it pays seven times as much.
- **Ring:** six of a colour in a ring pays five times its cluster win. Round a 7 it also wins the **jackpot**, which starts at 25,000, grows by a fifth of every payout and starts again once won. A ring one gem short is pointed out: the missing gem is dashed in the colour the ring needs, and the rail says what the mark means for as long as it shows (the owner asked what it was when it had no caption).
- **Tumbles:** every second tumble in a spin adds one to that spin's multiplier.
- **Stars and free spins:** clearing three stars (in any clusters, over any number of spins) starts six free spins. They start at ×2 and every win adds one; a star cleared during them adds a free spin.
- **Bag:** two 7s and two stars in every 40 new gems; a new board starts with two of each.
- **No moves left:** the board is shuffled.

Balance, measured with a simulated player over 60 seeded sessions: always taking the biggest match on offer wins a median of about 60,000 (15,000 to 590,000), with two rounds of free spins and a jackpot in about one session in sixty. Taking any match at random wins about half that.

## Screens

- **Title:** Play, How to play, Settings, and the best winnings.
- **How to play:** five cards with pictures (Spin, Match, Lucky 7, Jackpot, Free spins) and the controls for the input in use. It is an overlay (`state.howto`), so `state.screen` stays `title` or `paused`.
- **Playing:** the board in its brass frame; the rail shows Winnings, Spins left with the three stars (or Free spins and the multiplier), and the Jackpot. A one-line tip under them teaches each rule the first time it matters, then never again.
- **Paused:** Resume, Restart, How to play, Settings, Quit to title.
- **Out of spins:** winnings, whether it is a new best, and four numbers from the session.

## Controls

| Action | Controller | Keyboard | Mouse | Touch |
|---|---|---|---|---|
| Choose three gems | Left stick / D-pad | Arrows | Point where they meet | Touch where they meet |
| Spin right | A or RB | Space / Enter | Click | Lift your finger |
| Spin left | B or LB | Backspace | Right-click | The Spins button flips the direction |
| Pause | Start | Esc | The pause button | The pause button |

## Art direction

Deep green felt that falls away to the corners, a brass frame round a dark well, cut gems with six shaded facets, cream and gold lettering. Titles and numbers are Playfair Display 800 (italic for titles and the 7); labels and body are Rubik. Both are bundled in `fonts/` with their licences. Gold is kept for what pays: the jackpot, free spins, the focused button. The cover and hero show the jackpot ring: six topaz round a ruby 7.

## Audio

All synthesised through `audio.js`: a soft move tick, the spin, a rising note per tumble, coins on a payout, a fanfare for free spins and the jackpot, and a quiet loop that brightens during free spins.

## Accessibility

Colour marks on the gems (Settings), reduced shake and flash honoured, every hint follows the input in use, no text under 15 px in an 800-tall space.

## Known gaps

- No phone layout yet (it plays by touch on a tablet-shaped screen).
- No game-page screenshots.
- Not yet played by hand on a Deck or with a real controller since the rework.

## Changelog

- 0.3.1: a best saved by 0.2.0 or earlier (one per mode) no longer shows as "Best NaN"; old bests are dropped. The ring-one-short mark takes the ring's colour and has a caption on the rail.
- 0.3.0: one simple game of twenty-five spins. Modes, credits, bets, paylines, nudges, holds, Wilds, BARs and bonus reels removed; the lucky 7, the jackpot ring and free spins stay. The emerald table look, the side rail, and How to play on the title screen and in the pause menu.
- 0.2.0: after the owner's first playtest. Classic reworked into a planning game; High Roller gained bets and lines.
- 0.1.0: the first playable version.
