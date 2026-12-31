# HEAT CHECK! — project context

A fast, goofy browser basketball game modelled on a Three-Point Contest. Quick Play: 5 racks × 5 balls = 25 shots, one input (timing), max 30 points. The Daily is **Daily Distance**: one shot per stage from the rim to full court, one miss ends it (see "Daily Distance" below). This file is the working context for anyone (human or AI) picking the project up. `README.md` has the short run instructions.

## Run

No build step, no dependencies, no Node. Serve the folder with the bundled no-cache server (plain `python3 -m http.server` lets browsers mix old and new files after an update, which once froze a game):

```bash
python3 serve.py
```

Open http://localhost:5173. Tap / click / Space to shoot, Esc to pause. In Claude Code the preview server is the `heat-check` entry in `.claude/launch.json`, which runs the same `serve.py`. **Deploy with `python3 build.py` and upload `dist/`** (never the source folder as-is; see Production readiness).

## Stack and why

Vanilla JS (ES modules) + Canvas 2D + WebAudio. All art is drawn in code and all sound is synthesized, so there are no image or audio assets. The owner asked about rebuilding in Unreal Engine 4 and chose to stay with the browser version (UE4 no longer targets browsers, and mobile web is a first-class requirement).

## File map

| Path | What it holds |
| --- | --- |
| `js/config.js` | All tuning as plain data: meter, Heat, timing, the five rack spots |
| `js/content/characters.js` | Roster data plus the parametric cartoon rig (front view, back view, centaur body), reactions, per-character body language (`MOTIONS`) |
| `js/content/maps.js` | The three maps (`MAPS`); each is `{ id, name, draw(ctx, L, env) }`. Plus `ARENAS` / `DAILY_ARENA`: the Grand Casino Arena, used only for the official Daily |
| `js/season/`, `css/christmas.css`, `css/newyear.css` | **Seasonal editions** (looks, words and sound only): `season.js` the switch and copy, `page.js` stylesheet and flurry. Christmas: `carols.js`, `festive.js`, `winter.js`. New Year's: `auld.js`, `newyear.js`, `balldrop.js`. See "Seasonal editions" |
| `js/content/modifiers.js` | The modifier library (data + isolated hooks), `CLASSIC`, `checkLibrary` |
| `js/content/distance.js` | **Daily Distance stages** (distance, label, landmark) and the difficulty curve by distance; `stageView` (camera/framing per stage), `distanceHeadline` |
| `js/content/dailies.js` | Daily modifier rotation (pinned days, weighted pick). **Unused since Daily Distance**: only `pinnedMapId` is read. Kept for when daily modifiers return |
| `js/engine/modifiers.js`, `js/engine/modrun.js` | What a modifier is and how two combine; the runtime that feeds hooks events and an effects toolbox |
| `js/engine/rules.js` | **The scoring rules, pure.** Judging a release, Heat and score, the run record, and `verifyRun` (what a server runs). No DOM, audio or clock |
| `js/engine/game.js` | `Contest`: phases, animation, shot paths, poses. Plays through `rules.js` |
| `js/engine/render.js` | Layout, hoop, court-line projection, ball, meter, effects |
| `js/engine/audio.js` | Synthesized SFX, per-character sound kits (`VOICES`), and Heat-reactive step-sequencer music (through a low-pass filter that opens with Heat) |
| `js/engine/draw.js` | Small canvas helpers and shared constants |
| `js/services/index.js` | **The service boundary.** Builds `services` (player, daily, leaderboard, analytics, flags, ads) from local or HTTP adapters. Contract types are in its header |
| `js/services/local.js` | LOCAL MODE adapters: built-in daily schedule, device leaderboard with simulated rivals, flags |
| `js/services/ads.js` | The ad service: placements, pacing rules, reserved boxes, and a placeholder provider (`?ads=demo`). No provider is installed, so it is a no-op |
| `js/services/http.js` | PUBLIC MODE adapters for the API in `docs/API.md`. Device first, then network; cleans every response |
| `js/services/player.js` | Anonymous identity under the site-level key `site.player.v1` (shared by future games on the domain) |
| `js/services/storage.js`, `share.js` | This game's local progress; the share card |
| `docs/API.md`, `docs/DAILY_VALIDATION.md`, `docs/ANALYTICS.md`, `docs/ADS.md` | The future backend contract; how a server validates a daily run; the event catalogue; ad placements and rules |
| `js/main.js`, `index.html`, `css/style.css` | Screens, HUD, results, modals, input, main loop |
| `js/services/analytics.js` | The event catalogue (`EVENTS`), field shaping, the run summary, and the `?analytics` debug console |
| `js/services/telemetry.js` | The sink seam (`setSink`), plus `reportError()` |
| `js/services/ga4.js` | Google Analytics 4 adapter: loads `gtag.js` after page load, maps catalogue events to GA4 events (`GA_EVENTS`). The only file that knows about Google |
| `js/boot.js` | Plain script: shows a readable message if the game hasn't started after 6 s |
| `site.json` | **The one place for site details:** public address (`url`: `https://www.gameheatcheck.com`), name, description, colours, `offline` switch |
| `build.py` | Builds `dist/`: all code under `v-<build>/`, `index.html` pointing at it, and from `site.json` the `<head>` block, manifest, `sw.js`, `robots.txt`, `sitemap.xml`, `404.html`, `_headers`, the text pages, optional `ads.txt`; also rewrites the source `vercel.json` |
| `pages/*.html`, `css/pages.css` | Text of `/about`, `/how-to-play`, `/privacy`, `/contact` (no scripts). Built into `dist/` only |
| `js/services/consent.js` | May analytics run? The saved choice, the region's rule and Global Privacy Control (`allowed()` is asked before every event); the ads consent gate |
| `js/services/region.js` | Asks the host which analytics rule applies where the visitor is |
| `vercel.json` | Headers and redirects. **Generated by `build.py`; commit it** (Vercel reads it before building) |
| `site/`, `manifest.webmanifest` | Icons and the link-preview image (placeholders); the web app manifest (written by `build.py`) |
| `tests/daily-lock.html`, `.js` | Browser test for the official Daily's save, consent and two-tab labels (see "Officiality"). `tests/region/*.json` stand in for the host's answer. Not in `dist/` |
| `tests/two_tabs.py` | The same questions in two real Chrome tabs (Google blocked). Not in `dist/` |
| `tools/make_site_images.py` | Redraws the placeholder icons and share image. The only thing that needs Pillow |
| `tools/ga4_export.py`, `tests/test_ga4_export.py` | Saves fixed, read-only GA4 reports to `~/heatcheck-private/exports/` for the Growth Analyst; the owner starts it. Its key is in the macOS Keychain. **Never put exports, reports, the property ID or a key in this public repo.** See `docs/ANALYTICS.md`, "Reading GA4 data". Not in `dist/` |
| `tools/run_agent.py`, `tests/test_run_agent.py`, `docs/AGENTS.md` | The only way to run an agent without a person watching: checks everything first, watches every call, saves the report itself, and refuses when unsure. Not in `dist/` |
| `.claude/agents/`, `.claude/hooks/readonly-agent-guard.py`, `tests/test_agent_guard.py` | The three read-only agents, the guard that checks each of their calls, and its tests. Not in `dist/` |
| `serve.py` | Local dev server: static files with `Cache-Control: no-store` |
| `.claude/launch.json` | Preview-server config for Claude Code (runs `serve.py` on port 5173) |

Adding a character, map, modifier or rack spot is one data entry in the matching file.

**Hook code in `modifiers.js` is often one line per hook: never put a `//` comment mid-line there.** It once commented out the rest of a hook and the whole game failed to load. Use `/* */` or put the comment on its own line.

## Current design (settled by the owner — do not undo without asking)

### Shooting
- **One sweep per shot.** The marker crosses the bar once in `meter.sweep` seconds; tap to release. No release = "too slow" miss.
- **Current meter tuning** (`meter` in `js/config.js`, tightened Nov 2026 with `GAME.rules` bumped to 2): sweep 0.82 s, zone half-widths make 0.0765 / good 0.0405 / perfect 0.009.
- **The zone is a chance spectrum, not pass/fail.** Inside the thin `perfect` sliver always scores. From there the make chance slides from `chance.near` (96%) to `chance.edge` (20%) at the zone's outer edge. Outside the zone always misses.
- **The meter must never reveal the result.** After release the marker and label are coloured by *odds only* (gold = perfect, white = a gamble, red = outside the zone). The outcome is only shown when the ball reaches the rim. The zone's red→green gradient is fine because it shows odds.
- **The zone moves.** It slides side to side during the sweep (`meter.drift`), starting from a different phase each shot, and its centre differs per spot (`spot.target`). Deterministic, not random.
- **Perfect must be the smallest band on screen.**
- The owner wants the game **hard**; "the appeal is better if it's harder." Bias tuning toward difficulty.

