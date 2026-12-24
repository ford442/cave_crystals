# Boss encounters

Spectacle boss fights with authored phase timings, WASM formation math, and juice rewards.

## Authoring format (`src/data/bosses.json`)

Each entry in the `bosses` array:

| Field | Type | Description |
|-------|------|-------------|
| `id` | string | Stable id referenced by `LevelDefinition.bossId` |
| `name` | string | Display name (HUD + floating text) |
| `triggerLevelId` | number | Campaign level `id` that starts this boss |
| `colors.primary` | hex | Boss accent / HP bar start |
| `colors.secondary` | hex | Secondary accent / name color |
| `colors.telegraph` | hex | Telegraph ring + surge flash |
| `colors.vulnerable` | hex | Vulnerable lane markers |
| `hp` | number | Hits required on vulnerable lanes to defeat |
| `introMs` | number | Intro hold before first telegraph |
| `defeatMs` | number | Defeat linger before level-complete flow |
| `fireRateMultiplier` | number | `< 1` slows player fire during the fight |
| `colorLockAlternating` | boolean | Lock lane colors to an alternating pattern |
| `phases[]` | array | Combat phases (see below) |
| `rewards.scoreBonus` | number | Score granted on defeat |
| `rewards.powerUps` | object | Power-up id → count granted on defeat (ids must exist in `powerups.json`) |

### Phase object

| Field | Type | Description |
|-------|------|-------------|
| `id` | string | Phase label for debugging |
| `formationPhase` | number | Pattern index (0–15) for WASM `generateBossHeights` / `getBossVulnerableMask`: `0` center peak, `1` alternating ridges, `2` edge peaks; `3`+ seeded sine waves with **every** lane vulnerable |
| `telegraphMs` | number | Wind-up before the growth surge |
| `surgeMs` | number | Simultaneous growth pulse duration |
| `vulnerableMs` | number | Window where matching vulnerable lanes deals boss damage |
| `surgeGrowth` | number | Per-frame height added during surge |
| `idleGrowth` | number | Slow growth during telegraph / vulnerable |
| `crystals` | `{ kind, count }` | Optional. As the phase starts telegraphing, turns `count` crystals on the lanes it will leave vulnerable into a [special kind](CONTENT.md#special-crystals-crystalsjson). |

### Wiring a level

Set `bossId` on a campaign level in `src/data/campaign.json` and point the boss's `triggerLevelId` at that level's `id`. Content validation rejects either link if it doesn't match the other (see [CONTENT.md](CONTENT.md)):

```json
{
  "id": 5,
  "name": "The Convergence",
  "bossId": "convergence",
  "description": "Defeat The Convergence"
}
```

When that level begins, `Game._maybeStartBoss()` loads the definition, snaps crystals to the formation profile, and starts the state machine.

## State machine (`BossController.js`)

```
idle → intro → phase(telegraph → surge → vulnerable) × N → defeat → idle
```

- **intro** — formation applied, no surge growth, sting audio
- **telegraph** — HUD ring fills (`getBossTelegraphProgress`)
- **surge** — screen shockwave + elevated growth
- **vulnerable** — bitmask of lanes from WASM; matches deal 1 HP
- **defeat** — rewards, then existing `handleLevelComplete()` / campaign flow

Crystal touch during a boss still uses the normal game-over path.

## WASM formation math (`src/assembly/formations.ts`)

| Export | Role |
|--------|------|
| `generateBossHeights(seed, phase, lanes)` | Writes symmetric heights into linear memory |
| `getBossHeightsByteOffset()` / `getBossHeightsCapacity()` | Buffer layout for JS views |
| `getBossVulnerableMask(phase, lanes)` | Bitmask of damageable lanes |
| `getBossTelegraphProgress(elapsedMs, telegraphMs)` | `0..1` telegraph fill |

JS mirrors live in `WasmFallbacks.js`. `WasmManager.generateBossHeights` returns a copied `Float64Array` and always falls back if WASM is unavailable.

## Verification

```bash
npm run build
python3 verification/verify_boss_encounter.py
```

Shipped bosses: `convergence` (Arc I finale, level 5), `fractured_heart` (Arc II finale, level 10, five phases, with a tremor hazard running during the fight), and in Arc III `iron_geode` (level 13, re-arms armored crystals each phase) and `void_choir` (level 16, cycles through all four kinds). `forceStartBoss(id)` jumps to whichever level declares that boss.

The script calls `window.game.forceStartBoss('convergence')`, advances through intro → vulnerable, deals scripted damage, and asserts defeat + reward flow.
