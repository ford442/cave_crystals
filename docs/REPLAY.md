# Replay format (`.ccreplay`)

Crystal Cave records compact gameplay event logs for deterministic session reproduction, regression testing, and shareable daily-challenge runs.

## File extension and MIME type

- Extension: `.ccreplay`
- MIME: `application/vnd.cave-crystals-replay+json`

## Schema (version 3)

```json
{
  "version": 2,
  "seed": 12345,
  "recordedAt": "2026-07-22T08:00:00.000Z",
  "config": {
    "gameMode": "campaign",
    "graphics": "high",
    "levelIndex": 0
  },
  "events": [
    { "t": 0, "type": "start" },
    { "t": 120, "type": "aim", "lane": 3 },
    { "t": 145, "type": "fire" },
    { "t": 890, "type": "milestone", "kind": "match", "lane": 3, "score": 150 }
  ],
  "expect": {
    "finalScore": 420,
    "tolerance": 0
  }
}
```

### Top-level fields

| Field | Required | Description |
|-------|----------|-------------|
| `version` | yes | Integer schema version. The recorder writes `3`; `1`, `2` and `3` load. |
| `seed` | yes | `u32` gameplay seed applied at session start. |
| `recordedAt` | no | ISO-8601 timestamp when the file was exported. |
| `config` | yes | Settings that affect Tier-1 gameplay outcomes (see below). |
| `events` | yes | Ordered list of timestamped events (sorted by `t` on load). |
| `expect` | no | Golden values for CI verification. |

### `config`

| Field | Description |
|-------|-------------|
| `gameMode` | `"campaign"`, `"endless"` or `"daily"` |
| `graphics` | Quality preset: `"minimal"`, `"low"`, `"medium"`, `"high"`, or `"auto"` |
| `levelIndex` | Campaign level index at recording start (`0` = first level; always `0` for daily) |
| `dailyKey` | Daily only, required: UTC date `YYYY-MM-DD` of the challenge. |
| `challengeId` | Daily only, required: id of the challenge in `src/data/challenges.json` that was played. |
| `level` | Optional (v3). A whole level definition that isn't in the campaign, written by the [level editor](CONTENT.md#level-editor). `levelIndex` is ignored. It is validated like shipped content before playback starts. |

Levels in the editor simulate in fixed 16 ms steps, live and in playback, so a hand-played
export reproduces exactly. Normal live play uses the display's frame time, so a replay
recorded from it (Ctrl+Shift+R) can drift from its live score.

Endless runs recorded before the escalation curve existed can diverge past wave 1.

Playback forces these settings, skips the tutorial, and blocks live pointer/keyboard input.

### Event timestamps (`t`)

Milliseconds on the **game clock**: accumulated simulation time while `active && !paused`. Pause time is excluded.

An input stamped `t` happened *between* frames: after the frame that advanced the clock to `t`
simulated, and before the next one. Playback therefore dispatches an event at the start of the
first frame whose clock is **past** `t`, before that frame simulates
(`ReplayPlayer.applyEvents`). Before this was fixed, playback dispatched each input one frame
early, and a recorded run did not reproduce its own score.

### Input events (drive playback)

| `type` | Fields | Description |
|--------|--------|-------------|
| `start` | — | Session boundary marker at `t: 0`. |
| `aim` | `lane` | Set launcher to absolute lane index. |
| `fire` | — | Fire spore at current lane. |
| `powerUp` | — | Activate held power-up (`KeyE` equivalent). |
| `pause` | — | Toggle pause on. |
| `resume` | — | Resume from pause. |

When multiple events share a timestamp, ordering is: `start` → `aim` → `fire` → `powerUp` → `pause` → `resume` → `milestone`.

### Milestone events (verification only)

| `type` | Fields | Description |
|--------|--------|-------------|
| `milestone` | `kind`, optional `lane`, `score`, `colorIdx` | Recorded during live play for anti-cheat checks. **Not replayed** into simulation. |

Kinds: `match`, `score`, `levelComplete`, `dailyCleared`.

## Recording (dev)

During an active session in dev mode (`import.meta.env.DEV` or `?dev=1`):

- **Ctrl+Shift+R** — download `session.ccreplay` with current events and `expect.finalScore`.

Recording hooks live at gameplay choke points (`setTargetLane`, `shootSpore`, `activateHeldPowerUp`) so pointer and keyboard paths are normalized.

## Playback

### URL hook

```
index.html?replay=fixtures/golden_campaign_l1.ccreplay
```

Press **Start** to load and play the queued replay.

### Programmatic API

```js
const g = window.game;
g.replay.player.load(replayJson);
g.replay.player.start(g);           // real-time via rAF
g.replay.player.runToCompletion(g); // fixed 16 ms steps (tests)
```

### Playwright regression

See [`verification/verify_replay.py`](../verification/verify_replay.py) and the golden fixture at [`verification/fixtures/golden_campaign_l1.ccreplay`](../verification/fixtures/golden_campaign_l1.ccreplay).

```bash
npm run build
python3 verification/verify_replay.py
```

## Daily challenge replays

A daily run records `config.gameMode: "daily"` with `dailyKey`, `challengeId` and the day's
seed. Playback resolves the challenge by `challengeId` rather than re-picking it from the pool,
so the replay stays valid if the pool changes later. It also never writes a personal best.

- **Export:** after a daily run, the game-over screen's **EXPORT REPLAY** button downloads
  `cave-crystals-daily-YYYY-MM-DD.ccreplay` with `expect.finalScore` set to the run's score.
  It works in production builds; no dev flag is needed.
- **Golden fixture:** `verification/fixtures/golden_daily_2026-12-08.ccreplay`, checked by
  `verification/verify_daily_replay.py`. The check plays it twice, the second time with a
  differently seeded `Math.random`, and requires exactly `expect.finalScore` at game over.
  `npm run verify:replay` runs both goldens, and CI blocks on it (`smoke` job).
- **Regenerate** after an intentional daily-gameplay change:

  ```bash
  npm run build
  python3 verification/generate_daily_fixture.py   # optional YYYY-MM-DD argument
  ```

  A bot plays the day live while recording, the recording is replayed in a fresh page, and
  the fixture is written only if the live and replayed scores match.

## Golden level replay

`verification/fixtures/golden_level_16.ccreplay` clears the Arc III finale and exercises every
special crystal kind. `verify_level_replay.py` requires the exact score, and the same kind
events and winning board under a different `Math.random`. After an intentional change:

```bash
npm run build
python3 verification/generate_level_fixture.py
```

## Determinism

Only **Tier-1** gameplay RNG is seeded from `seed`. Visual juice may diverge without affecting score. See [`DETERMINISM.md`](./DETERMINISM.md).

## Versioning

Increment `version` for schema changes. `parseReplayFile()` in [`src/modules/replayFormat.js`](../src/modules/replayFormat.js) accepts `SUPPORTED_REPLAY_VERSIONS` and rejects anything else.

| Version | Change |
|---------|--------|
| 1 | Initial format. |
| 2 | `config.dailyKey` and `config.challengeId` for `gameMode: "daily"`. v1 files have no daily runs and load unchanged. |