### Heat
- Normal → Heating Up → Hot → On Fire. Perfect = +2 points of heat, good = +1, rattle-in = 0; 3 points per level.
- Heat widens the zone (better odds for the same timing). It never guarantees a make.
- **Any miss resets Heat to zero** (`heat.missDrop: 4`). The Safety Net daily modifier softens this to one level.

### Heat presentation (a defining feature — escalate, never change the rules)
Each tier adds to the one before. On Fire is not a separate mode; the shot is identical.

| Layer | Heating Up | Hot | On Fire |
| --- | --- | --- | --- |
| Ball | warm halo, short yellow trail, sparks while held | hotter halo, orange trail, sparks in flight | flames, long red trail |
| Make | rim shockwave ring | bigger rings, more stars, "SIZZLING!"-type calls on perfects | fire burst, "ON FIRE!"/"NUCLEAR!"-type calls, orange flash on perfects |
| Camera | small punch-in toward the hoop on makes | bigger punch-in | biggest punch-in; flash + ring + kick on catching fire |
| Screen | faint warm edges | warm edges, embers rising | pulsing edges, heavy embers |
| Crowd | livelier | flame signs, phone flashes, gym scoreboard glows | signs everywhere, beach sun goes red, rooftop windows party |
| Music | low-pass filter opens a little | crash cymbals, filter wider | filter wide open, sub bass, lead hook, crowd "HEY!" |
| Character | bigger celebration | bigger still | personal signature move + catchphrase (`fireEmote`, `fireLine`) |

- Streak label ("5 STRAIGHT") appears above the shooter from Heating Up once the streak is 3+.
- On the shot that ignites, the ON FIRE banner replaces the normal shot call, and the character's `fireLine` pops above them.
- Missing from Hot/On Fire: fizzle sound, cold blue flash, steam, "FIRE'S OUT" (from On Fire), and the music filter slams shut.
- **The meter is sacred:** it is drawn outside the camera, so shake, punch-in and screen effects never move it, and it has no jitter at any tier.
- Particles are capped (`MAX_PARTICLES` = 320 in `game.js`) for phones.

On Fire signatures: White Knight raises both fists in a war cry ("FOR THE REALM!"), Tech Guy scribbles equations in the air with maths symbols pouring off his head ("THE MATH CHECKS OUT!"), Himmy floats off the ground with a halo, eyes glowing shut ("ONE WITH THE FLOW."), the Dark Horse rears and paws the air ("*SNORT*").

### Court and camera
- **Rack order (fixed):** 1 Left Corner → 2 Left Wing → 3 Top of the Key → 4 Right Wing → 5 Right Corner.
- **Every spot is a behind-the-shooter view.** The shooter is drawn from the back, larger and low on screen; the hoop is small, far, and **never moves** — it stays at screen centre for the whole game, including during transitions. The court turns around it.
- **Court lines are a real half court projected per spot** (`drawCourt` in `render.js`): painted key, free-throw circle, baseline, short sidelines, three-point line. The camera is fitted so the shooter and hoop land exactly where the scene draws them. Do not go back to hand-faked lane shapes.
- **The key is painted solid** (red, semi-opaque) because its projected shape is the clearest "where am I" cue: sideways in the corners, diagonal on the wings, running toward the camera at the top. Lines are thick and bright; the three-point line has a soft shadow so it reads on every map.
- The shooter must always stand **behind** the three-point line and visibly far from the hoop.

How each spot is told apart (values live in `spots` in `js/config.js`; shared depth is `BEHIND`):

| Spot | `angle` | `side` (backboard) | `shooter` (framing) | `cam` | `target` |
| --- | --- | --- | --- | --- | --- |
| Left Corner | -88 | -1 (edge-on) | -0.46 | -1 | 0.66 |
| Left Wing | -45 | -0.7 | -0.36 | -0.5 | 0.70 |
| Top of the Key | 0 | 0 (square-on) | -0.28 | 0 | 0.74 |
| Right Wing | 45 | 0.7 | 0.36 | 0.5 | 0.70 |
| Right Corner | 88 | 1 (edge-on) | 0.46 | 1 | 0.66 |

- `angle` drives the court projection; `side` should stay close to sin(angle) so the backboard agrees with the lines.
- **Framing:** the shooter stands wider out in the corners and closest in at the top. Don't bring the top-of-key shooter nearer than about -0.28, or their body covers the backboard on phones.
- **Body turn:** from behind, the upper body twists slightly toward the hoop (more in the corners); the ball follows the twist so it stays in the hands.
- **Background pan** (`PAN` = 140 in `render.js`) moves the way a camera orbiting the hoop would: walking left corner → right corner slides the background to the right. It was backwards once and made the hoop look like it was moving.
- **Wide screens:** the background is raised by `lift` (up to 70 world units, from the aspect ratio) in the behind view so the floor has room to show depth.
- Shared depth (`BEHIND`): hoop drawn at 0.58 scale and 24 units up the floor, shooter at 1.3 scale; how low the shooter stands (`sy`) is fitted to the screen unless a spot sets it.

### Pacing between racks
- Sequence: **shot → ball result → reaction → move → plant → catch → shoot**. It should feel like one continuous contest, never a pause or a screen change.
- After the money ball the reaction holds 0.12 s longer than a normal settle, then the move starts.
- The move (`timing.move`, 0.85 s) is split by `MOVE_JOG` in `game.js`:
  - **0–12%: reaction finishes** (celebration or sulk continues, facing the camera).
  - **12–76%: jog.** The character runs side-on toward the next spot while the court swings round, the background pans and the camera eases back about 3.5% (`drawScene`). The old rack has already rolled off; the last shot's ball fades out in the first 0.2 s so it doesn't bounce on a rotating floor.
  - **76–100%: plant.** Back to the camera, a small knee dip with hands up ready (the anticipation beat) while the new rack rolls in. Then the normal catch.
- **Every change of facing is a cartoon squash-turn:** the body narrows to 38% width at the switch, so front → side → back never pops. Don't let any pose change facing at full width.
- The court/camera blend finishes at about 82% of the move, so the next spot is fully settled and readable before the catch.
- **Next-rack banner** (spot name + "RACK n" / "LAST RACK") waits 0.12 s so it doesn't land on the shot calls. If a Heat banner (e.g. ON FIRE) is showing, the rack banner queues behind it (`bannerNext`) instead of cutting it off.
- From top of the key to the right wing the jogger crosses in front of the hoop for a moment; that's accepted.
- After every shot the character turns to face the camera to react, then turns back to shoot.
- A full game takes about 53 seconds.

