# Baercelona vs Bavaria Munich — Bären Arena

A browser soccer game built in clear steps. **Step 2 — the 11 v 11 match — is complete.**
Everything is drawn live with Canvas 2D and Web Audio: no images, no fonts to download, no build step, no dependencies.

**▶ Play online:** **[brvncde-dotcom.github.io/Luigi](https://brvncde-dotcom.github.io/Luigi/)**

![Step](https://img.shields.io/badge/step-2%20of%203%20·%2011%20v%2011%20match-f6c957) ![Dependencies](https://img.shields.io/badge/dependencies-0-0b3f96) ![Tests](https://img.shields.io/badge/tests-17%20passing-2f8c4a)

## Run it

**Online:** open **https://brvncde-dotcom.github.io/Luigi/** (hosted with GitHub Pages from `main`).

**Locally:**

```bash
cd ~/soccer-game
npm start            # python3 -m http.server 5173
# open http://localhost:5173
```

No `npm install` is needed. Any static file server works.

## How to play

You control **Baercelona** (blue/crimson, attacking the right-hand goal). **Bavaria Munich** (red/white) are AI-controlled. Control automatically follows the ball carrier, the pass receiver, or the home player nearest the ball when defending.

| Action | Keyboard | Desktop dock | Touch |
|---|---|---|---|
| Move | `WASD` or arrow keys | — | left joystick |
| Sprint (drains stamina) | hold `Shift` | — | hold **Sprint** |
| Pass | `J` or `X` | **Pass** | **Pass** |
| Shoot (hold to charge, release to fire; aim with up/down) | hold / release `Space` or `K` | hold **Shoot** | hold / release **Shoot** |
| Tackle / press when defending | `Space` / `K` | **Shoot** | **Shoot** |
| Switch player when defending | `Q` | — | automatic |
| Cheer the crowd | `C` | **Cheer** | sparkle button |
| La Ola | `O` | **La Ola** | wave button |
| Line-ups (opens the drawer, pauses the match) | `L` | **Line-ups** | list icon |
| Sound on / off | `M` | **Sound** | speaker icon |
| Close drawer / Rematch at full-time | `Esc` / `Enter` | **×** / **Rematch** | — |

A gold ring + chevron marks your active player. The dashed white ring marks the best pass option; while charging a shot, a ring around the player fills gold → orange.

## What Step 2 includes

**22 players on the pitch**
- Both starting XIs from `src/config.js`: Baercelona in 4-3-3 (blue/crimson with gold seam) and Bavaria Munich in 4-2-3-1 (red with white stripe). Goalkeepers wear lime (home) and orange (away).
- Numbered sprites with shadows, run animation, rotating feet/arms/heads, team patterns, selected-player chevron, pass-hint ring, shot-charge meter and a moving ball with pentagon pattern, glint, shadow and shot trail.

**Match engine (`src/match.js`, pure JS)**
- Formation shape that shifts with the ball, pushes up in possession and drops when defending; defenders mark goal-side, the closest player presses, the second covers the shooting lane; keepers cover the near post and come for loose balls in the box.
- User control: acceleration-based movement, sprint + stamina drain/recovery, direction-weighted passing (with pass lead, lane blocking and pass-in-flight grace so teammates let the ball run), charged shooting with up/down aiming, lunge tackling with success rolls, manual player switching, automatic control hand-off to pass receivers and ball winners.
- AI: dribbling with opponent avoidance, through balls/passing decisions under pressure, shooting decisions and placement, pressing/tackling, marking, goalkeeping (catch or parry with a save event), keeper distribution.
- Rules: kick-offs (everyone in their own half), goals, throw-ins, corners and goal kicks as quick restarts, goalkeeper saves, tackles, two 2:30 halves (45 match minutes per half at 18× speed), half-time, second half and full-time.
- Deterministic seeded RNG so tests and simulated matches are reproducible.

**Presentation & feedback**
- Live scoreboard: real score, match clock (`00:00 → 45:00 → 90:00`), phase pill (`KICK-OFF`, `1ST HALF · 12:34`, `GOAL!`, `HALF-TIME`, `2ND HALF`, `FULL-TIME`).
- Match banner: KICK-OFF, GOAL! (scorer, number, minute, running score), HALF-TIME, SECOND HALF, FULL-TIME with **Rematch** (also `Enter`).
- Goals automatically trigger the Step 1 crowd celebration (bounce, confetti, flashes), Cheer audio and a stadium horn. Saves show a short toast and an "ooh" from the crowd.
- New sounds: stadium horn, referee whistle (short/long), crowd "ooh", alongside the existing ambience, Cheer roar and La Ola swell (all synthesized; toggle with Sound / `M`).

**Controls & accessibility**
- Dedicated `src/controls.js`: keyboard + desktop dock + touch controls. On coarse pointers a virtual joystick (left) and **Sprint / Pass / Shoot** buttons (right) replace the dock; two round buttons above the joystick trigger Cheer and La Ola.
- Opening the line-up drawer pauses the clock and clears held inputs; closing resumes.
- `prefers-reduced-motion` calms idle bobbing and flashes while keeping gameplay responsive; ARIA labels/pressed states, focus-visible rings and a focus-trapped drawer remain.

**From Step 1 (unchanged)**
- Bären Arena: floodlit bowl, roof ring, four light rigs, tiered stands, tunnel, mown pitch, goals, corner flags, scrolling LED boards and the hanging scoreboard.
- 4,189 generated spectators in 16 sectors (1,918 home, 1,993 away, 278 neutral), 229 animated fans, 24 flags, phone lights, camera flashes, tifos, Cheer and La Ola.

## Project layout

```
soccer-game/
├── index.html          # page, HUD, touch controls, match banner, line-up drawer
├── styles.css          # glass HUD, dock, banner, touch controls, responsive rules
├── package.json        # npm start / npm test (no dependencies)
├── src/
│   ├── config.js       # scene geometry, teams, 11-player squads, formation slots, LED copy
│   ├── utils.js        # seeded RNG, rounded-rect + signed-distance helpers, fonts
│   ├── crests.js       # fictional Baercelona & Bavaria Munich crests
│   ├── crowd-model.js  # crowd/seat generation, flags, flashes, confetti, wave curves
│   ├── crowd.js        # crowd layers, bouncers, flags, lights, banners, confetti
│   ├── stadium.js      # static backdrop, lights, LED boards, scoreboard; renderer factory
│   ├── match.js        # pure 11 v 11 match simulation (no DOM)
│   ├── match-render.js # players, ball, selection ring, pass hint, charge meter
│   ├── controls.js     # keyboard, dock buttons, virtual joystick and touch actions
│   ├── audio.js        # synthesized ambience, cheers, horn, whistles
│   └── main.js         # loop, event banners, rematch, drawer, sound, debug/QA surface
└── tests/
    ├── smoke.test.mjs  # 7 tests: geometry, squads, crowd, timing, boards
    └── match.test.mjs  # 10 tests: engine, actions, saves, tackles, full match
```

## Tests & QA

```bash
npm test
```

- **17/17 unit tests pass** (`node --test`). The match suite covers squad/setup integrity, kickoff ownership and clock, sprint + stamina, passing and receiver collection, a charged goal with kickoff restart, a keeper save, a successful lunge tackle, player switching, a full AI-vs-AI 90:00 match (score/stats/events coherent), and restart-loop protection.
- Balance simulation (10 full AI-vs-AI matches): **5.2 goals average**, 15.4 shots average, home 6 / away 4, all reaching full-time cleanly.
- Browser QA in Chrome via Playwright: no console/page errors, no failed requests, **60 fps** at 1600×900; verified movement (WASD + arrows), sprint/stamina, pass, a real shot → GOAL! banner → crowd cheer → away kickoff, line-up drawer pausing/resuming, half-time, second half, full-time, Rematch, sound toggle, Cheer/La Ola shortcuts. Mobile portrait (390×844) and landscape (844×390) tokens verified: joystick, touch Shoot (charge + shot), touch Pass, real taps on Cheer/La Ola, no overflow, controls do not overlap.

## Roadmap

- **Step 1 — Stadium & crowd ✅**
- **Step 2 — The 22 players & playable match ✅** (this build)
- **Step 3 — Match-day polish:** fouls/cards and free kicks, proper set-piece positioning and walls, offside, substitutions, player stamina/fatigue over the full match, half-time stats, commentary ticker, keeper difficulty options, team select / local two-player, and match persistence (best comeback, score history).
