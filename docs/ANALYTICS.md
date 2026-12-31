# HEAT CHECK! — analytics events

A small, provider-agnostic event layer with **Google Analytics 4** as its provider. Events are shaped by a closed catalogue, optionally printed, and handed to a sink. When the deployed page carries a GA4 measurement ID, the sink forwards a mapped subset to GA4; without an ID, nothing is sent anywhere.

- Code: `js/services/analytics.js` (catalogue, shaping, run summary), `js/services/telemetry.js` (the sink seam), `js/services/ga4.js` (the GA4 adapter: the only file that knows about Google), `js/services/index.js` (wires the sink).
- Call site: `services.analytics.track(name, data)` from `main.js`. The engine never tracks anything.

## Google Analytics 4

### Turning it on (Vercel)

1. In Google Analytics, create a GA4 property with a **Web** data stream for `https://www.gameheatcheck.com`. Copy its measurement ID (`G-XXXXXXXXXX`).
2. In Vercel: **Project → Settings → Environment Variables**, add `GA4_MEASUREMENT_ID` = `G-XXXXXXXXXX` for **Production** (add Preview too only if preview deploys should count).
3. **Redeploy** (Deployments → ⋯ → Redeploy, or push a commit). The ID is read at build time, so changing the variable does nothing until the next build.

How it flows: Vercel runs `python3 build.py`, which reads `GA4_MEASUREMENT_ID` (or `"ga4"` in `site.json` if the variable is unset) and writes `<meta name="hc-ga4" content="G-…">` into `dist/index.html` only. `services/index.js` reads that tag and starts `ga4.js`. A malformed ID fails the build with a clear message, so the live site keeps the previous deploy. No ID means analytics off. The source `index.html` never gets the tag, so local development never sends anything.

To switch it off: delete the variable (and leave `"ga4"` empty) and redeploy.

### What GA4 gets

- **Automatically from GA4:** `page_view` (on load), `session_start`, `first_visit`, `user_engagement`, device category, browser, country, traffic source/medium/campaign (from the referrer and `utm_*` parameters), and the standard user, retention and cohort reports. The game does not build its own sessions or user ids.
- **From the game:** the events in the table below marked **GA4**, translated in `GA_EVENTS` (`ga4.js`) to snake_case parameters. Every one also carries `app_build`. Catalogue events not in `GA_EVENTS` (for example `game_loaded`, `daily_official`, `ad_shown`) are not sent to GA4.

Parameters by event, as GA4 receives them. This is `GA_EVENTS` in `ga4.js`; the tables under "Events" use the game's internal names (`how`, `via`, `nth`, `durS`, `maxHeat`), which GA4 never sees.

| Event | Parameters |
| --- | --- |
| `game_started` | `mode`, `run_type`, `format`, `character`, `map`, `modifier`, `daily_date`, `entry`, `game_number` |
| `game_completed` | the first seven of `game_started`, plus `score`, `makes`, `perfects`, `money_balls`, `heat_level_reached`, `best_streak`, `shots`, `duration_seconds`, `game_number`, `replay_number` |
| `game_abandoned` | the first seven of `game_started`, plus `shots`, `score`, `reason`, `game_number` |
| `daily_viewed` | `daily_date`, `daily_number`, `already_played` |
| `daily_started` | `daily_date`, `daily_number`, `character`, `map`, `format` |
| `daily_completed` | `daily_date`, `daily_number`, `score`, `makes`, `character`, `map`, `format`, `duration_seconds`, `daily_stage_reached`, `daily_distance_reached`, `daily_shots_survived`, `daily_full_court_made`, `perfects`, `new_personal_best` |
| `daily_abandoned` | `daily_date`, `daily_number`, `daily_stage_reached`, `daily_distance_reached`, `daily_shots_survived`, `reason` |
| `daily_full_court_made` | `daily_date`, `daily_number`, `character`, `perfects`, `duration_seconds`, `run_type` |
| `daily_warmup_started` | `daily_date`, `character`, `map` |
| `daily_warmup_to_official` | `daily_date`, `character`, `warmups` |
| `replay_clicked` | `previous_mode`, `previous_run_type`, `previous_score` |
| `share_clicked` | `mode`, `method`, `score`, `daily_number`, `daily_distance_reached`, `new_personal_best`, `daily_full_court_made` |
| `character_selected` | `character`, `mode` |
| `dark_horse_progress` | `milestone`, `unlocked`, `games_played` |
| `dark_horse_unlocked` | `games_played`, `makes` |
| `new_high_score` | `score`, `previous_best`, `games_played` |
| `leaderboard_viewed` | `daily_number`, `already_played` |
| `app_error` | `where` |

