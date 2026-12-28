# Baercelona vs Bavaria Munich — Bären Arena

A browser soccer game built in clear steps. **Step 2 — the 11 v 11 match — is complete, with Luigi in goal and a switchable 3D stadium view.**
Everything is drawn live with Canvas 2D and Web Audio: no images, no 3D library, no fonts to download, no build step, no dependencies.

**▶ Play online:** **[brvncde-dotcom.github.io/Luigi](https://brvncde-dotcom.github.io/Luigi/)** · **3D view:** [brvncde-dotcom.github.io/Luigi/?view=3d](https://brvncde-dotcom.github.io/Luigi/?view=3d)

![Step](https://img.shields.io/badge/step-2%20of%203%20·%20match%20%2B%203D%20view-f6c957) ![Dependencies](https://img.shields.io/badge/dependencies-0-0b3f96) ![Tests](https://img.shields.io/badge/tests-24%20passing-2f8c4a)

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
| Shoot (hold to charge; release to fire. No aim held = **far post away from the keeper**; hold up/down to pick that corner) | hold / release `Space` or `K` | hold **Shoot** | hold / release **Shoot** |
| Tackle / press when defending | `Space` / `K` | **Shoot** | **Shoot** |
| Switch player when defending | `Q` | — | automatic |
| Match pace — Slow (0.7×) / Medium (1×) / High (1.35×) | `P` cycles | **Slow / Medium / High** under the brand | same pace buttons |
| Switch 2D / 3D view (match keeps running) | `V` | **3D view** switch | 3D switch in the top bar |
| Cheer the crowd | `C` | **Cheer** | sparkle button |
| La Ola | `O` | **La Ola** | wave button |
| Line-ups (opens the drawer, pauses the match) | `L` | **Line-ups** | list icon |
| Sound on / off | `M` | **Sound** | speaker icon |
| Close drawer / Rematch at full-time | `Esc` / `Enter` | **×** / **Rematch** | — |

A gold ring + chevron marks your active player. The dashed white ring marks the best pass option; while charging a shot, a ring/bar fills gold → orange. Both work in 2D and 3D.

## What's in the game

**Luigi in goal**
- **Luigi** is Baercelona's starting goalkeeper — shirt **#1**, position **GK**, replacing Lino Baerwart in the XI (still 11 v 11).
- He wears the lime goalkeeper kit and carries a **LUIGI** name tag above/below him in both the 2D and 3D views. The line-up drawer lists him first under *HOME · Starting XI · Your team*.

**22 players on the pitch (2D view)**
- Both starting XIs from `src/config.js`: Baercelona in 4-3-3 (blue/crimson with gold seam) and Bavaria Munich in 4-2-3-1 (red with white stripe). Goalkeepers wear lime (home, Luigi) and orange (away, Manuel Berg).
- Numbered sprites with shadows, run animation, rotating feet/arms/heads, team patterns, selected-player chevron, pass-hint ring, shot-charge meter and a moving ball with pentagon pattern, glint, shadow and shot trail.

**3D view (`src/view3d.js`, no external 3D library)**
- Flip the **3D view** switch in the top bar (or press `V`); deep-link with `?view=3d`. Match state, clock, score and input are shared, so play continues seamlessly in either view and Rematch keeps the current view.
- A second Canvas 2D renderer with a perspective camera in the near stand: the pitch is a 1,040 px-wide trapezoid with mowing stripes, perspective-correct markings, penalty arcs, goals with nets and corner flags.
- Pre-baked 3D stadium bowl: tiered far stand and steep home/away end stands with ~3,900 individually placed fans (blaugrana mosaic left, red/white check right), flags, concourse bands, roofs with colour LED rims, four floodlight rigs with bloom, LED ad boards, technical areas and two glass dugouts.
- Players are upright animated billboards sorted by depth: striped/red-white shirts, shorts, socks, boots, hair, numbers, shadows, gold selection ring + chevron, dashed pass-hint ring, charge bar, and **LUIGI** / **MANUEL BERG** keeper tags. The ball is a lifted, rotating football with shadow, trail and glint.
- Crowd stays alive in 3D: twinkling phone lights, timed camera flashes, a light-wave highlight for La Ola, and coloured 3D confetti falling over the stands and pitch during Cheer/GOAL celebrations. The 2D scoreboard is reused as a screen-space overlay.
- Runs at 60 fps in QA (1600×900, 1440×900 @2x, 844×390 touch landscape); the 3D scene is clipped to its 16:9 band so portrait letterboxing stays clean.

**Match engine (`src/match.js`, pure JS)**
- Formation shape that shifts with the ball, pushes up in possession and drops when defending; defenders mark goal-side, the closest player presses, the second covers the shooting lane; keepers cover the near post and come for loose balls in the box.
- User control: acceleration-based movement, sprint + stamina drain/recovery, direction-weighted passing (with pass lead, lane blocking and pass-in-flight grace so teammates let the ball run), charged shooting with up/down aiming, lunge tackling with success rolls, manual player switching, automatic control hand-off to pass receivers and ball winners.
- AI: dribbling with opponent avoidance, through balls/passing decisions under pressure, shooting decisions and placement, pressing/tackling, marking, goalkeeping (catch or parry with a save event), keeper distribution.
- Rules: kick-offs (everyone in their own half), goals, throw-ins, corners and goal kicks as quick restarts, goalkeeper saves, tackles, two 2:30 halves (45 match minutes per half at 18× speed), half-time, second half and full-time.
- **Shooting fix (far-post aim):** with no up/down input, user shots now aim for the corner away from the goalkeeper (`pickUserShotAim`); before this, the default aim hit the near post — exactly where the keeper covers — so central shots were saved almost every time (0 goals in 40 simulated central attempts). Pressing up/down still forces that corner. Regression test: 20 identical no-input shots now score regularly while the keeper still saves some.
- **Match pace:** Slow (0.7×), Medium (1×) and High (1.35×) scale the whole match simulation step — players, ball, timers and the match clock — so Slow is calmer to control (measured 42.4 px vs 63.3 px vs 86.7 px in the same 0.5 s; clock 7.3 / 10.5 / 14.2 match-seconds). Pick it with the segmented control under the brand, the `P` key, or `?pace=slow|medium|high`; it stays active across 2D/3D and rematches.
- Deterministic seeded RNG so tests and simulated matches are reproducible.

**Presentation & feedback**
- Live scoreboard: real score, match clock (`00:00 → 45:00 → 90:00`), phase pill (`KICK-OFF`, `1ST HALF · 12:34`, `GOAL!`, `HALF-TIME`, `2ND HALF`, `FULL-TIME`).
- Match banner: KICK-OFF, GOAL! (scorer, number, minute, running score), HALF-TIME, SECOND HALF, FULL-TIME with **Rematch** (also `Enter`).
- Goals automatically trigger the Step 1 crowd celebration (bounce, confetti, flashes), Cheer audio and a stadium horn. Saves show a short toast and an "ooh" from the crowd.
- New sounds: stadium horn, referee whistle (short/long), crowd "ooh", alongside the existing ambience, Cheer roar and La Ola swell (all synthesized; toggle with Sound / `M`).

**Controls & accessibility**
- Dedicated `src/controls.js`: keyboard + desktop dock + pace buttons + touch controls. On coarse pointers a virtual joystick (left) and **Sprint / Pass / Shoot** buttons (right) replace the dock; two round buttons above the joystick trigger Cheer and La Ola. The pace control sits under the brand in every layout (including 3D and touch landscape) with 44 px-friendly tap targets.
- Opening the line-up drawer pauses the clock and clears held inputs; closing resumes.
- `prefers-reduced-motion` calms idle bobbing and flashes while keeping gameplay responsive; ARIA labels/pressed states, focus-visible rings and a focus-trapped drawer remain.

**From Step 1 (unchanged)**
- Bären Arena: floodlit bowl, roof ring, four light rigs, tiered stands, tunnel, mown pitch, goals, corner flags, scrolling LED boards and the hanging scoreboard.
- 4,160 generated spectators in 16 sectors (1,931 home, 1,981 away, 248 neutral), 232 animated fans, 24 flags, phone lights, camera flashes, tifos, Cheer and La Ola.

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
│   ├── match-render.js # 2D players, ball, selection ring, pass hint, charge meter
│   ├── view3d.js       # 3D camera, stadium/crowd backdrop, billboards, ball, 3D FX
│   ├── controls.js     # keyboard, dock buttons, virtual joystick and touch actions
│   ├── audio.js        # synthesized ambience, cheers, horn, whistles
│   └── main.js         # loop, 2D/3D switch, banners, rematch, drawer, sound, QA surface
└── tests/
    ├── smoke.test.mjs  # 7 tests: geometry, squads, crowd, timing, boards
    ├── match.test.mjs  # 12 tests: engine, actions, saves, tackles, full match, aim fix
    └── view3d.test.mjs # 5 tests: Luigi, pace presets, 3D projection, world mapping, on-screen fit
```

## Tests & QA

```bash
npm test
```

- **24/24 unit tests pass** (`node --test`). The match suite covers squad/setup integrity, kickoff ownership and clock, sprint + stamina, passing and receiver collection, a charged goal with kickoff restart, far-post aim rules, the 20-trial default-shot goal regression, a central keeper save, a successful lunge tackle, player switching, a full AI-vs-AI 90:00 match (score/stats/events coherent), and restart-loop protection. The 3D suite verifies Luigi is GK #1 in an 11-player squad, the Slow/Medium/High pace presets, the perspective trapezoid, pitch↔world round-trips/sector mapping and that all 22 players + ball project on screen.
- Balance simulation (10 full AI-vs-AI matches): **5.2 goals average**, 15.4 shots average, home 6 / away 4, all reaching full-time cleanly.
- Browser QA in Chrome via Playwright (2D and 3D): no console/page errors, no failed requests. Verified in 3D: HUD switch + `V` toggle, `?view=3d` deep link, movement, a real goal → GOAL! banner → 3D confetti/cheer → away kickoff, line-up drawer pause, full-time, Rematch (keeps 3D), and **60 fps** at 1600×900, 1440×900 @2x and 844×390 touch landscape. Line-ups show **Luigi · #1 · GK**; keeper tags render in both views.
- Pace + shooting QA: Slow/Medium/High measured **42.4 / 63.3 / 86.7 px** in the same 0.5 s and clock **7.3 / 10.5 / 14.2** match-seconds; `P` cycles High → Slow → Medium; toasts show `Match pace: High (1.35×)`. A browser-controlled no-direction shot against a centred keeper produced **1 save, then 1 goal** (2 attempts) with the GOAL! banner. Slow/High combine with 3D (`V`) and rematch. Mobile portrait (390×844) and landscape (844×390): pace bar fits under the brand, real taps switch pace and 3D, zero overflow, icon-only top chips on short viewports so nothing covers the scoreboard.

## Roadmap

- **Step 1 — Stadium & crowd ✅**
- **Step 2 — The 22 players & playable match ✅**, plus **Luigi in goal**, the **2D/3D view switch**, **far-post shooting fix** and **Slow/Medium/High pace ✅** (this build)
- **Step 3 — Match-day polish:** fouls/cards and free kicks, proper set-piece positioning and walls, offside, substitutions, player stamina/fatigue over the full match, half-time stats, commentary ticker, keeper difficulty options, team select / local two-player, match persistence (best comeback, score history), and optional 3D camera modes (follow-ball / behind-goal / replay).
