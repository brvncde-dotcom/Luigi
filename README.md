# Baercelona vs Bavaria Munich — Bären Arena

A browser soccer game built in clear steps. **Step 2 — the 11 v 11 match — is complete: Luigi keeps goal for Bavaria Munich, with dribbling, reachable pass options, local 2 Players mode, gamepads, a same-Wi-Fi LAN controller, a full controls legend, selectable pace, a switchable 3D stadium view and PWA/offline packaging.**
Everything is drawn live with Canvas 2D and Web Audio: no images, no 3D library, no fonts to download, no build step, no npm dependencies.

**▶ Play online:** **[brvncde-dotcom.github.io/Luigi](https://brvncde-dotcom.github.io/Luigi/)** · **2 Players:** [brvncde-dotcom.github.io/Luigi/?mode=2p](https://brvncde-dotcom.github.io/Luigi/?mode=2p) · **3D view:** [brvncde-dotcom.github.io/Luigi/?view=3d](https://brvncde-dotcom.github.io/Luigi/?view=3d)

![Step](https://img.shields.io/badge/step-2%20of%203%20·%20match%20%2B%203D%20view-f6c957) ![Dependencies](https://img.shields.io/badge/dependencies-0-0b3f96) ![Tests](https://img.shields.io/badge/tests-33%20passing-2f8c4a) ![Version](https://img.shields.io/badge/version-0.7.0-2f6fed)

## Run it

**Online:** open **https://brvncde-dotcom.github.io/Luigi/** (hosted with GitHub Pages from `main`).

**Locally (with the LAN phone controller):**

```bash
cd ~/soccer-game
npm start            # node server.mjs -> http://localhost:5173 + LAN URLs + /controller
# open http://localhost:5173 (and the printed Phone controller URL on a phone in the same Wi-Fi)
```

`PORT=8080 npm start` picks another port. Prefer a plain static server? `npm run serve:static` (or any static file server) also works — the LAN bridge is simply disabled there.

**Offline package / console-friendly bundle:**

```bash
npm run package      # -> dist/luigi-soccer/ (folder) + dist/luigi-soccer-0.7.0.zip
```

Unzip on any machine, run `node server.mjs` (or serve the folder statically) and open the game — no internet needed. On HTTPS hosts (GitHub Pages, localhost) the game also installs as a **PWA** (`manifest.webmanifest` + `sw.js`): offline play and "Add to Home Screen" on installed browsers.

## How to play

### 1P vs AI (default) — one team auto
You control **Baercelona** (blue/crimson, attacking the right-hand goal). **Bavaria Munich** (red/white) are AI-controlled. Control automatically follows the ball carrier, the pass receiver, or the home player nearest the ball when defending.

### 2 Players — both teams manual (local keyboard / pads / LAN)
Toggle the **Mode** pill under the brand (`1P vs AI` ↔ `2 Players`) or press **`B`**. Player 1 controls **Baercelona**; Player 2 controls **Bavaria Munich**. Both teams can act at the same time. The mode persists across 2D/3D, pace changes, line-ups and rematch, and can be deep-linked with `?mode=2p`. The choice is **local multiplayer on this machine** (static hosting has no accounts/back-end); see *LAN pad* below for a second device on the same Wi-Fi.

| Action | Player 1 — Baercelona | Player 2 — Bavaria Munich (2 Players mode) | Desktop dock / Touch |
|---|---|---|---|
| Move | **Arrow keys only** (`←` `↑` `↓` `→`) | **`I` `J` `K` `L`** | left joystick (P1) |
| Sprint (drains stamina) | hold `Left Shift` (both Shifts in 1P) | hold `Right Shift` | hold **Sprint** |
| Pass to the highlighted target | `P` | `U` | **Pass** |
| Dribble burst (short dash, ball knocked ahead, ~2× harder to tackle, 0.95 s cooldown) | `D` | `H` | **Dribble** |
| Shoot (hold to charge; release to fire; no aim = far post; up/down picks corner) | hold / release `Space` | hold / release `Enter` | hold **Shoot** |
| Tackle / press when defending | `Space` | `Enter` | **Shoot** |
| Switch player when defending | `Q` | `N` | automatic (P1) |
| Match pace — Slow 0.7× / Medium 1× / High 1.35× | `T` cycles | — (shared) | **Slow / Medium / High** |
| Toggle 1P vs AI ↔ 2 Players | `B` | — (shared) | **Mode** pill |
| Switch 2D / 3D view | `V` | — (shared) | **3D view** switch |
| Cheer / La Ola | `C` / `O` | — (shared) | **Cheer** / **La Ola** |
| Line-ups drawer (pauses match) | `G` | — (shared) | **Line-ups** |
| Sound on / off | `M` | — (shared) | **Sound** |
| Close drawer / Rematch at full-time | `Esc` / `Enter` | shared | **×** / **Rematch** |

**Pass rings:** P1's reachable teammates get **cyan** rings and the best target a rotating **gold** dashed ring with a **P** badge. P2's reachable teammates get pale **rose** rings and the best target a **rose** dashed ring with a **U** badge. Blocked/out-of-range teammates get no ring. P1's active player is marked with a gold ring + chevron, P2's with a rose ring + chevron; charge bars match the player's colour. All drawn in 2D and 3D.

**In-game legend:** the bottom desktop legend lists every shared key, the pass-ring key and — only while in 2 Players — the full P2 keyboard row. Extra rows appear automatically when a **Gamepad** is connected and when the **LAN pad** server is available. On touch devices the dock is replaced by labelled buttons (joystick + Sprint / Dribble / Pass / Shoot + crowd buttons) and keyboard-only rows are hidden.

## Controllers & console / handheld play

### Gamepads (Gamepad API, standard mapping)
Connect a **Nintendo Switch Pro Controller**, **DualSense / DualShock**, or Xbox controller via Bluetooth or USB, then press a button so the browser exposes it. The *Gamepad* legend row appears while a pad is connected.

| Pad input (standard position-based mapping) | Action |
|---|---|
| Left stick / D-pad | Move |
| Bottom face button (`A` / `Cross` / Switch `B`) | Pass |
| Right face button (`B` / `Circle` / Switch `A`) | Shoot / tackle — hold to charge, release to fire |
| Left face button (`X` / `Square` / Switch `Y`) | Dribble burst |
| Top face button (`Y` / `Triangle` / Switch `X`) | Switch player (when defending) |
| `RB`/`R1` or `RT`/`R2` | Sprint |

Assignment: **Pad 1 → Player 1**; in 2 Players mode a **second pad → Player 2**. Buttons work simultaneously with the keyboard. Mapping lives in `src/gamepad.js` (pure `mapGamepadState`, unit-tested).

### LAN pad — phone / tablet / another device on the same Wi-Fi
Run `npm start` (Node built-in server, zero dependencies). The console prints URLs such as:

```
Game:              http://localhost:5173/
On your Wi-Fi:     http://192.168.x.x:5173/
Phone controller:  http://192.168.x.x:5173/controller
```

Open `/controller` on a phone/tablet/handheld browser in the same WLAN. It gives a virtual stick + **Shoot** (hold), **Pass**, **Dribble**, **Switch**, **Sprint** — controlling **Player 2 (Bavaria Munich)**. The game auto-switches to **2 Players** on first connection, shows the *LAN pad* legend row with the real URL, and merges the LAN input with P1 keyboard and P2 keyboard/pad simultaneously. Opening the controller page does not leave the LAN as the game page polls the same local server (`/api/pad`).

By default the game probes the bridge on `localhost`, `*.local` and private LAN IPs (`10.x`, `192.168.x`, `172.16–31.x`) — static hosts such as GitHub Pages are left untouched (no failed requests). On any other host add **`?pad=lan`** to enable it, or **`?pad=off`** to disable it.

### Playing on a Nintendo / PlayStation console
There is no store build or back-end: the game is a static web app.
- **Console browser:** open the game URL (GitHub Pages, or `http://<computer>:5173/` from `npm start`) in the console's browser. The Gamepad API works where the browser exposes it (e.g. a Bluetooth-paired Switch Pro / DualSense in Chromium-based browsers/handhelds).
- **Where the console browser cannot pair a controller or install a PWA:** use the **LAN pad** — open `/controller` on any other device on the same Wi-Fi (phone, tablet, laptop) to control Player 2, and a Bluetooth/USB gamepad or keyboard controls Player 1. Or use the **offline package** (`npm run package`) served from a computer on the LAN.
- **Installable PWA / offline:** on HTTPS or localhost, browsers offer *Install app / Add to Home Screen*; the service worker (`sw.js`) caches the full game shell (network-first with cache fallback), verified to boot offline.

## What's in the game

**Luigi in goal — for Bavaria Munich**
- **Luigi** is **Bavaria Munich's** starting goalkeeper — shirt **#1**, position **GK** (still 11 v 11), orange goalkeeper kit with a **LUIGI** tag in both views.
- Baercelona's goalkeeper is **Lino Baerwart** (#1, lime kit).

**22 players on the pitch (2D view)**
- Both starting XIs from `src/config.js`: Baercelona 4-3-3 (blue/crimson/gold) and Bavaria Munich 4-2-3-1 (red/white). Numbered sprites, shadows, run animation, patterns, selection ring + chevron (gold P1 / rose P2), pass rings, charge meters, dribble trails and a moving football.

**3D view (`src/view3d.js`, no external 3D library)**
- Toggle with **3D view** or `V`, deep-link `?view=3d`; match state/input/rematch shared between views.
- Perspective camera in the near stand, mown pitch, markings, goals/nets, corner flags, pre-baked stadium bowl (~3,900 placed fans), flags, phone lights, flashes, floodlights, LED boards, dugouts and animated crowd (La Ola wave, Cheer confetti).
- Players are depth-sorted animated billboards with numbers, shadows, controller rings/chevrons (gold P1, rose P2), P1 cyan/gold “P” pass rings & badge, P2 rose “U” pass rings & badge, teal dribble ring/trail, colour-matched charge bar, and **LINO BAERWART** / **LUIGI** keeper tags.

**Match engine (`src/match.js`, pure JS)**
- Formation shape, pressing, marking, goalkeeping, passing with lead/lane blocking, charged shooting with far-post default, lunge tackles, manual switching, auto control hand-off.
- **Two human teams:** `stepMatch(match, dt, input, input2)`; P2 has its own controlled player, switch lock, shot charge, pass hints and timers, and `setAwayManual(match, enabled)` toggles Bavaria Munich between AI and manual. Old 3-argument callers keep 1P behaviour.
- **Dribble burst (D / H):** 0.34 s speed boost, ball 4.4 px ahead, tackle resistance halved, 0.95 s cooldown, small stamina cost.
- **Reachable pass options (`getPassOptions`):** range 26–325 px, scored by progress/distance/lane blocking/openness/direction; `passHints` (P1) and `passHints2` (P2) drive the rings.
- Rules: kick-offs, goals, throw-ins, corners, goal kicks, saves, tackles, two 2:30 halves, half-time, full-time. Deterministic seeded RNG.

**Presentation & feedback**
- Live scoreboard, clock, phase pill, banners (KICK-OFF/GOAL!/HALF-TIME/SECOND HALF/FULL-TIME), crowd celebrations, synthesized sounds (ambience, cheer, horn, whistles, ooh), Cheer/La Ola.

**Controls & accessibility**
- `src/controls.js` aggregates keyboard, touch, dock, mode/pace buttons, gamepads (`src/gamepad.js`) and the LAN pad (`src/lanpad.js`) into two engine inputs.
- Pace Slow 0.7× / Medium 1× / High 1.35× scales the whole simulation step (`T` or buttons, persists across view/rematch).
- Line-up drawer pauses the match and clears held inputs; focus-trapped, ARIA pressed states, `prefers-reduced-motion` support.

**From Step 1**
- Bären Arena: floodlit bowl, roof ring, light rigs, tiered stands, tunnel, pitch, goals, flags, LED boards, hanging scoreboard; 4,160 generated spectators, 232 animated fans, flags, phone lights, flashes, tifos, Cheer and La Ola.

## Project layout

```
soccer-game/
├── index.html          # page, HUD (pace + mode), touch controls, banner, line-up drawer, legend
├── controller.html     # same-Wi-Fi phone/tablet controller page (Player 2)
├── styles.css          # glass HUD, mode pill, dock, banner, legend rows, touch/responsive rules
├── manifest.webmanifest / sw.js / icons/  # installable PWA + offline cache
├── server.mjs          # zero-dep static server + /api/pad LAN bridge (npm start)
├── scripts/package.mjs # offline folder + zip packager (npm run package)
├── package.json        # start / test / package (no dependencies)
├── src/
│   ├── config.js       # scene geometry, teams, squads, formation slots, LED copy, pace presets
│   ├── utils.js        # seeded RNG, rounded rects, signed-distance helpers, fonts
│   ├── crests.js       # fictional Baercelona & Bavaria Munich crests
│   ├── crowd-model.js  # crowd/seat generation, flags, flashes, confetti, wave curves
│   ├── crowd.js        # crowd layers, bouncers, flags, lights, banners, confetti
│   ├── stadium.js      # static backdrop, lights, LED boards, scoreboard; renderer factory
│   ├── match.js        # pure 11 v 11 simulation incl. 2-player control (no DOM)
│   ├── match-render.js # 2D players, ball, gold/rose selection + pass rings, charge meter
│   ├── view3d.js       # 3D camera, stadium/crowd backdrop, billboards, ball, 3D FX
│   ├── controls.js     # keyboard (P1+P2), dock, touch, gamepads, LAN pad aggregation
│   ├── gamepad.js      # Gamepad API standard mapping + edge detection (pure mapper)
│   ├── lanpad.js       # polls /api/pad for the LAN controller input
│   ├── audio.js        # synthesized ambience, cheers, horn, whistles
│   └── main.js         # loop, 2D/3D switch, mode toggle, rematch, drawer, sound, QA surface
└── tests/
    ├── smoke.test.mjs  # 7 tests: geometry, squads, crowd, timing, boards
    ├── match.test.mjs  # 16 tests: engine, actions, aim fix, pass options, dribble, 2-player, full match
    ├── view3d.test.mjs # 5 tests: Luigi (Bavaria GK), pace presets, 3D projection, mapping, fit
    ├── gamepad.test.mjs# 4 tests: stick/deadzone/D-pad, face-button edges, shoot hold, sprint
    └── lanpad.test.mjs # 1 test: server static routes + /api/pad relay, one-shot queue, clamping
```

## Tests & QA

```bash
npm test
```

- **33/33 unit tests pass** (`node --test`): the 2P engine test verifies P2 owns Bavaria Munich with its own input (pass hand-off + `passHints2`, movement, dribble speed, charged shot toward the left goal, manual switch, clean disable back to AI); gamepad mapping covers deadzone, D-pad, unit-length clamping, edge-triggered face buttons and sprint; the LAN server test verifies static routes, `/api/pad` relay, one-shot press queue clearing and value clamping.
- **2 Players browser QA (Playwright, 1600×900):** toggle via Mode pill and `B`; P1/P2 inputs both live; P2 move −37.5 px, pass delta 1 (receiver Jonas Kessler), dribble timer 0.207 s, charge 0.555 → 1 away shot; auto mode returns Bavaria to AI and ignores P2 input; `G` opens line-ups and `Esc` closes; mode survives rematch; rose P2 ring/hints/U badge in 2D and 3D screenshots.
- **Gamepad QA (mocked standard-mapping pads):** pad 1 moves P1 −38.9 px and holds shoot; pad 2 in 2 Players moves P2 +32.8 px, charges 0.422 → 1 away shot, passes +1 (receiver Jonas Kessler); Gamepad legend row appears only while connected.
- **LAN controller QA:** `/controller` connected → game auto-switched to 2 Players; joystick drag moved P2 −36.3 px (`input2.moveX −0.906`); Pass +1; Shoot hold charge 0.511 → 1 shot; Dribble timer 0.273 s / cooldown 0.883 s; Sprint held; Switch control 21→12; switching back to 1P ignores LAN P2 input. Controller page has 0 overflow in portrait 390×844 and landscape 844×390; main page mobile 390×844 hides mode pill/legend with 0 horizontal overflow.
- **PWA QA:** service worker active, cache `luigi-soccer-v1` (23 entries incl. `index.html`), manifest `Luigi Soccer` standalone with 3 icons; offline reload boots the game; zero page/console errors.
- **Package QA:** `npm run package` builds `dist/luigi-soccer/` + zip; server started from the extracted package serves the game and `/controller`.
- Prior rounds (unchanged): 2D/3D visuals, 60 fps, keeper tags, pass-ring colours, controls, mobile touch, shooting and pace QA.

## Roadmap

- **Step 1 — Stadium & crowd ✅**
- **Step 2 — The 22 players & playable match ✅**, plus **Luigi in goal**, **dribbling**, **P pass with reachable rings**, **bottom legend**, **arrow-only movement**, **2D/3D switch**, **far-post fix**, **Slow/Medium/High pace**, **local 2 Players**, **gamepads**, **LAN phone controller** and **PWA/offline packaging ✅** (this build)
- **Step 3 — Match-day polish:** fouls/cards and free kicks, set-piece walls, offside, substitutions, fatigue, half-time stats, commentary ticker, keeper difficulty, team select, match persistence and optional 3D camera modes.