Values: `mode` `quick_play` / `daily` (a warm-up is `quick_play`). `run_type` `quick` / `official` / `practice` / `warmup`; on `daily_full_court_made` it is only `official` or `practice`, and a warm-up says `practice`. `format` `contest` / `distance`. `modifier` is `classic` when none, which is always the case in production. `daily_date` is on Daily and warm-up runs only. Booleans arrive as the text `true` / `false`.

### Custom definitions

GA4 records every parameter, but reports and the API only show the ones registered in **Admin → Custom definitions**. Registering is not retroactive: earlier events show `(not set)`. **Ours started filling on the evening of Dec 22, 2026 (US Eastern)**, inferred from the first export: nothing that needs one, such as Quick Play against practice, scores or Daily stages, can be read for earlier dates. These 22 are the ones to have, all **event-scoped**. The same list is `EXPECTED` in `tools/ga4_export.py`, whose `check` command compares it with what is really registered, and is repeated in the Growth Analyst's instructions; `tests/test_ga4_export.py` fails if the copies differ.

| # | Display name | Parameter | Kind |
| --- | --- | --- | --- |
| 1 | Run type | `run_type` | Dimension |
| 2 | Game format | `format` | Dimension |
| 3 | Game mode | `mode` | Dimension |
| 4 | Daily date | `daily_date` | Dimension |
| 5 | Daily stage reached | `daily_stage_reached` | Dimension |
| 6 | Daily full court made | `daily_full_court_made` | Dimension |
| 7 | New personal best | `new_personal_best` | Dimension |
| 8 | Daily already played | `already_played` | Dimension |
| 9 | Game entry | `entry` | Dimension |
| 10 | Game number in visit | `game_number` | Dimension |
| 11 | Abandon reason | `reason` | Dimension |
| 12 | Shots taken | `shots` | Dimension |
| 13 | Previous run type | `previous_run_type` | Dimension |
| 14 | App build | `app_build` | Dimension |
| 15 | Court map | `map` | Dimension |
| 16 | Heat level reached | `heat_level_reached` | Dimension |
| 17 | Dark Horse milestone | `milestone` | Dimension |
| 18 | Error location | `where` | Dimension |
| 19 | Daily distance reached | `daily_distance_reached` | Metric (feet) |
| 20 | Game score | `score` | Metric |
| 21 | Shots made | `makes` | Metric |
| 22 | Game duration | `duration_seconds` | Metric (seconds) |

- `character` and `method` fill GA4's own Character and Method dimensions. Register them only if those show `(not set)`.
- Not registered on purpose, because no decision needs them yet: `modifier` (always `classic`), `daily_number`, `daily_shots_survived`, `replay_number`, `previous_mode`, `unlocked`, `perfects`, `money_balls`, `best_streak`, `warmups`, `previous_score`, `previous_best`, `games_played`.

Recommended GA4 settings: **Admin → Data streams → Enhanced measurement**: turn off *Page changes based on browser history events* (the back-button guard uses `history.pushState`; it does not change the URL, but this keeps page views to real loads), and *Site search*, *Form interactions*, *Video engagement* (none apply).

### Privacy boundaries

