# Authoring game content

Campaign levels, power-ups and bosses are data in `src/data/`. You can add levels, arcs,
power-up variants, hazards, special-crystal layouts and bosses by editing JSON, or build a
level in the [in-browser editor](#level-editor). You only need code when you want a new
*kind* of behaviour.

| File | Contents |
|------|----------|
| `src/data/campaign.json` | Endless tuning and escalation plus campaign **arcs**, each with an ordered list of levels |
| `src/data/crystals.json` | Tuning and on-screen rule text for the [special crystal kinds](#special-crystals-crystalsjson) |
| `src/data/powerups.json` | Drop tuning, the default drop pool, and the power-up catalog |
| `src/data/bosses.json` | Boss encounters (see [BOSSES.md](BOSSES.md)) |
| `src/data/challenges.json` | The daily-challenge pool and its seed salt (see [Daily challenges](#daily-challenges-challengesjson)) |

## Validation (fail fast)

`src/modules/content/ContentRegistry.js` imports all five files, validates them together
with `validateContent()` (`src/modules/content/validateContent.js`), deep-freezes the result
and exposes indexed lookups. A bad file throws a `ContentValidationError` that lists **every**
problem with its path, for example:

```
Invalid game content (2 problems):
  - campaign.arcs[1].levels[1].hazards[0].lanes[1]: lane 7 is outside this level's 7 lanes
  - powerups.powerUps[4].activation: effect "rainbow_shot" requires activation "on_shoot", got "on_activate"
```

Every gameplay test imports the registry, so broken content fails `npm run test:ci`.
`npm run test:content` runs the validation suite alone, including the malformed-content cases.

Beyond types and ranges, the validator checks the following:

- Unknown fields are rejected, so a typo like `bossID` can't silently do nothing.
- Level ids run `1..N` in campaign order across arcs, because the HUD shows the id as the level number.
- `crystalHeight.min <= max`, and streak targets are whole numbers.
- Hazard lanes fall inside the level's lane count, `laneCount` fits the candidate lanes, `warningMs < intervalMs`, and `color_shift` only appears on levels with at least 2 colors.
- `bossId` and `triggerLevelId` agree in both directions.
- Every power-up id in `defaultPool`, `powerUpPool` and boss `rewards.powerUps` exists.
- A power-up's `activation` matches its effect kind, and timed effects have `durationMs`.
- Drop pools can roll every entry: at max combo the summed chances must stay ≤ 1.
- `spawnTable` and boss phase `crystals` name known kinds, a table fits on the board
  (at most `lanes × 2`), and `prism` / `void` only appear with at least 2 colors.

## Levels (`campaign.json`)

```jsonc
{
  "id": 7,                       // position in the campaign (1..N)
  "name": "Tremor Gallery",
  "lanes": 7,                    // 2–12
  "colorCount": 4,               // 1–5 (palette size)
  "crystalHeight": { "min": 25, "max": 55 },
  "growth": { "baseMultiplier": 0.95, "scoreDivisor": 800 },
  "objective": { "type": "survival", "target": 50 },   // score | survival (s) | streak | clearance (px)
  "description": "Survive 50 seconds of quakes",
  "bossId": "…",                 // optional — starts that boss when the level begins
  "hazards": [ … ],              // optional — see below
  "spawnTable": { "armored": 3 }, // optional — special crystals on the opening board
  "powerUpPool": ["rainbow", …]  // optional — ids that can drop here; default is powerups.json defaultPool
}
```

Arcs (`{ id, name, subtitle?, color?, levels }`) play back-to-back as one campaign. Every arc
after the first shows a banner when its first level begins.

## Lane hazards

Implemented in `src/modules/HazardController.js`. Lane picks use the seeded gameplay RNG, so
hazards are deterministic under replay.

| `kind` | Fields | Behaviour |
|--------|--------|-----------|
| `overgrowth` | `lanes`, `growthMultiplier` | Listed lanes grow N× as fast (values below 1 slow them). Shown as a tinted lane with crawling chevrons. |
| `tremor` | `intervalMs`, `warningMs`, `growth`, `laneCount`, `lanes?` | Every interval, telegraphs `laneCount` lanes for `warningMs`, then jolts their crystals by `growth` px. |
| `color_shift` | `intervalMs`, `warningMs`, `laneCount`, `lanes?` | Same cadence. It re-colors both crystals in each picked lane to a different color. |

`lanes` on tremor and color_shift limits the candidate lanes. Without it, any lane can be picked.

## Special crystals (`crystals.json`)

A crystal's `kind` is `normal` unless a `spawnTable`, a boss phase or Endless escalation
says otherwise. The rules live in `src/modules/CrystalKinds.js`; the numbers here tune them.

| Kind | Rule | Tuning |
|------|------|--------|
| `prism` | Needs both of its colors, in either order. The first hit lights a facet; repeating that color is a miss. It stays a prism. A rainbow spore does both at once. | `partialPoints` |
| `armored` | The first matching hit only cracks it; after `hits` cracks it is a normal crystal. A wrong color grows it and leaves the armor on. | `hits`, `partialPoints` |
| `splitter` | Matching it sprouts a new crystal of its color in each neighbouring lane within `radius`, on the same side, `childGrowth` px taller than the one it replaces (capped just under half the screen). It is then normal. | `childGrowth`, `radius` |
| `void` | Every color **except** its own shrinks it. Its own color feeds it by `growth` px and counts as a miss. A rainbow spore always shrinks it. | `growth` |

A lane holds one crystal per side, so a splitter's children replace the neighbours (and any
kind they had) rather than adding lanes. A partial hit (a crack or a first facet) scores
`partialPoints`, keeps the combo alive and does **not** damage a boss.

`name` labels the kind in floating text; `hint` is the rule line shown under the HUD while
that kind is on the board.

`spawnTable` is a count per kind, placed on random crystals as the level starts. Levels
without one draw no extra random numbers, so adding kinds didn't change earlier levels.

## Endless escalation (`campaign.json` → `endless.escalation`)

A new wave starts every `growth.scoreDivisor` points. `EndlessEscalation.js` derives each
wave from the run seed and wave number alone, so a seed always produces the same curve.
Wave 1 is calm.

| Block | Fields | Effect |
|-------|--------|--------|
| `tempo` | `rampPerWave`, `maxRamp`, `jitter` | Multiplies growth: a capped ramp plus a seeded ± wobble, on top of the score-based speed-up. |
| `kinds` | `firstWave`, `everyWaves`, `pool` | Unlocks the pool one kind at a time, in a seeded order. |
| `mutations` | `base`, `everyWaves`, `maxPerWave`, `maxAlive` | Specials placed as a wave starts. At `maxAlive`, an old one turns back to normal. |
| `hazards` | `firstWave`, `everyWaves`, `maxActive`, `pool` | Hazards join in a seeded order; past `maxActive` the oldest rotates out. |

Runs are ranked on the device in `SaveData.endlessLeaderboard` (top 10, with wave and seed).

## Power-ups (`powerups.json`)

```jsonc
{
  "id": "fault_quake",
  "name": "Fault Quake",
  "activation": "on_activate",   // on_shoot | on_pickup | on_activate — must match the effect kind
  "durationMs": null,            // required (> 0) for timed effects, null otherwise
  "rarity": 0.04,                // base drop chance once combo >= drops.minCombo
  "color": "#FF6B3D", "hudLabel": "QUAKE", "icon": "☄",
  "description": "…",
  "activateKey": "KeyE",         // on_activate only: keyboard binding
  "activateText": "FAULT QUAKE!",// on_activate only: floating text on use (required)
  "effect": { "kind": "lane_shockwave", "shrink": 55, "minHeight": 10, "radius": 1 }
}
```

| Effect `kind` | Activation | Params |
|---------------|-----------|--------|
| `rainbow_shot` | `on_shoot` | `charges`: shots granted per pickup |
| `growth_scale` | `on_pickup` (timed) | `scale`: 0 freezes growth, 0.4 = 40% speed. When several are active the strongest wins. |
| `lane_shockwave` | `on_activate` | `shrink` px, `minHeight`, `radius`: neighbouring lanes hit on each side |

Held items are used in catalog order, so put a new variant after the original if the original
should be spent first. `defaultPool` order and rarities feed the seeded drop roll. Changing
them changes every existing replay that uses the default pool, including the golden fixture.

## Daily challenges (`challenges.json`)

Each UTC day plays one challenge from `challenges`. `ChallengeDefinitions.js` picks it by
hashing the date (`YYYY-MM-DD`) with `salt`, and the day's gameplay seed is a second hash of the
same date. Every player gets the same challenge, crystals and spore colors on the same day.

```json
{
  "id": "slow_bloom",
  "name": "Slow Bloom",
  "description": "Gentle growth, but freezes are banned. Score 2000 to clear.",
  "lanes": 7,
  "colorCount": 5,
  "crystalHeight": { "min": 20, "max": 45 },
  "growth": { "baseMultiplier": 0.7, "scoreDivisor": 900 },
  "objective": { "type": "score", "target": 2000 },
  "bannedPowerUps": ["freeze", "temporal_drift"],
  "hazards": []
}
```

| Field | Notes |
|-------|-------|
| `lanes`, `colorCount`, `crystalHeight`, `growth` | Same rules as a campaign level. |
| `objective` | `score` or `survival` only. Reaching it marks the day **cleared**, and the run keeps going until the crystals close, so the score can climb. |
| `bannedPowerUps` | Optional. The drop pool is the whole power-up catalog minus these. Ban them all for a no-power-up day. |
| `hazards` | Optional. Any hazard kind, checked against the challenge's lanes and colors. |

The challenge runs as a single level (`challengeToLevel()`), so there is no daily-specific
gameplay code. Bosses are not allowed.

**Changing the pool:** adding, removing or reordering challenges changes which challenge
future (and past) dates pick. Changing `salt` reshuffles every date and every daily seed.
Committed daily replays pin `config.challengeId`, so they keep playing the challenge they
were recorded against. Editing a pinned challenge's numbers still changes its outcome, so
regenerate the golden fixture (see [REPLAY.md](REPLAY.md#daily-challenge-replays)).

## Level editor

A dev-mode route: run `npm run dev` and open `http://localhost:5173/?editor`, or add
`?dev&editor` to a built copy. Players never download it.

1. Start from a new level or a copy of a shipped one.
2. Edit lanes, colors, heights, growth, objective, boss, spawn table, hazards and drop pool,
   in the form or the JSON box. Problems are listed as you type, from the same
   `validateContent()` the game uses.
3. **Play-test** starts the level at once. The seed field pins the board and spore colors.
   Playtests never write stats, high scores or achievements.
4. **Export JSON** downloads the level. Paste it into an arc in `campaign.json`. A copy of a
   shipped level keeps that id (it replaces it); a new level takes the next free id.
5. **Export replay** downloads the last playtest as a `.ccreplay` with the level embedded and
   the score as `expect.finalScore`, for a regression fixture. Replays only reproduce at
   the window size they were recorded in, see
   [DETERMINISM.md](DETERMINISM.md#what-is-not-pinned-the-canvas-size). To gate on one, record
   it in a 1280×800 window and save it as `verification/fixtures/golden_level_<name>.ccreplay`.

The editor doesn't edit bosses, arcs or the Endless schedule. Edit those in the JSON files.

## Adding a new *kind*

For a crystal kind: add it to `CRYSTAL_KIND_SPECS` and `crystals.json`, implement its rule
in `CrystalKinds.js`, and draw it in `renderers/CrystalKindOverlay.js`.

For a power-up effect or hazard:


1. Add its field spec to `POWER_UP_EFFECT_KINDS` or `HAZARD_KINDS` in `validateContent.js`.
2. Implement it in `PowerUpManager.js` or `HazardController.js`, and extend the JSDoc in `types.js`.
3. Add valid and malformed cases to `test/content/validation.test.mjs` plus behaviour tests.

## Verification

- `npm run test:content`: validation of the shipped content and malformed fixtures.
- `test/game/crystalKinds.test.mjs`, `test/game/endless.test.mjs`, `test/save/endless.test.mjs`, `test/content/editor.test.mjs`: special crystals, escalation, leaderboard and editor model.
- `python3 verification/verify_level_replay.py`: golden replay of level 16 (every crystal kind plus boss crystals), part of `npm run verify:replay`. Regenerate with `generate_level_fixture.py`.
- `test/game/hazards.test.mjs`, `test/game/progression.test.mjs` and `test/powerups/variants.test.mjs`: runtime behaviour.
- `python3 verification/verify_arc2_content.py` (after `npm run build`): drives Arc II in the real game with the fixed-step clock and asserts on it. This check is not in the visual manifest.
