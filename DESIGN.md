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
| Devices | Deck, PC and TV (1280×800, filling any screen) and a phone held upright (720×1280); controller, keyboard, mouse, touch. Should earn Handheld, PC, TV and Phone |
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
- **The look (0.4.0)**, picked from mock-ups: the *printed table* for the game screen, *brass plaques* for the menus and *numbers on top* for the phone. Show mock-ups again before changing any of the three.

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
- **Ring:** six of a colour in a ring pays five times its cluster win. Round a 7 it also wins the **jackpot**, which starts at 25,000, grows by a fifth of every payout and starts again once won.
- **Golden spins:** a jackpot is not paid at once. It starts five golden spins: free, and every win pays seven times as much (in place of the free-spin multiplier, not on top of it). The pot stays on show as *Your jackpot* and keeps taking its fifth of every win. When the golden spins end, the pot is paid into the winnings and a new one starts at 25,000. Free spins that are running, or due, wait until the golden spins end; stars cleared meanwhile still count. A jackpot during golden spins adds five more of them.
- **More spins:** a jackpot also adds five spins to the ones left (the owner asked for this on top of the golden spins), so it lengthens the game as well as paying.
- **No wheel:** 0.5.0 multiplied the pot on a wheel (×2 to ×10). The owner took it out in 0.7.0: "just do the golden spins". Do not bring a multiplier back without asking.
- **Ring one short:** a ring one gem short is pointed out: the missing gem is dashed in the colour the ring needs, and the rail says what the mark means for as long as it shows (the owner asked what it was when it had no caption).
- **Tumbles:** every second tumble in a spin adds one to that spin's multiplier.
- **Stars and free spins:** clearing three stars (in any clusters, over any number of spins) starts six free spins. They start at ×2 and every win adds one; a star cleared during them adds a free spin.
- **Bag:** two 7s and two stars in every 40 new gems; a new board starts with two of each.
- **No moves left:** the board is shuffled.

Balance, measured with a simulated player over 60 seeded sessions: always taking the biggest match on offer wins a median of about 60,000 (15,000 to 590,000), with two rounds of free spins and a jackpot in about one session in sixty. Taking any match at random wins about half that.

The jackpot: the owner found it flat, "especially early game when you don't have a lot banked up". Paid in one go it was worth 29,000 to 45,000 in a game that typically ends near 69,000 (300 sessions of the same player, 3 jackpots). Now it comes with five golden spins, which added a median of about 22,000 (9,000 to 83,000) over 200 runs, and five more spins. That player never builds a ring on purpose, so how often a person wins one is not measured.

## Screens

- **Title:** Play, How to play, Settings, and the best winnings.
- **How to play:** five cards with pictures (Spin, Match, Lucky 7, Jackpot, Free spins) and the controls for the input in use. It is an overlay (`state.howto`), so `state.screen` stays `title` or `paused`.
- **Playing:** the board in its brass frame; the rail has no panels: a small wordmark, then Winnings, Spins left with the three stars (or Free spins and the multiplier) and the Jackpot, centred and split by diamond rules. A tip under them teaches each rule the first time it matters, then never again.
- **On a phone held upright** (the page is taller than wide when it loads): Winnings, Spins, the stars and the Jackpot above the board, the tip under it, and the spin direction plaque at the bottom under the thumb. Menus sit at the bottom of the screen. On a tall phone the spare height goes above the numbers. The layout is chosen once per page load; turning the device on the title screen reloads the page, and turning it mid-game keeps the old layout until then.
- **Running low on spins** (the owner asked for more of a warning, 0.7.1): at 5, 3 and 1 spins left a red plate on the board says so ("5 spins left", "3 spins left", "Last spin") with a low double knock, once each. From 5 the count turns amber; from 3 it is red and beats, its label turns red and the brass frame glows red; on the last one the label reads Last spin and everything beats faster. With reduced shake on, nothing beats. None of it shows during free or golden spins, which cost no spins.
- **Jackpot:** a Jackpot banner announces the golden spins and "+5 spins"; while they run the table is tinted gold, the frame glows, and the rail reads Golden spins, ×7 and *Your jackpot*. When they end the board goes dark, the pot stands in the middle and pours into the winnings coin by coin (about four and a half seconds), counting down as the winnings count up.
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

A black table (the owner asked for black behind the gems and across the whole screen, on every screen, in 0.6.0; it was emerald felt before): near-black with a soft spotlight on the board, a thin gold line printed round it with a flourish in each corner (wide screens only), a thin brass frame round a black well, cut gems with six shaded facets, cream and gold lettering, warm grey labels. Nothing sits in a panel on the play screen. Menus are square plaques with letter-spaced capitals, charcoal with a brass edge; the focused one is polished gold with a diamond each side (`plaques()` draws them, `menu.js` still does the input). Titles and numbers are Playfair Display 800 (italic for titles and the 7); labels and body are Rubik. Both are bundled in `fonts/` with their licences. Gold is kept for what pays: the jackpot, free spins, golden spins, the focused button. The cover and hero show the jackpot ring: six topaz round a ruby 7, on the same black table as the game.

## Audio

All synthesised through `audio.js`: a soft move tick, the spin, a rising note per tumble, coins on a payout, a fanfare for free spins and the jackpot, and a quiet loop that brightens during free spins.

## Accessibility

Colour marks on the gems (Settings), reduced shake and flash honoured, every hint follows the input in use, no text under 15 px in an 800-tall space, or under 32 px in the phone layout.

## Known gaps

- No landscape phone layout: a phone on its side gets the wide layout, which is small in the hand.
- Turning the device mid-game does not switch layout (see Screens).
- The phone layout has only been run in an emulated 390×844 phone, not on a real one.
- No game-page screenshots.
- Not yet played by hand on a Deck or with a real controller since the rework.

## Changelog

- 0.7.1: a clear warning as spins run out: a callout at 5, 3 and the last spin, and a red, beating count and frame from 3.
- 0.7.0: the jackpot wheel is gone. A jackpot starts the golden spins, stays on show while they run and pours into the winnings when they end.
- 0.6.1: the cover and hero art redrawn on black to match the table.
- 0.6.0: a black table on every screen in place of the emerald felt.
- 0.5.1: a jackpot also adds five spins to the ones left.
- 0.5.0: the jackpot wheel (the pot pays 2 to 10 times over), five golden spins after a jackpot (every win ×7), and the table going black for the jackpot.
- 0.4.0: the printed-table look (linework on the felt, spotlight, gem shadows, no panels on the rail), brass plaque menus, and an upright phone layout with the numbers on top and the direction button under the thumb.
- 0.3.1: a best saved by 0.2.0 or earlier (one per mode) no longer shows as "Best NaN"; old bests are dropped. The ring-one-short mark takes the ring's colour and has a caption on the rail.
- 0.3.0: one simple game of twenty-five spins. Modes, credits, bets, paylines, nudges, holds, Wilds, BARs and bonus reels removed; the lucky 7, the jackpot ring and free spins stay. The emerald table look, the side rail, and How to play on the title screen and in the pause menu.
- 0.2.0: after the owner's first playtest. Classic reworked into a planning game; High Roller gained bets and lines.
- 0.1.0: the first playable version.