- Sent: short ids (character, map, modifier, mode), integers (scores, counts, seconds), dates, booleans as `"true"`/`"false"`. Nothing typed by the player, no player name, no player id, no clipboard or share text, no shot-by-shot timing (the per-shot `shots` code and timing arrays stay out of GA4). The game save itself is never uploaded, but some values come from it, including `games_played`, `previous_best`, `milestone`, `unlocked`, `new_personal_best`, `already_played`, and the saved Daily result in `share_clicked`.
- The page address GA4 sees is origin + path + `utm_*` parameters only (`cleanLocation`): debug switches and every other query parameter are stripped. Cross-site referrers are already trimmed to their origin by the browser's default referrer policy (`strict-origin-when-cross-origin`, also sent as a header).
- `app_error` sends only *where* an error happened, never its message.
- Consent Mode: `ad_storage`, `ad_user_data` and `ad_personalization` are always **denied**; Google signals and ad personalisation are off. `analytics_storage` is granted, because Google's script is only created once analytics may run. As a second safety net, Google itself still denies analytics cookies in the EEA, UK and Switzerland to anyone who hasn't pressed ALLOW (`CONSENT_REGIONS`), in case our country lookup was wrong.
- **What applies where** (owner's decision, Dec 2026):

  | Visitor | Without a choice of their own |
  | --- | --- |
  | US (`analyticsOnByDefault` in `site.json`) | On. Never asked |
  | Any other known country | Off. Asked on Home, once per visit until answered. Google is not contacted and nothing is sent before ALLOW |
  | Unknown country, failed or late lookup | Off. Not asked, because they may be in the US |
  | Global Privacy Control on | Off everywhere, even over a saved ALLOW. Not asked |

  A saved choice counts in every country. **Privacy settings** on Home changes it.
- **How the country is known.** `/region.json` is a set of Vercel rewrites (`region_rewrites()` in `build.py`) on the `x-vercel-ip-country` header, which Vercel sets from the connection. The page gets a rule, never the country. It is asked at every load, when a page is restored, and when it comes back into view after an hour. Events that happen before the answer wait in memory, and are thrown away unless analytics turns out to be allowed. On a host without these rewrites the answer is a 404: **no analytics for anyone who hasn't pressed ALLOW**.
- **What this does to the numbers.** Since the release of Dec 23, 2026, outside the US only people who accept are counted. Compare countries, and dates before and after this change, with care.
- **An opt-out reaches pages that are already open.** The stored choice is read again before every event, and pages restored by the back button check on the way in. Refused events are dropped, and so are events still waiting to be sent (for Google's script to load, or for the next batch to the API), so allowing analytics later never sends the past. Google's own automatic events are stopped with its `ga-disable-<id>` switch. A page that loaded opted out stays off until its next load. If the browser can't save an ALLOW, nothing changes. If it can't save a TURN OFF, analytics is off anyway until that page is loaded again, waiting events are discarded, and the visitor is told it may need to be chosen again.
- **Where the choice lives.** `heatcheck.consent.v1` holds `granted` or `denied`, apart from the game save, so saving progress can't undo it. `heatcheck.consent.set` records that a choice was stored here once. What storage says is all that counts; the page's memory can only turn analytics off.

  | Stored | Analytics |
  | --- | --- |
  | Never chosen | The rule for the visitor's country |
  | Never chosen under this key, but an older save has a choice | Moved over once, then the save no longer holds it. If moving fails, an opt-out still counts and an ALLOW doesn't |
  | The choice is deleted but the marker is there | Off until the visitor chooses again |
  | A damaged value, or storage that can't be read | Off |

  Clearing all of the site's data removes the marker too. That browser then looks like a new visitor, and the rule for the country applies.
- **Visitors whose browser blocks storage are not measured.** Their choice can't be read, so analytics stays off.

### Visitors from shares

Shared text links carry `utm_source=share&utm_medium=social` and `utm_campaign=daily` or `quick` (`siteLink` in `share.js`). In GA4 they show up under session campaign. The tags are the same for everyone, so they count visitors from shares but never identify who shared. The address drawn on the image card stays clean; someone who types it in from there arrives untagged.

### If GA4 is unavailable

`gtag.js` is injected after the page's `load` event, so it never delays first paint or game start. Events queue in `window.dataLayer` until it arrives. If it is blocked (ad blocker, network), the queue just sits there. Every call is wrapped so a failure is swallowed, and a sink that throws is skipped. Tested: games complete normally with `gtag.js` blocked, with `gtag` throwing on every call, and with no ID at all.

### Testing

- **Locally, no Google:** add `?analytics` to the URL. Each catalogue event prints as `[analytics] …` with a warning for any dropped field, and `services.analytics.recent()` returns the last 100.
- **As a visitor from somewhere:** on localhost only, add `&region=on` (US), `&region=ask` (elsewhere) or `&region=unknown`. Without it a local page has no region, so `?ga4=` alone sends nothing until you press ALLOW.
- **Locally, through GA4:** on localhost only, `?ga4=G-XXXXXXXXXX&analytics` starts GA4 with that ID. GA4-bound events also print as `[ga4] …`, `debug_mode` is on, so they appear in GA4 **Admin → DebugView**. Use a test property, not production. `window.dataLayer` shows exactly what was handed to Google.
- **Built site:** `GA4_MEASUREMENT_ID=G-XXXXXXXXXX python3 build.py`, then serve `dist/`; `dist/index.html` should contain `<meta name="hc-ga4">`.
- **Production:** after the redeploy, view source on the live page and look for `<meta name="hc-ga4" content="G-…">`. Open the game in a browser without an ad blocker, play one game, then check GA4 **Reports → Realtime** (events appear within a minute or so) or **DebugView** with `?analytics` added (which turns on `debug_mode`). In devtools, Network: requests to `google-analytics.com/g/collect` carry `en=game_completed` etc. Standard reports take 24–48 hours to fill.

## See events while developing

Add `?analytics` to the URL, or run `localStorage.setItem('hc.analytics', '1')` once. Each event prints to the console, with a warning for any field that was dropped. `services.analytics.recent()` returns the last 100.

## Reading GA4 data (private exports)

`tools/ga4_export.py` saves a fixed set of reports to `~/heatcheck-private/exports/<UTC date>_<time>/`: one CSV per report and a `manifest.json` with the periods, the property's time zone, data-quality warnings, skipped reports and the registered custom definitions. The Growth Analyst reads those files and has no connection to Google. The owner starts every export; nothing is scheduled. **This repository is public: exports, reports, the property ID and the key never go in it.**

Run commands from the project folder as `/usr/bin/python3 -I tools/ga4_export.py <command>`:

| Command | What it does |
| --- | --- |
| `setup --property <number>` | Creates the private folders and saves the numeric property ID |
| `import-key <file>` | Moves a service-account key file into the Keychain, reads it back to check, then deletes the file. Own Terminal only |
| `plan` | Prints every request. No key, no network |
| `check` | Compares the registered custom definitions with the list above |
| `export [--days 28] [--end YYYY-MM-DD]` | Saves the reports: the last 28 days and the 28 before, ending two days ago because GA4 takes up to 48 hours |
| `status`, `remove-key` | What is set up; delete the key from the Keychain |

- **Access:** a service account with **Viewer** on this one GA4 property and **no** Google Cloud roles. Only the Google Analytics Data API is enabled. Tokens ask for `analytics.readonly`.
- **Key:** in the login Keychain as `heatcheck-ga4-reader`, with no trusted applications, so macOS asks at every use. Click **Allow**, never **Always Allow**: that would let any program on the Mac read it silently. If it happens, run `remove-key`, delete the key in Google Cloud and import a new one.
- **Old address:** heat-check-omega.vercel.app is only in the `hosts` report. Until Dec 24, 2026, 06:04 UTC (1:04 am US Eastern) its home page served the game, with its own saves, instead of redirecting. After that its players count on www, where they look new.
- **Limits:** averages only for scores (no median). Retention is by first visit, not first game. Playing the Daily on several dates can't be counted here; that needs a GA4 Exploration or BigQuery.
- **Tests:** `/usr/bin/python3 -I tests/test_ga4_export.py` (made-up keys, temporary keychain, no network).

## Design rules

1. **Start from a question, not a click.** An event exists because it answers something about the game's design. Selecting a character is not an event; *playing a game with* that character is.
2. **Few, dense events.** A full session is about a dozen events. There are no per-shot events: `game_completed` carries all 25 outcomes and their timing in about 400 bytes.
3. **A closed catalogue.** Only events in `EVENTS` exist. Only their declared fields get through, each forced to a declared type (`id`, `int`, `bool`, `ints`, `code`). There is no free-text type.
4. **No personal information.** No names, no player-typed text, no precise location, no device fingerprinting. The catalogue makes this structural: an undeclared field such as `email` is dropped before the event leaves `track()`.

## Events

Every event also carries: `game`, `build`, `session` (random per page load, never stored), `seq` (order within the visit) and `at` (seconds since load). These stay in the catalogue; GA4 gets `app_build` only and uses its own session and user handling.

`game_started`, `game_completed` and `game_abandoned` also carry `date` (daily and warm-up) and `warmup` (true for a warm-up game).

Sent to GA4: `game_started`, `game_completed`, `game_abandoned`, `daily_viewed`, `daily_started`, `daily_completed`, `daily_abandoned`, `daily_full_court_made`, `daily_warmup_started`, `daily_warmup_to_official`, `replay_clicked`, `share_clicked`, `character_selected`, `dark_horse_progress`, `dark_horse_unlocked`, `new_high_score`, `leaderboard_viewed`, and `error` (as `app_error`). GA4's `game_completed` gets the totals (`score`, `makes`, `perfects`, `money_balls`, `heat_level_reached`, `best_streak`, `shots` = shots taken, `duration_seconds`, `game_number`, `replay_number` = games before this one in the visit), not the run summary.

| Event | When | Fields | Answers |
| --- | --- | --- | --- |
| `game_loaded` | Page ready | `w`, `h`, `dpr`, `touch`, `returning`, `games`, `loadMs`, `reducedMotion`, `muted`, `standalone` | Who arrives, on what, how fast it loads, how many come back |
| `game_started` | A game begins | `mode` (`quick`/`daily`), `practice`, `character`, `map`, `modifier`, `daily`, `nth`, `via` (`setup`/`again`/`warmup`) | What people choose; games per visit; how often "Play again" is used |
| `game_completed` | The finish beat after the last shot is over (25th shot, or the end of a distance run). Not sent if the player leaves before that | The fields above, plus `score`, `makes`, `perfects`, `money`, `maxHeat`, `streak`, and the run summary below | Difficulty, timing habits, Heat, problem spots |
| `game_abandoned` | Quit from pause, or page closed mid-game. Not sent once a run is decided, in any mode (see below) | `mode`, `practice`, `character`, `map`, `modifier`, `daily`, `nth`, `shot`, `score`, `shots`, `how` (`quit`/`left`) | Where people give up |
| `daily_official` | Official daily result recorded | `daily`, `modifier`, `score`, `attempt`, `accepted`, `pending`, `rank`, `total` | Daily participation; which modifiers score high or low |
| `leaderboard_viewed` | Leaderboard opened | `daily`, `played` | Interest in the board, before or after playing |
| `share_clicked` | Share card opened, text copied, or image shared | `mode`, `daily` (daily only), `score`, `how` (`open`/`copy`/`image`) | Share rate, and which scores get shared |
| `daily_viewed` | Daily setup screen opened | `daily`, `date`, `modifier`, `played` | How many look at the Daily vs. play it |
| `daily_started` | The **official** daily run begins (practice re-runs are `game_started` with `practice: true`) | `daily`, `date`, `character`, `map`, `format` | Daily participation |
| `daily_completed` | The official Daily Distance run is decided: the release of the shot that ends it (so `durS` stops there, about 1 s before the ball has landed and settled) | `daily`, `date`, `score`, `makes`, `character`, `map`, `durS`, `format`, `stage`, `distance`, `survived`, `completed`, `perfects`, `newBest` | How far players get. GA4 params `daily_stage_reached`, `daily_distance_reached`, `daily_shots_survived`, `daily_full_court_made` |
| `daily_abandoned` | The official Daily Distance run was quit or the page left before the shot that ends it was released | `daily`, `date`, `stage`, `distance`, `survived`, `how` | Where official runs are given up |
| `daily_full_court_made` | A Daily Distance run beat the final full-court stage (official, practice or warm-up; `official` says which) | `daily`, `date`, `character`, `perfects`, `durS`, `official` | Checks the top of the difficulty curve: should be very rare |
| `daily_warmup_started` | A warm-up game starts (WARM UP or WARM UP AGAIN) | `date`, `character`, `map` | Warm-up uptake |
| `daily_warmup_to_official` | The official daily starts after at least one warm-up **in the same visit** | `date`, `character`, `warmups` | Does the warm-up convert into an official run? |
| `replay_clicked` | Play again / Run it back / Warm up again on the results screen | `mode`, `practice`, `warmup`, `score` (of the game just played) | Replay rate, and whether bad or good games get replayed |
| `character_selected` | A different (unlocked) hooper tapped on setup | `character`, `mode` | Picking vs. playing: compare with `game_started.character` |
| `dark_horse_progress` | Best single-game makes first crosses 5 / 10 / 15 / 20 while the Dark Horse is locked | `milestone`, `unlocked` (true at 20), `games` | How far players get toward the unlock, and how fast |
| `dark_horse_unlocked` | The unlock itself | `games`, `makes` | Same as `character_unlocked`, named for the GA4 reports |
| `new_high_score` | Quick Play best beaten (not the first game) | `score`, `previous`, `games` | How fast players improve |
| `character_unlocked` | The 20-make unlock | `character`, `games` | Whether the unlock bar is too low or too high |
| `ad_shown` | An ad actually appeared (never fires today: there is no ad provider) | `placement`, `kind` (`banner`/`interstitial`), `w`, `h` | Whether ads shorten visits, compared with `nth` and `game_abandoned` |
| `error` | A caught error | `where`, `message` | What breaks in the field |

**Leaving an official Daily after its deciding release** (from the QA-daily-retry fix, Dec 2026; note the deploy date). The run is over at that release, so `daily_completed` and `daily_official` are sent then (normally after a 250 ms wait; see "Two tabs" for a page that is hidden or left sooner). If the player quits, reloads or closes before the results, neither `game_completed` nor `game_abandoned` / `daily_abandoned` follows: that `game_started` has no matching end event. Count official runs with `daily_completed`, not `game_completed`. Before the fix such a run sent both abandon events and no `daily_completed`, and could be played again. Official Daily durations (`durS` in `daily_completed`, `daily_full_court_made` and `game_completed`) stop at the release, about 1 s shorter than before; practice, warm-up and Quick Play still count to the landing.

The same silence applies to the other modes, later: a practice, warm-up or Quick Play run left during its finish beat, after the last ball has landed, sends no end event either.

**Leaving mid-run and coming back.** If the page is left before the deciding release and the browser later restores it (back button), the run is still there, paused, and can be finished. One official run then sends, in order: `game_started`, `daily_started`, `game_abandoned`, `daily_abandoned` (`how: left`), then `daily_completed`, `daily_official`, `game_completed`. The abandon can't be taken back, so abandons are slightly overcounted. An abandon is sent at most once per run, and `daily_completed` still means one finished official run.

**Two tabs.** `practice` says what a run turned out to be, not what it was when it started. If another tab finishes the day's official run first, the slower run sends `game_started` and `daily_started` as official, then `game_completed` (or `game_abandoned`) with `practice: true` and no `daily_completed`, `daily_official` or `daily_abandoned`. Tabs released within milliseconds of each other are told apart 250 ms later. That is best effort, because browser storage has no lock across tabs.

A page hidden or left inside those 250 ms sends its Daily events at once if the day's official run was started only once on that device. If it was started more than once (a second tab, or a player who quit before release and started again), it can't know which run was kept, so it says nothing unless it is still alive when the wait ends.

**Known limits, until a server decides attempts:**
- **Count players by `daily_date`, not events.** For participation, use users with a `daily_completed` per `daily_date`. Raw `daily_completed` counts can be slightly high or low.
- **A rare simultaneous release can leave inconsistent sequences:** two `daily_completed` for one browser and date, or none.
- **One run can send `daily_completed` and later `game_completed` with `practice: true`,** if the page was leaving during a race, or the kept result changed after the report. The stored result, not the first event, says which run counted.
- **Delivery is best effort.** A closing page may never hear that it is closing. `daily_completed` can be missing for a result that is safely on the device.
- Deciding attempts on the server is the complete solution.

### The run summary (`game_completed`)

Built by `summarizeRun()` from the run record, by replaying it through the game's own rules, so it reports exactly what the game judged.

| Field | Example | Meaning |
| --- | --- | --- |
| `shots` | `ggppPppgpGgommMpgppPmpggP` | One letter per shot: `p` perfect, `g` good, `o` rattle-in, `m` miss. A capital is a money ball. |
| `rack` | `[6,6,2,6,5]` | Points at each of the five spots |
| `bias` | `[9,9,62,6,13]` | Per spot: average release error in thousandths of the meter. Negative is early, positive is late. |
| `spread` | `[9,9,62,6,13]` | Per spot: average size of the error, ignoring direction (consistency) |
| `atHeat` | `[9,5,3,8]` | Shots taken at each Heat level: Normal, Heating Up, Hot, On Fire |
| `madeAtHeat` | `[7,5,3,6]` | Makes at each Heat level |
| `fireAt` | `6` | Shot number that first reached On Fire; `0` if never |
| `late` | `1` | Shots that ran off the end of the meter unreleased (left out of `bias` and `spread`) |
| `durS`, `pauses` | `56`, `0` | Length of the game in seconds; pause count |

What these are for:

- **`bias` by spot** shows whether a spot's zone is mistuned or players systematically jump early or late there. A consistent `+60` at the top of the key means that zone sits too early.
- **`spread`** separates "this spot is hard to read" from "this spot is placed wrong".
- **`atHeat` versus `madeAtHeat`** shows whether Heat actually helps, and how long players stay hot.
- **`fireAt`** and `maxHeat` show how rare On Fire is, the main tension knob since a miss resets Heat.
- **`shots`** allows any question not anticipated here: streak lengths, money-ball conversion, first-shot nerves, late-game fatigue.

## Deliberately not tracked

| Suggested event | Why not |
| --- | --- |
| `shot_taken`, `shot_result`, `perfect_shot`, `money_ball_made` | 50+ events per game. All of it is in `game_completed.shots`, and in `game_abandoned.shots` for unfinished games. |
| `heat_level_reached` | `fireAt`, `maxHeat` and `atHeat` cover it. |
| `rack_completed` | `rack` gives every spot's score in one field. |
| `map_selected` | What was actually played is on `game_started.map`. (`character_selected` was added for the GA4 funnel.) |
| `modifier_selected` | Players never choose a modifier: the Daily sets it. It is on every game event as `modifier`. |
| `session_started`, custom `page_view` | GA4 sends `session_start` and `page_view` itself. |
| `quick_play_started` | `game_started` with `mode`. (`daily_started` / `daily_completed` exist for the official run only.) |
| Pause, mute, menu buttons | No design decision depends on them. `pauses` and `muted` are already carried as fields. |

## Sinks

`js/services/index.js` builds the sink list: GA4 (when the page has an ID) and, in PUBLIC MODE, the built-in HTTP sink that batches events to `POST /events` (see `API.md`). Each event goes to every sink; one that throws is skipped. Another provider is one more adapter like `ga4.js` added to that list. The game code does not change either way. The player's anonymous id is deliberately *not* in event payloads, and GA4 never gets it.

## Adding an event

1. Write down the question it answers. If you can't, don't add it.
2. Add it to `EVENTS` with its fields and types.
3. Call `track()` at the moment it happens, in `main.js`.
4. Load with `?analytics` and check the console for dropped-field warnings.
5. Add it to the table above.
6. To send it to GA4, add a line to `GA_EVENTS` in `ga4.js` (GA4 names: ≤ 40 characters, snake_case; ≤ 25 parameters, short values).

## Daily Distance (Nov 2026)

The Daily is now Daily Distance (`js/content/distance.js`). How far a run got is three numbers carried on its end event, never one event per stage:
`stage` (the stage the run ended on, 1-based: the missed one, or the last if beaten), `distance` (feet of the last stage made, 0 = missed the layup) and `survived` (shots made).
`game_started` / `game_completed` / `game_abandoned` carry `format` (`contest` = Quick Play, `distance` = Daily or its warm-up). In a distance run, `game_completed.rack`, `bias` and `spread` have one entry per stage instead of per rack.