### Characters
- **Four characters** (roster replaced Nov 2026; Gary, Blaze, Earl, Deb and Doris are retired), identical gameplay. Three are open: **White Knight** (serious / heroic / ridiculous), **Tech Guy** (analytical / awkward / obsessive), **Himmy** (chill / philosophical surfer). Old saved ids fall back to the first character (`openSetup` in `main.js`).
- **White Knight:** blonde, grey plate armour far too big to shoot in (helmet with raised visor and a huge red plume, shoulder/elbow/knee plates, steel faulds), white tabard with a basketball crest, white cape from behind. Stern by default, proud on makes, operatic on perfects, solemn on misses.
- **Tech Guy:** skinny, tall oval head, messy brown hair with a cowlick, gaming headset with mic, short-sleeve button-up with pocket protector, khakis, and a full backpack worn to the contest (his back view). Maths symbols rise off his head while he concentrates (`glyphs`).
- **Himmy:** surfer build, long sun-bleached windswept hair that moves with wind, lean and jumps (and hangs past his shoulders from behind), stubble, open Hawaiian shirt over a tank top, shell necklace, board shorts, flip-flops. Never angry, never bouncy (`calm`: floats instead of bouncing at Heat, head barely shakes). The spiritual humour is his alone; don't give it to the others. Inspired by a *type* (spiritual surfer), not any film character: keep his look and lines original.
- **The Dark Horse** is the unlockable (make 20 of 25): a centaur, bare muscled torso, dark coat, long black mane, horse ears, glowing ember eyes, snorting breath. Ominous, "a total beast", no jersey. Tagline (owner's pick): "Nobody saw him coming. He prefers it that way." Shown as "???" in silhouette until unlocked.
- **Most of a game is seen from behind**, so every character needs a back view that reads on its own (plume + cape, backpack + headset, giant hair, centaur rump). Check `BACK_TOPS` and `HAIR[...].over` when adding one.
- **Personality comes from reactions and body language, never stats.** Per character in `characters.js`:
  - `reactions` (gesture per moment) and `lines`. Ten moments: `make`, `perfect`, `money`, `hot`, `fire`, `miss`, `badMiss`, `cool` (losing Heat from Hot/On Fire), `winBig` (≥ `GOOD_GAME` = 20), `winPoor` (< `POOR_GAME` = 13).
  - `faces`: how they wear the shared expressions (Knight: focus → `stern`, crazed → `valor`; Tech: focus → `calc`; Himmy: focus → `serene`, crazed → `mystic`). Applied in `drawCharacter`, so it covers game, menus and share card.
  - `motion`: a `MOTIONS` entry with `idle` (menu), `set` (grab + meter), `jog` and `plant`. Current motions: White Knight `march`, Tech Guy `calc`, Himmy `glide`, Dark Horse `prowl` (head low, glaring, heavy gallop). Called from `shooterPose` in `game.js` and the attract pose in `render.js` via `stylePose`. **During the shot it may only touch head and face**: the hands hold the ball where the game puts it.

| | make | perfect | money | hot | fire | miss | bad miss | cool | strong game | poor game |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| White Knight | salute | raises an invisible sword | kneels, fist on heart | points the charge | war cry | solemn bow | drops to one knee | sheathes the sword | arms raised in a V | hand on heart |
| Tech Guy | nods, finger up | taps temple, points at hoop | types the data in | traces the trend line | frantic air equations | stares at his hand | hands on head | twiddles dials | robot dance | "outlier" shrug |
| Himmy | peace sign | palms to the sky | shaka | surf stance | levitates, halo | lets it go | prayer hands, small bow | deep breath | double shaka | lets it go |
| Dark Horse | arms crossed, one nod | slow fist | chest beat | paws ground | rampage | stomps | rears in fury | snort, head down | rears, arms wide | turns his back |

- Priority on one shot: entering On Fire > entering Hot > money > perfect > make; losing Heat from Hot/On Fire > bad miss (airball / way long) > miss.
- **Heat escalation:** positive reactions get intensity `k` = 0.6 + 0.35 per Heat level (+0.2 perfect, -0.15 rattle-in), extra bounce per level (a float for `calm` characters), face goes hype at Hot and crazed On Fire (through `faces`). On Fire, every make/perfect becomes the character's signature fire move.
- Lines: a bad-miss line and a losing-Heat line pop above the character in game; every game shows a quote under the results title (`#res-quote`: `winBig` / `winMid` / `winPoor`). Each moment (and `fireLine`) is a short pool read through `lineOf`; in game `Contest.say(key)` starts at a random line and steps through, so no line repeats back to back. How *often* characters speak is unchanged: add lines to a pool, not new popup moments. Picks use `Math.random`, never the seeded dice.
- Gestures live in `EMOTES` and take `(p, t, k, A)`; `A` gives body anchors (`hip`, `sh`, `chest`, `head`, `top`, `tw`) so one gesture fits every build. A gesture can set `p.handShape = { r: 'point' | 'peace' | 'shaka' }`. **Shoulder height is chin height on these rigs**: keep hands at `A.chest` or forward of the face (x ≳ 50) unless the gesture is meant to touch the face (salute, temple tap). Otherwise poses read as "hand over mouth". For the same reason the Knight's near shoulder plate is only drawn from behind.
- Rig overrides per character: `outfit.sleeve / hands / legColor / knees / sandal`, `build.legW / headW / armW`, `armored`.
- Dark Horse rig settings: `eyeGlow` (glowing ember eyes), `snort` (hot breath from the nostrils), `build.centaur` + `build.horse` (horse lower body drawn by `drawHorse` instead of legs, scaled by `horse`; body colour from `coat`), `brood` (his own face: heavy brow, flat mouth, no smile or tongue, used instead of `faces`), and `rackGap` (moves the rack further out in side-on views to make room for the long horse body; behind views ignore it).
- Reactions play during the settle and the first 12% of the move, so they never add time to the game.
- **Character sounds:** `sound: { kit, step }` on the character picks a kit in `VOICES` (`audio.js`): White Knight `armor` (clanking steps, sword shhing, herald trumpet, solemn horn), Tech Guy `tech` (sneaker squeaks, keyboard, confirm beeps, error buzzer, power-down), Himmy `surf` (flip-flop slaps, waves, wind chimes, exhale), Dark Horse `beast` (hoof clops, snorts, grunts, whinny). `Contest.voice()` plays the moment that won the reaction priority, at the rim (never earlier, so sound can't reveal a result), layered quietly a beat after the shot sounds; footsteps every `step` seconds during the jog, `plant` at the plant. Missing moments fall back (money → perfect, hot → make, winBig → fire, winPoor → miss) or stay silent. All through `play()`, so a bad kit can't break the game.
- Shooting form: elbows bend outward on each side of the body, ball rises in front to a set point above the forehead, one-arm follow-through with the guide hand staying up on the other side.

### Modes and scoring
- Regular ball 1 point, money ball (last on each rack) 2. Max is always 30; modifiers must not change it.
- Daily (Daily Distance): map + seed derived from the UTC date, same for everyone, no modifier. The first run to be decided (the release of the shot that ends it) is official; later runs are practice. Details in "Daily Distance" below.
- **First-daily warm-up:** a player who has never finished a game and taps TIP OFF on an unplayed daily is offered WARM UP / GO OFFICIAL (`offerWarmup` / `askWarmup` in `main.js`). The warm-up is a Daily Distance run with its own random seed (so it never previews today's stages) on today's map, `mode: 'quick'` flagged `warmup` (practice, HUD "WARM-UP · doesn't count"). It never calls `daily.begin`, never uses the daily seed, doesn't count toward `save.best` and can't be shared; its results offer GO OFFICIAL / WARM UP AGAIN. Analytics: `game_started.via = 'warmup'`.
- **Daily history and streak:** `services.daily.history(date, 7)` returns the last 7 days of official results and the streak (consecutive UTC days with an official result; today unplayed doesn't break it). Shown as day chips on the daily setup and daily results (`dailyStrip`), and as "🔥 n-day streak" on the Daily button from 2 days. Built only from `save.daily`, so it can't count further back than the 60 days kept.
- Quick Play: pick character and map, replay freely.

## Running agents (read `docs/AGENTS.md` first)

- **Never schedule or script plain `claude -p`,** and never use `--bare`, `--safe-mode`, `disableAllHooks`, `acceptEdits` or `bypassPermissions` for an unattended run. Plain `-p` starts with a shell, every connector and no guard on the main session; in an untrusted folder an agent's own guard is skipped without a word.
- **Unattended means `tools/run_agent.py`, only.** It fails closed: no retry, no looser fallback, and after a security stop it stays locked until the owner unlocks it. Don't work round a refusal.
- **`approve` and `unlock` are the owner's,** in their own Terminal. Never write in `~/heatcheck-agents/` for them.
- Nothing is scheduled. Scheduling, and any agent that can write, needs the owner's decision first.
- Agents read and report. Committing, pushing, deploying, publishing and spending need the owner's explicit OK each time. GA4 exports stay manual.
- After changing the guard, the launcher or an agent file, run both test files and `tests/test_run_agent.py --live`; the owner then approves the new fingerprints.

## Known placeholders

- **Leaderboard is local.** `LocalLeaderboard` stores the player's score on-device and fills the board with deterministic simulated rivals (labelled as such in the UI). Swap in an HTTP class with the same `submit` / `fetch` methods to go global.
- The one-official-run-per-day rule is client-side only.
- The domain is **www.gameheatcheck.com** (the bare gameheatcheck.com redirects to www in Vercel) (`url` in `site.json`, Nov 2026; previously the Vercel address heat-check-omega.vercel.app). Builds write the canonical link, `og:url`, link-preview image and sitemap from it, and shares print it. Changing it means editing `site.json` and rebuilding.
- Icons and the share image in `site/` are generated placeholders.
- No ads, accounts, or backend. Ad placements exist but stay hidden and empty (see Ads below).
- **Caching when deployed:** handled by `build.py` (versioned folders). `serve.py` only protects local development.

## Scoring rules and the run record (keep them in one place)

- **All scoring logic lives in `js/engine/rules.js`.** `Contest` calls `rules.judge` on release and `rules.applyOutcome` when the ball lands (and once at release on a separate view of an official Daily run, to see whether that shot ends it: `lockOfficial`). Never put outcome logic back into `game.js`; if a change can alter any outcome, make it in `rules.js` and bump `GAME.rules`.
- Release positions are quantized to millionths (`rules.quantize`) *before* judging, so the recorded integer is exactly what was judged and a replay is exact.
- Every finished run carries a **run record** (`r.record`, about 900 bytes): seed, dice, modifier, rules fingerprint, 25 `[position, ms]` pairs, timing, and the client's claimed totals. `rules.verifyRun(record, expect)` replays it; `expect` is what a server knows and must override the record. Without `expect` it proves nothing.
- `rules.createRandom(seed, dice)` separates the zone-motion seed from the dice seed. `dice: null` is today's behaviour; a server can issue per-attempt dice later.
- **Regression check for any change near scoring:** play 400 seeded games before and after by calling `release` / `resolve` directly with fixed positions, and compare every shot's tier and Heat. The rules extraction passed this with 400/400 identical.
- There is deliberately no client-side signature or checksum on results. It would be fake security.

## Analytics (keep it small)

- **Provider: Google Analytics 4**, off unless the deployed page has a measurement ID. Vercel env var `GA4_MEASUREMENT_ID` (or `"ga4"` in `site.json`) → `build.py` writes `<meta name="hc-ga4">` into `dist/index.html` only → `services/index.js` starts `ga4.js`. Changing the variable needs a redeploy. Dev never sends; test locally with `?ga4=G-…&analytics` on localhost.
- GA4 gives `page_view`, sessions, traffic source and retention itself. The game sends only the events in `GA_EVENTS`, as short ids and numbers. The page address it sees keeps only `utm_*` params; ad storage is denied, Google signals off.
- GA4 must never be able to break the game: script injected after `load`, every call wrapped, a throwing sink is skipped. Tested with the script blocked, `gtag` throwing, and no ID.

- Events are a **closed catalogue** in `js/services/analytics.js`. Only declared events exist and only declared, typed fields get through; there is no free-text type, so personal data can't slip in. Full list and rationale: `docs/ANALYTICS.md`.
- **Start from a design question, not a click.** No per-shot events: `game_completed` carries all 25 outcomes plus per-spot timing bias and Heat stats (`summarizeRun`, which replays the run record through `rules.js`). The owner asked for a funnel set for GA4 (Nov 2026): `daily_viewed/started/completed`, `daily_warmup_started`, `daily_warmup_to_official`, `replay_clicked`, `character_selected`, `dark_horse_progress/unlocked`. Don't add other button events.
- Track from `main.js` only, via `services.analytics.track(name, data)`. The engine never tracks.
- Debug with `?analytics` in the URL: every event prints, with a warning for dropped fields (this caught a missing field during development). `services.analytics.recent()` returns the last 100.
- Without a GA4 ID (and in LOCAL MODE) nothing is sent. Sinks are wired in `services/index.js`.

## Modifiers and Daily Challenges (the content system)

- **A modifier has two sides, kept apart.** RULES side: `tune(cfg)` and `plan(plan, cfg)`, plain data edits applied once in `rules.configFor` and replayed identically by a server. SHOW side: `on: { start, rack, shot, release, result, heat, end, frame, draw, dispose }` hooks that get events and an effects toolbox and cannot change an outcome. Field list: `js/engine/modifiers.js`. Lifecycle and toolbox: `js/engine/modrun.js`. Library and how-to-add: `js/content/modifiers.js`.
- **The shot plan** (`cfg.plan`, 25 entries: `spot, money, sweep, zone, perfect, drift, heat`) is how a modifier changes single shots: order of racks, where money balls are, per-shot speed and zone size. `Contest` and `replay` both read it through `rules.planOf / isMoney / sweepOf / windows(cfg, level, shot)`. Everything that shows money balls (rack drawing in `render.js`, held ball, HUD pips) reads the plan too; never assume the last ball of a rack is the money ball.
- **House rules are enforced in code** (`rules.checkConfig`, run by `configFor`): 25 shots, max score exactly 30, perfect the smallest band, a rack shot from one spot. On localhost every modifier and every legal pair is checked at boot (`checkLibrary`).
- `release` hooks are not told the outcome, so no modifier can reveal a result before the rim. `draw` hooks paint under the banners and the meter.
- **Combining:** `getModifier('a.b')` is two modifiers together (library order only). Not allowed if either is `solo` or their `touches` overlap. Pairs only.
- **Daily rotation:** `js/content/dailies.js`. `PINNED` days are fixed by hand; other days are a weighted pick by `rarity`, never the same twice running, about one day in eight a pair, and occasionally Classic (`modifierId: null`). Adding a modifier reshuffles unpinned future days.
- Try one with `?mod=<id>` on localhost (Quick Play, HUD shows "test").
- Refactor check: 400 seeded games identical before and after; 264 games across every modifier and pair verify by replay and an all-perfect game scores 30 in each.
- New in this pass: Slow Burn, Closing Speed, Money Rack, Reverse Run, Clutch Time, Rapid Fire, Lights Out. `GAME.rules` was not bumped for these (old modifiers' outcomes are unchanged), but `rulesHash` now includes the plan. It was bumped to **2** later for the meter tuning (see Shooting).

## Daily Distance (Nov 2026, Pass 1: mechanics and architecture)

The Daily answers "how far can you get today?". It replaced the 25-shot Daily. **Quick Play is untouched**: verified with 400 seeded games identical before and after (same tiers, Heat, scores, rulesHash `ae9c65f2`), and all 131 modifiers and pairs still pass `checkLibrary`.

- **It is a run format, not a new engine.** `rules.configForRun({ format, modifierId, seed })`: `'contest'` is the old `configFor`, `'distance'` is `rules.distanceConfig(seed)`. A distance config is a normal config with `racks = 19, ballsPerRack = 1` (one stage = one rack of one ball, shot from its own spot), `points` 1/1 (score = stages made), `suddenDeath: true`, and a shot plan whose entries carry the stage's difficulty. `Contest({ format: 'distance' })` plays it with the same code; `rules.runOver` ends the run at the first miss.
- **Difficulty is data** (`content/distance.js`): each stage reads `zone`, `perfect`, `sweep`, `drift`, `near`, `edge` off the `DIFFICULTY` curve by distance (a stage can override any of them). `near`/`edge` are per-shot chance-curve overrides added to the plan; `windows()` / `makeChance()` use them only when present, so contest outcomes and fingerprints are unchanged. The chance spectrum, perfect sliver, moving zone and "meter never reveals the result" all still apply.
- **Heat** still builds and shows, but `makeBonus`/`perfectBonus` are 0 in this format: distance alone sets difficulty. A miss ends the run anyway.
- **Stages:** 19, from LAYUP 4 ft to FULL COURT 88 ft (real court feet: arc 23.75, half court 41.75, far baseline 88.75). Simulated (σ = release error): σ 50 ms averages ~3 stages, σ 25 ms ~6, σ 15 ms makes half court ~1 in 3 and full court ~1 in 260. The owner's hands are the real test.
- **The seed** decides only cosmetic/controlled variation: which side of the court the walk goes up, each stage's angle (clamped so far stages stay between the sidelines), and each stage's zone centre. Difficulty is identical every day. Everyone on a date gets the same config (and rulesHash).
- **Camera:** `stageView` sets `dist`, `angle`, framing and a shrinking, higher hoop (`hoopScale` 0.86 at the rim down to 0.24, `hoopBack`); far stages stand wider so the small hoop isn't hidden by the shooter's head. `drawCourt` adds sidelines, half-court line/circle and (past 50 ft) the far key, arc and baseline.
- **Presentation pass (Nov 19, presentation only; verified identical outcomes: 600 seeded distance replays, every date's rulesHash, and the Quick Play 400-game hash all unchanged):**
  - Between stages the shooter **backpedals** (back to the camera, eyes on the hoop; one squash-turn after the reaction, none at the plant) while the court slides and the hoop shrinks. The camera pushes in during the reaction and eases out over the backpedal, so it reads as pulling back (`moveZ` in `drawScene`). Same 0.85 s move.
  - **Landmarks:** free throw, half court and full court are always square-on (`spread: 0`); the line under the shooter's feet glows gold (`mark`: `ft`, `arc`, `half`, `baseline`; drawn in `drawCourt` once the move has finished).
  - **Shot flavour** (`SHOT_TYPES`): ball arc height per type (layups flat, heaves higher with distance) and the clean-make call ("OFF THE GLASS", "NOTHING BUT NET", "FROM DOWNTOWN!", "FROM WHERE?!"). Heat calls still win when Hot / On Fire.
  - **Final stage:** gold banner, crowd up, gold HUD box, "FINAL SHOT · BEAT THE DAILY" over the meter. Making it runs `Contest.beatDaily()`: YOU BEAT THE DAILY! banner, flash, stars, coins, fire, and the finish beat held 0.9 s longer; the normal shot calls are suppressed so it isn't cluttered.
  - **HUD:** the hero is the distance of the shot you're taking (`DISTANCE 47 FT`, pops as you back up), `STAGE n/19 · LABEL` under it, one dot per stage.
  - **Official vs practice** is said on the setup card (pill + `TIP OFF · OFFICIAL` / `PRACTICE RUN`), the HUD tag (`★ OFFICIAL DAILY` gold / `PRACTICE · DOESN'T COUNT` blue), on the court before the first tap (`readyNote`), and on the results.
- **Results:** one function words every result, `distanceResult(stagesMade)` → `{ kicker, big, unit, line, headline, title }`: MADE IT TO / 52 FT; YOU REACHED / HALF COURT (stages with `reach`); MISSED THE / LAYUP; FULL COURT · 88 FT / YOU BEAT THE DAILY. Results, share text and card all use it. The results card is kicker, hero, standing line (`★ OFFICIAL RESULT`, `NEW PERSONAL BEST · WAS n FT`, `PRACTICE · OFFICIAL: …`, warm-up), a punchline title, the 7-day chips, the stage dots and four stats: Stage, Shots, Best, Streak. No coach and no Heat/perfect badges in this mode; the rank badge only on the official run. A result carries `format: 'distance'`, `stage` (stages made), `stages`, `distance` (feet of the last make), `completed`. The leaderboard ranks stages made and shows feet; boards are `distance:<date>` (simulated rivals use a decaying distribution). `history()` also returns `best` (best official feet kept on the device).
- **Old saves:** results from the 25-shot Daily stay in `save.daily` and still count for the streak and the day chips (shown as their old score). `myResult` only returns a distance result, so a day that had a 25-shot result can still get an official Daily Distance run (it then replaces the old result for that date).
- **Distance runs never count toward the Dark Horse** ("make 20 of 25") or `save.best`.
- Record: `format` is in the run record; `verifyRun` replays 1..19 shots and rejects a shot after the miss, a run that stops early, or a format mismatch (see `docs/DAILY_VALIDATION.md`). Analytics: see `docs/ANALYTICS.md` ("Daily Distance").
- Before going public: bump `GAME.rules` (the distance rules are new but `GAME.rules` is still 2), and pin or serve the schedule as before.

## The Daily arena (Grand Casino Arena, Nov 20 2026)

The **official** Daily is played in its own environment: a luxury casino ballroom (`casino` in `js/content/maps.js`). Practice, the warm-up and Quick Play use the normal maps. Presentation only: outcomes verified identical (distance replay hash, every date's rulesHash, Quick Play 400-game hash), and a distance run gives the same result in the arena as on any map.

- **Selection:** `startGame` in `main.js`: `daily && !practice ? DAILY_ARENA : d.map`. It is not in `MAPS`, so it never appears in the Quick Play picker or the daily map rotation; `getMap('casino')` still resolves it (results, share card, saved `mapId`).
- **Look:** dark room, warm pools of light. Cream marble columns with brass capitals, arches of burgundy velvet with sconce glow, a balcony of well-dressed guests in silhouette behind a brass railing, walnut panelling, four crystal chandeliers (slow sway, the odd crystal sparkle), a backlit brass "HEAT CHECK! DAILY" sign, a dark walnut floor with chandelier reflections. No slot machines, dice or neon.
- **Optional map fields the renderer reads** (other maps don't set them, so nothing else changed): `court` (line/key/circle colours and the centre-court `HEAT CHECK! / DAILY` logo, drawn flat on the floor in `drawCourt` via `centreLogo`), `light` (`drawArenaLight`: vignette away from the court, warm pools under shooter and hoop, a spotlight beam; deeper on the final stage; drawn under the hoop and shooter so they are never darkened), `intro` (seconds), `audio` (`{ enter, final, ambience }` sfx names).
- **Scenery reads `env`:** `env.dist` (live feet, also during moves), `env.final`, `env.lights` (0..1 during the entrance). The hall shrinks toward the court as you back away (`k`, up to 26%), so more columns and chandeliers come into view.
- **Sign placement:** in the clear band between the HUD (~140 css px, `L.s`) and the backboard; on screens with no band (landscape close-ups) it cross-fades into brass lettering on the balcony fascia.
- **Entrance:** `Contest.enterArena()` (called by `main.js` when `map.arena`): ~1.2 s dark room → TONIGHT'S MAIN EVENT / HEAT CHECK! / DAILY DISTANCE → lights up (`drawIntro`). Taps are ignored for the first 70% of it.
- **Final stage:** darker vignette, stronger spotlight, brighter sign and crowd rim light, `arenaFinal` sound.
- **Audio:** `sfx.arenaEnter` (house-lights boom, brass chord, applause), `arenaHalf` (crowd "ooh"), `arenaFinal` (low held note), `arenaJackpot` (beat it). **Room tone:** `startAmbience('casino')` / `setAmbienceLevel` / `stopAmbience` in `audio.js`: a looping crowd murmur (filtered noise with a slow swell) and an occasional glass clink, started by `enterArena` (map `audio.ambience`), louder with distance, hushed for the final shot, erupting on a full-court make, stopped in `Contest.dispose`. Every call is wrapped; no audio = silence, never an error.
- **Performance:** the static hall, lower wall + guests, sign and each chandelier are baked into offscreen canvases (`build`, at up to 1.25 px per world unit) when the layout changes; per frame it's a few images plus the floor, ~1 in 7 guests drawn live, and sparkles. Measured live at 2702×1364: steady 60 fps, same frame times as the gym. Don't measure canvas cost with repeated `getImageData` (it moves the canvas to the CPU and the numbers become meaningless).

## The Daily as the main event (Nov 20 2026)

Presentation only (distance replay hash and Quick Play 400-game hash unchanged). The flow: **menu card → pre-game card → arena entrance → run → result → practice / share → back tomorrow.**

- **Home:** the Daily button (`.btn-daily`) is a velvet-and-brass card above Quick Play: kicker (`TODAY'S CHALLENGE · #n` / `TODAY'S DAILY · ✓ COMPLETED`), title, `HOW FAR CAN YOU GET?` or today's result, streak + best (`history().best`), `NEXT DAILY IN …` once played (`untilTomorrow()`, midnight UTC), and a CTA (`ENTER THE DAILY` / `PRACTICE TODAY'S RUN`). Built in `goHome`. The home tagline no longer says "25 shots".
- **Pre-game:** the setup card for the Daily states the stakes as chips (`TODAY'S RUN`, `ONE MISS = DONE`, `RIM → FULL COURT`) with the button `ENTER THE ARENA`; practice gets a blue card and `PRACTICE TODAY'S RUN`. The setup background stays on the normal map so the arena is revealed by the entrance.
- **Entrance:** the existing `enterArena` (~1.2 s) now also has the camera settle in (`introZ` in `drawScene`) and the line `YOUR ONE OFFICIAL RUN · ONE MISS = DONE`.
- **Tension (all cosmetic):** the crowd gets louder with distance (`crowdMod`), a long make adds to `env.burst` (bigger cheer), half court gets a gold banner and `arenaHalf`, the arena vignette and spotlight tighten from the arc out to ~70 ft (`drawArenaLight`), and the HUD distance box goes gold at 42+ (`.far`) and glows at 60+ (`.absurd`).
- **Results (Daily):** hero distance with kicker (`MADE IT TO`, `NEW BEST`, `YOU REACHED`, `MISSED THE`, `FULL COURT · 88 FT`), the line `n SHOTS SURVIVED`, a pill that only claims a personal best when it is one (`history().bestBefore`; a first ever result says so instead), the 7-day chips with `🔥 n-DAY STREAK · BACK TOMORROW FOR n+1`, the stage dots. No stat grid, coach, rack or Heat stats. Buttons: `PRACTICE TODAY'S RUN`, `SHARE RESULT` / `LEADERBOARD`, `QUICK PLAY` / `MENU`. A practice run that goes farther says `PRACTICE · FARTHER THAN YOUR OFFICIAL …`.
- **Beat the Daily:** the results card turns gold (`.res-panel.beat`, a short glow), gold flecks and stars burst from the headline (`goldBurst()`, ~1.6 s, skipped with reduced motion) and `sfx.arenaJackpot` plays instead of the fanfare (brass arpeggio and cheering, no slot bells).
- **Officiality (QA-daily-retry, Dec 22):** the official run is saved at the **release** of the shot that ends it (`Contest.lockOfficial` → `decide` → `onDecided` → `lockDaily` in `main.js`), before the ball lands: pausing, quitting, browser back, reloading, closing the tab or a tab crash from then on can't buy a second official attempt (checked in desktop Chrome only; Safari, Firefox and phones are untested). It counts the already-judged shot through `rules.applyOutcome` / `runOver`; the live run, HUD and animation still learn the result at the rim, so **nothing in `lockDaily` may show on screen**. Quitting before a deciding release leaves the Daily available (owner's decision). Practice, warm-up and Quick Play are still handed over on landing. `daily_completed` / `daily_official` / `daily_full_court_made` belong to that release and go out once, normally 250 ms later (`SETTLE`; for a page that is hidden or left sooner, see below); `finishGame` waits on `app.lock.done`, then sends `game_completed`. Pause is refused during `finish`. **Two tabs:** official or practice is asked again at the end (`stillOfficial`), never read from the flag the run started with. If another tab's run is the one kept, this one plays on unchanged, but its results, `game_completed`, `game_abandoned` and `replay_clicked` say practice and it sends no Daily events. "New best" / "first result" use `history().playedBefore` (any earlier Daily), not `best > 0`. After midnight UTC on the results screen, share and leaderboard keep the run's own day (`resultsDay()`). A Daily button on a results or setup screen from before midnight says a new Daily has opened instead of starting it (`newDailyOpened`).
- **What the release-time save can't stop:** `localStorage` is written at once for the page, but Chrome puts it on disk a few seconds later. Killing the whole **browser** (force-quit, crash, power loss) soon after release can lose the result, and then the Daily is official again. It varies: lost in 4 of 10 kills made 0 to 6 s after release, none of 5 made at 10 s or later (Chrome 159 on macOS, Dec 22-23). Blocked storage, cleared site data or another browser do the same. Only a server can close this. Never write that a second attempt is impossible.
- **Two tabs released within milliseconds:** browser storage has no lock across tabs, so both can write as the first. One run is always kept. The 250 ms wait lets each tab that stays open see which, but it is a label, not a guarantee.
- **Leaving inside those 250 ms** (`lock.leave`, on `visibilitychange` hidden and on `pagehide`; a tab that closes itself may only get the first): the Daily events go out at once if today's official run was started only once on this device (`services.daily.contested`). If it was started more often, another tab may be racing this one, so the page doesn't guess: it reports when the wait ends if it is still alive, and otherwise never. A rare missing event is preferred to a false one. The result itself is always saved first and never depends on any of this.
- **Run ids decide which run is kept:** a stored result without one is never overwritten by another Daily Distance run, and a run that can't be proven to be the stored one (`stillOfficial`) is practice. A Daily Distance result still replaces an old 25-shot one.
- **When the browser refuses the save:** `checkSaved()` in `main.js` asks the device (`services.daily.saved(date)`), not the submit receipt, so a missing or late receipt is covered too. The player is told after the finish beat, or on Home if they left earlier, and the Daily card says NOT SAVED until the result can be read back from the device. `checkSavedNow()` retries every 2 s off the play screen and clears the warning by itself; a save that was only attempted never clears it. Never call either while the shot is still in the air: the answer gives the result away.
- **Old copies of the page:** the back/forward cache can restore a page with the memory it had when it was left. `refresh()` in `storage.js` folds the stored save in on a restored `pageshow`, in `begin()` and `submit()`, and before every `persist()`. Of two different runs for one date, the one already stored stands. Don't write the save any other way.
- **Test all of this:** `python3 serve.py 5199`, open `/tests/daily-lock.html` (never on 5173: it wipes the save; `?part=1/4` splits it, and it says which tests it didn't run). With the same server up, `python3 tests/two_tabs.py` checks real tabs: consent, collisions, races, leaving, closing (sections can be named, and it says which it didn't run). Real restores, tab crashes and browser kills can't be tested in its frame; `serve.py` sends `no-store`, which prevents a restore, so try those on a built copy.
- **Menu stays current:** every 30 s on the home screen the Daily card re-renders (`renderDailyCard`): the "NEXT DAILY IN" countdown ticks, and when midnight UTC passes the card becomes the new Daily.
- **Share:** text `🏀 HEAT CHECK! DAILY #n` / `📏 52 FT · 11 SHOTS[ · NEW BEST]` / squares / `🔥 n-DAY STREAK` / `Can you beat me? <link>`; full court `🏆 FULL COURT ✓` / `I beat today's challenge. Can you?`. The image is `renderDailyCard` in `share.js`: velvet, brass frame, event name, character in a pool of light, distance hero, shots survived, streak pill, the walk back in gold, `CAN YOU BEAT ME?`.
- **Analytics:** `daily_completed.newBest`; `share_clicked` gains `distance`, `newBest`, `completed` (GA4: `new_personal_best`, `daily_distance_reached`, `daily_full_court_made`). Verified each fires once (share_clicked once per open and once per copy/send, by design).

## Seasonal editions

**One switch:** `SEASON` in `js/season/season.js`: `'newyear'`, `'christmas'` or `'off'`. No end date: a season stays up until the owner says so. Code asks `NYE`, `XMAS`, or `SEASONAL` for either. Compare on localhost with `?season=newyear|christmas|off`. Looks, words and sound only: never rules, the Daily schedule, map ids, storage or analytics.

**To end a season:** set `SEASON = 'off'`; in `site.json` set `"icons": "site"`, `"title": "Heat Check! — 25 shots. No aiming. No excuses."`, `shareImage` path `site/share.png` with alt `Heat Check! A flaming basketball next to the game's logo.`; run `build.py`.

### New Year's 2027 (Dec 31 2026)

- Built hook for hook on the Christmas Edition, so with it off (or on Christmas) every scene is pixel-identical and outcome digests match.
- **Maps:** gym with the lights down (mirror balls, foil 2027), beach at midnight (the moon wears 2027 glasses), casino in black tie, and `rooftop` (same id) as the Ball Drop Rooftop: a basketball slides down a tower on a 27 s loop and the sign flips 2026 to 2027. Fireworks are only ever drawn behind the crowd and hoop.
- **Party gear** is per character in `GEAR` (`newyear.js`), drawn in head space like the Santa hats: the Knight's plume stuffed into a party hat, Tech Guy's 2027 glasses (pushed up, so his eyes and brows still show) and a clock stuck on 11:59, Himmy's star boppers, and the Dark Horse's party hat, worn far enough forward to be a unicorn's horn. Nobody mentions it.
- **The ball** is silver and midnight blue, never gold: gold is the money ball. The meter only gets frame trim, as at Christmas.
- **Music** (`auld.js`): Auld Lang Syne and Ode to Joy, both public domain, on the carols' sequencer. `dressPartySounds` follows the same rule as `dressSounds`.
- Icons: `python3 tools/make_site_images.py newyear`. `site/share-newyear.png` was rendered from the game's own drawing code.

### Christmas Edition (Dec 24 2026)

- Its flag is `XMAS`. With it off, scenes are pixel-identical to before (40 scenes checked).
- **Looks, words and sound only.** Rules, Daily schedule, map ids, storage and analytics are untouched; outcome digests are identical. The Midnight Rooftop (`rooftop`, same id) becomes the Christmas Rooftop; nothing was added to `MAPS`, because the Daily picks by position there.
- **Music and sounds** (`carols.js`): Jingle Bells, Deck the Halls and God Rest Ye Merry in a loop, melodies long out of copyright, synthesized like everything else. Same tempo, Heat tiers and filter as the usual music. Only use public-domain tunes. `dressSounds` layers bells on the usual effects, always after the original and never before the rim; it replaces only the end-of-game fanfares and the beat-the-Daily one, which hold the music back while they play.
- **Santa hats** are per character in `HATS` (`festive.js`), drawn inside the head's space in `drawCharacter`, so every view, portrait and share card has them. The Knight's replaces his plume. The tail falls away from the hoop, clear of the ball.
- **The meter's zone, marker and colours are unchanged**; only its frame has gold trim and holly at the ends. Snow is always drawn under the HUD, banners and meter.
- **Page title, link preview and app icons** are set in `site.json`, not by the switch. The Christmas icons are in `site/christmas/` (`python3 tools/make_site_images.py christmas`), chosen by `"icons"`; its share image is `site/share-christmas.png`. The Dark Horse is only a silhouette in the Christmas image, because he is a secret unlock.
- **To remove an edition:** delete its files, then every use found by searching for `XMAS` (or `NYE`). `auld.js` borrows `sequence`, `midi` and `hz` from `carols.js`.

## Results and sharing

- **Daily Distance shares** (`format: 'distance'`): `🏀 HEAT CHECK! DAILY #n` / `📏 52 FT` (or `📏 HALF COURT`, `🏆 BEAT THE DAILY · FULL COURT`, `🧱 MISSED THE LAYUP`) / one square per stage (🟧 made, ❌ the miss, ⬛ to go, 🏆 if beaten) / `🎯 11 SHOTS · 🔥 4-DAY STREAK` (streak from 2 days) / link. The card shows the kicker and hero, the punchline, peak Heat, and the walk back as dots from the rim to full court. The rest of this section is the Quick Play contest.
- **The shared result is a summary, never the shot sequence.** Five squares, one per rack, coloured cold to hot by points scored there (`RACK_SCALE` in `share.js`: ⬛ 0-1, 🟦 2, 🟨 3, 🟧 4, 🟥 5, 🔥 6). The same scale colours the ring round each rack's pips on the results screen and the discs on the image card, so players learn it by playing.
- Share text is four lines: title + score, the five squares, `⭐perfects 💰money/5 ⚡streak` + peak Heat as 🔥 (🧊 for none), then the public link (only once `url` is set in `site.json`).
- The image card (600×630, `renderShareCard`) shows the logo, the character reacting, score, result title, peak Heat, and the five racks as discs on a three-point arc around a hoop.
- **Share is offered after every game**, Quick Play included. After a daily practice run it still shares today's official result (`shareSubject()` in `main.js`).
- The results screen has a standing line (`#res-best`) revealed with the title: "NEW BEST! · WAS n", "YOUR BEST: n", "TIED YOUR BEST", "TODAY'S OFFICIAL RESULT", or "PRACTICE · OFFICIAL: n/30".
- **Release Coach** (`#res-coach`, under the stats): one tendency and one tip from `releaseProfile` in `analytics.js` (the same replay and timing error as `summarizeRun`: average error = early/late, scatter = consistency, steadiest spot). Early/late is only called when the average is clearly beyond the player's own scatter (`coachFor` in `main.js`; ~0.013 meter units ≈ 10 ms); ≥80% perfect releases always reads LOCKED IN; 3+ unreleased balls reads LET IT FLY. It never says where the perfect window is. Thresholds were calibrated by simulating players at σ 10–70 ms.
- **Unlock progress:** `save.bestMakes` (most makes in one game, any mode, migrated from saved dailies for older saves) drives the bar on the locked card ("🔒 n/20"), the blurb, and a results badge ("🔒 ??? n/20 MAKES") only when it improves.
- No social APIs, accounts or referral codes: copy text, or the browser's own share sheet for the image. Never put the simulated leaderboard rank on a share.

## Site metadata, install and offline

- **`site.json` is the single source** for the public address, name, description and colours. `build.py` writes them into the block between the `site:head` markers in `index.html` and into `manifest.webmanifest`. Never edit that block or the manifest by hand; edit `site.json` and run `python3 build.py` (it refreshes the source copies too, without an address).
- **Canonical address is www.** The bare domain 308s to it; never make the bare domain canonical.
- **Text pages:** `pages/<name>.html` (first line = title/description JSON comment) served at `/<name>`. Home screen footer `#home-links` links to them; never on play or setup. It sits on the sound button's line, out of the flow. The links are dead on `serve.py` (pages exist only in `dist/`). If game rules or data practices change, update `how-to-play` / `privacy` and `privacyUpdated` too.
- `site.json` extras: `analyticsOnByDefault` (country codes, see Privacy/consent), `contactEmail`, `privacyUpdated`, `oldHosts` (redirect to `url`), `adsensePublisherId` (empty = no `ads.txt`).
- **Headers are written once** in `headers()` in `build.py`, producing `vercel.json` and `_headers`.
- JS that needs the public address reads the page's canonical link (`siteUrl()` in `share.js`). There is no `GAME.url`.
- The page title comes from `site.json`; `main.js` no longer sets `document.title`.
- Icons, share image, manifest, `sw.js` live at **stable root paths** in `dist/` (not under `v-<build>/`), because other sites and home screens keep their addresses.
- **Offline (service worker):** exists only in `dist/`. The page registers it only when `build.py` has put `data-offline` on `<html>`, so development never has one. Page = network first, falling back to the cached copy; versioned code = cache first; everything else and all other origins untouched; old `heatcheck-*` caches are deleted on activate. `"offline": false` in `site.json` ships a `sw.js` that removes itself.
- It stays a normal web page: installing is optional and nothing depends on it.

## Ads (prepared, not installed)

- **No ad network, no third-party scripts.** `services.ads` is built by `createAds({ provider: null })`, so every call is a no-op and the layout is untouched. Full write-up: `docs/ADS.md`.
- The game asks for a **placement** by name: `ads.show('results' | 'menu' | 'between_games')`, `ads.hide(...)`, `ads.isAvailable(placement?)`. Sizes, pacing and whether anything shows live in `PLACEMENTS` in `ads.js`, never in `main.js`.
- Placements, in priority order: `results` (banner under the results card, outside it), `between_games` (full-screen break after "Play again", not before the third game, then at most every 3 games and 120 s), `menu` (banner at the foot of the home screen, skipped on screens under 640 px tall).
- **Never** on the play or setup screens, never inside the results card, never a sticky footer (it would sit under the meter). `between_games` is refused while a game is on screen.
- Banner calls are all in `placeAds()` in `main.js`, which `show(screen)` runs on every screen change. The service reserves the exact box before asking the provider, and adds `body.ad-results` / `body.ad-menu` for the CSS (the menu one lifts the sound button into the gap above the banner).
- `?ads=demo` draws placeholder boxes and a 2 s fake break to judge layout on any screen. No standard unit fits a 320 px wide phone, so nothing shows there.
- `ads.gameCompleted()` is called in `finishGame`; `ads.configure(...)` at boot hands over audio pause/resume and analytics.

## Service boundary (keep it intact)

- `main.js` talks to the outside world only through `services` from `js/services/index.js`. The engine talks to nothing: it gets a seed and a modifier and returns a result.
- **LOCAL MODE** (default, `GAME.api` empty) uses `local.js`. **PUBLIC MODE** (`GAME.api`, or `<meta name="hc-api">`) uses `http.js`. Switching changes no gameplay code; this was verified by playing a daily through the real UI against a fake API.
- `services.daily.today()` is sync and returns plain ids (`mapId`, `modifierId`); `main.js` resolves them with `getDaily()`. `begin()` decides whether a run is official; `submit()` records it. Don't read `save.daily`, `save.tries` or the player name directly from `main.js`.
- Ads go through `services.ads` only (see Ads below). They need a provider *and* the `ads` flag; with neither, nothing happens.
- Flags (`ads`, `leaderboard`, `share`) can be forced while developing with `?flags=ads,-share`. Never put anything that affects scoring behind a flag; that goes through `GAME.rules`.
- `GAME.id` (`heatcheck`) namespaces API paths and analytics, so other games can share the site and backend.
- To test PUBLIC MODE without a server: build `createHttpServices({ api, player, local, flags, fetchFn: fake })` in the page and assign its `daily` / `leaderboard` onto `services`.

## Production readiness (audit, Nov 2026)

Done, keep it this way:
- **Versioned deploys.** `build.py` puts all code under `v-<build>/`; `index.html` is the only uncached file. This stops a browser mixing old and new modules in production. The build id is on `<html data-build>` and attached to every telemetry event.
- **Storage is untrusted input.** `storage.js` rebuilds the save field by field on load (`sanitize`, `cleanResult`, `cleanName`), keeps 60 days of dailies, merges changes from other tabs and restored pages (`refresh()`, also run before every write), and `persist()` reports failure instead of throwing. Never read `localStorage` anywhere else.
- **Anything from storage or a server is escaped or coerced before `innerHTML`**: strings through `esc()`, numbers through `num()`.
- **The network may fail.** `finishGame` saves locally first, then gives the leaderboard 4 s; results always show. `openLeaderboard` shows a toast on failure.
- **Results are replayable.** Every result carries a run record that `rules.verifyRun` can replay (see Scoring rules above and `docs/DAILY_VALIDATION.md`). A server recomputes the score and never trusts the claim.
- **Stable anonymous player id** (`services.player.id`) and a daily `attempt` number, both sent with `daily.submit`, so a backend can dedupe players and stop quit-and-retry.
- **Pausing restarts the sweep** (`Contest.resume()`), so pause can't be used to inspect the marker.
- **Audio lifecycle:** `initAudio()` wakes any non-running context (iOS uses `interrupted`); `suspendAudio()` / `resumeAudio()` run on tab hide/show and are what an ad break should call. Audio failing to start is not fatal.
- **Canvas** sizes from its element (not the window) with a pixel cap of 2560×1440; `prefers-reduced-motion` turns off shake, camera punches and flashes; the camera only ever zooms in, so screen edges are never unpainted.
- **`window.__app` exists only on localhost or with `?debug`.**
- Buttons blur after a click so Space (shoot) can't re-press the last button.
- **Browser back button** (`syncBack` + `popstate` in `main.js`): one guard history entry while off the home screen. Back closes an open popup, goes setup/results → home, and during play opens the pause menu (never an instant quit, so a stray Android back gesture can't throw away a run). On home, back leaves the site. Forward does nothing.

Still open before a public launch (in priority order):
1. **Server-side daily and leaderboard.** Scores, the one-official-run rule and the date all live on the client until a backend exists. The client side is done: the contract is in `docs/API.md`, the validation model in `docs/DAILY_VALIDATION.md`, and the rules a server needs are in `js/engine/rules.js`. What's missing is the server itself.
2. **Web font.** The rounded look depends on "Arial Rounded MT Bold", which only Apple devices have. Windows and Android fall back to a plain system font. Ship one licensed woff2.
3. **Final art.** The address is set (www.gameheatcheck.com). Replace the placeholder icons and share image in `site/`; then check a link preview and "Add to Home Screen" on a real phone. The service worker has only been tested by running its handlers in a page (the preview pane cannot register one).
4. **Freeze the daily schedule.** Maps are still picked by position in `MAPS`, and the modifier rotation (`content/dailies.js`) reshuffles unpinned days when the library changes. Pin upcoming days in `PINNED` or serve the schedule. Reset `GAME.epoch` to launch day.
5. **Real-device pass on iOS Safari and Android Chrome** (never done): audio after the silent switch or a phone call, notch safe areas, address-bar resize, 120 Hz timing feel.
6. **Slow-motion advantage.** Frame time is capped at 50 ms, so a device under 20 fps gets a slower meter. Matters once scores are public.
7. **Content-Security-Policy header.** No inline scripts exist, but a few inline `style` attributes do.
8. **Privacy/consent: partly done.** **US: analytics on by default and never a question. Every other known country: nothing before ALLOW, asked on Home once per visit until answered. Unknown country: off, not asked. Global Privacy Control: off everywhere, even over a saved ALLOW.** (Owner's decision, Dec 2026; replaces "no banner".) The rule comes from `/region.json` (`js/services/region.js`), Vercel rewrites written by `region_rewrites()` in `build.py` from `analyticsOnByDefault` in `site.json`. Never guess the country from language or time zone, never store it, and never let the US default override a saved or deleted choice. `gtag.js` is created only once `consent.allowed()`; earlier events wait in memory in `services/index.js` and are dropped unless allowed. Privacy settings is on Home and at `/?privacy`. Try it with `?ga4=G-TEST000000&region=on|ask|unknown` on localhost. The stored choice is read before every event, so an opt-out in one tab, or before a back/forward restore, silences the others (`ga-disable-<id>` does the same for Google's own events); refused events are dropped, never sent later, and so are events still waiting in Google's or the API's queue. **The choice has its own key, `heatcheck.consent.v1`, written only by a click** (`saveChoice`) and by the one-time move from an older save (`migrate`). Never put it back in the game save: that is written whole, and a tab a few ms out of date silently undid opt-outs (QA-consent-collision). `heatcheck.consent.set` marks that a choice was stored once: marker without a choice = deleted = off until chosen again (`consent.lost`; the popup says so), neither = never chosen = the rule for the country. Never fall back to a remembered choice: memory may only turn analytics off. A damaged value, or storage that can't be read, means off. An ALLOW that can't be saved changes nothing. A TURN OFF that can't be saved still turns analytics off until that page is loaded again (`consent.unsaved`), whatever storage or another tab says, and the visitor is told it wasn't saved. Before ads: Google's Privacy & messaging CMP, reporting into `consent.setAds`. Headers: done (generated `vercel.json`).

## Known limitation

On wide (landscape) screens there is little floor between shooter and hoop. `lift` and the painted key help, and all five spots now read as distinct there, but the court is still flatter than in phone portrait. Going further means giving the floor more height in landscape, which requires moving the meter.

## How things connect (for whoever edits the engine)

- `computeLayout(W, H)` gives the base layout; `spotLayout(base, view)` places shooter, hoop and depth for a spot. `Contest.L` is the *current* spot layout and is what must be passed to `drawScene` (not the base layout).
- `Contest.view` is the live blend of two spots during a move (every numeric spot field, including `angle`, is interpolated); `setBase()` recomputes `L`.
- `Contest.turn()` gives the behind-view body twist; `updateHeld()` applies the same twist to the ball so hands and ball stay together.
- Phases: `ready → rackIntro → grab → meter → flight → settle → (move →) … → finish → done`.
- A shot is a list of parabolic segments built in `buildBall`; the result is applied in `resolve()` when the ball reaches the rim. Everything at the hoop end scales with `L.hoopScale`.
- Each `Contest` has a seeded RNG: one roll per shot, in order.
- `drawScene` order: camera (shake + punch-in) wraps the map, court, hoop, shooter, balls and particles; then the camera is restored and the screen-edge glow, flash, popups and meter are drawn steady on top.
- **Sound can never break the game:** every effect in `game.js` goes through `play(name, ...)`, which skips a missing or failing sound. `resolve()` always hands off to `settle` (try/finally), and a shot can't stay in flight longer than 3 s (watchdog). Keep it that way.
- The frame loop in `main.js` schedules the next frame first and wraps the body in try/catch, so one bad frame cannot freeze the game.

## Testing notes (learned the hard way)

- **After editing JS, load every touched module in the browser before anything else** (e.g. `await import('/js/engine/audio.js')` in a page on localhost). There is no Node here to syntax-check, and a single duplicate identifier or stray `return` stops the whole game from starting (blank scene, default button text). Twice in Nov 2026 a bad edit was only caught this way.

- **When the owner reports a freeze or glitch, read their tab's console first.** The frame loop logs caught errors as `[frame] …`, and sound failures as `[sfx] …`. Errors that go through `reportError` (`[frame]`, `[daily]`, `[leaderboard]`, `[boot]`, `[offline]`, `[config]`, `[window]`, `[promise]`) stop logging after the **first 10 per page load, counted together**, so if those look quiet, reload and reproduce before concluding nothing failed. `[sfx]` and `[modifier]` warnings are logged separately with `console.warn` and are not capped (a failing modifier hook is switched off after 3 failures). The On Fire freeze was diagnosed in one step that way.

- **Draw every frame when testing.** A crash once hid on the first frame after tap-to-start because the test stepped the game several times between draws. Step once, draw once.
- **Use the contest's layout** (`c.L`) when drawing in a test, or the test will pass while the live game is wrong.
- The owner often plays in the preview pane. **Do not reload their tab**; open a separate tab for testing. Restarting the preview server also reloads their tab, so only do it when needed and say so.
- Tests that finish a game through the UI write to `localStorage` (`heatcheck.v1`). Save and restore it.
- Use `serve.py`: it sends `Cache-Control: no-store` on every file. `Clear-Site-Data: "cache"` is sent only when the page is opened with `?clear` (e.g. `http://localhost:5173/?clear`): Chrome blocks the page until the clear finishes, which took ~30 s on every reload when it was sent always. Old cached copies once caused a new `game.js` to run against an old `audio.js` (freeze after On Fire), and later a stale `index.html` against a new `main.js` (missing results quote). Check `transferSize` in `performance.getEntriesByType('resource')`: 0 means the file came from cache.
- Changing `serve.py` itself needs a server restart (which reloads the owner's tab).
- When the preview pane is hidden, `requestAnimationFrame` is throttled; drive `contest.update(dt, ts)` manually instead of waiting for frames.
- To compare characters, draw a sheet: one row per character, one column per reaction moment, at the same `t`. That's how the hand-over-face poses and the look-alike reactions were found.
- To compare spots, render each one into its own offscreen canvas and tile them side by side; judging one spot at a time hides how similar they look.
- Performance: an offscreen test showed ~0.3 ms median draw at every Heat tier. Occasional slow frames appear equally at Normal with nothing on screen; they come from the hidden test tab, not the effects.
- Long test scripts time out at 45 s; run about three full games per call.
- To check transitions, film them: step the game in fixed increments (0.05–0.07 s) and tile the frames. That's how the replayed celebration at the end of the jog and the front→back pops were found.
- When forcing a scenario (e.g. "miss while On Fire"), hold the forced condition for the whole shot and assert the outcome actually happened. A harness once forced the miss for one frame, the shot went in, and the test "passed" without reaching the code it was meant to check.
- To test robustness, break things on purpose: remove a sound function or make one throw, then confirm all 25 shots still complete.
- Human timing cannot be simulated properly. Difficulty numbers from simulation are a guide; the owner's hands are the real test.

## Working with the owner

- Prefers changes made directly in the existing game, not rebuilds or plans.
- Gives short, concrete feedback after playing; expects the specific thing fixed and anything risky or unverified stated plainly.
- Wants original characters and art in the game's own cartoon style; reference images are mood, not something to copy.
