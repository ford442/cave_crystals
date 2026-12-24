/**
 * Shared JSDoc contracts for Crystal Cave Spore Hunter.
 * Import typedefs with: `@import { GameState, Crystal, ... } from './types.js'`
 *
 * @module types
 */

/**
 * @typedef {'top' | 'bottom'} CrystalType
 */

/**
 * @typedef {'prism' | 'armored' | 'splitter' | 'void'} SpecialCrystalKind
 */

/**
 * Behaviour of one crystal (CrystalKinds.js).
 * @typedef {'normal' | SpecialCrystalKind} CrystalKind
 */

/**
 * Per-kind tuning from `src/data/crystals.json`.
 * @typedef {Object} CrystalTuning
 * @property {{ name: string, hint: string, partialPoints: number }} prism
 * @property {{ name: string, hint: string, hits: number, partialPoints: number }} armored
 * @property {{ name: string, hint: string, childGrowth: number, radius: number }} splitter
 * @property {{ name: string, hint: string, growth: number }} void
 */

/**
 * A special-crystal hit the game reacts to with feedback (and, for `split`, new crystals).
 * @typedef {Object} CrystalHitEvent
 * @property {'crack' | 'facet' | 'split' | 'feed'} type
 * @property {Crystal} crystal
 * @property {number} colorIdx The crystal's color before the hit.
 * @property {number} x
 * @property {number} y
 */

/**
 * How many crystals of each special kind a level starts with.
 * @typedef {Partial<Record<SpecialCrystalKind, number>>} SpawnTable
 */

/**
 * @typedef {Object} EscalationConfig
 * @property {{ rampPerWave: number, maxRamp: number, jitter: number }} tempo
 * @property {{ firstWave: number, everyWaves: number, pool: SpecialCrystalKind[] }} kinds
 * @property {{ base: number, everyWaves: number, maxPerWave: number, maxAlive: number }} mutations
 * @property {{ firstWave: number, everyWaves: number, maxActive: number, pool: LevelHazard[] }} hazards
 */

/**
 * @typedef {LevelRuntimeConfig & { escalation?: EscalationConfig }} EndlessDefinition
 */

/**
 * @typedef {'high' | 'medium' | 'low' | 'minimal'} RenderQualityLevel
 */

/**
 * @typedef {'auto' | 'dev' | 'high' | 'medium' | 'low' | 'minimal'} QualityMode
 */

/**
 * Art style for crystals, spores and lighting. `classic` is the Feb 2026 look
 * (ClassicRenderer.js); it is independent of the quality tier.
 * @typedef {'modern' | 'classic'} VisualStyle
 */

/**
 * How impact debris moves. `classic` restores the Feb 2026 behaviour: debris bursts in
 * every direction, severed chunks pop upward first, and particles keep their full
 * lifetime in slow motion. Visual only; gameplay RNG and scoring are unaffected.
 * @typedef {'modern' | 'classic'} DebrisPhysics
 */

/**
 * @typedef {'spark' | 'shard' | 'debris' | 'chunk' | 'aura' | 'ember'} ParticleType
 */

/**
 * @typedef {'drip' | 'mote' | 'rockdust'} EnvParticleType
 */

/**
 * @typedef {Object} Vec2
 * @property {number} x
 * @property {number} y
 */

/**
 * @typedef {Object} ShakeOffset
 * @property {number} x
 * @property {number} y
 * @property {number} angle
 */

/**
 * @typedef {Object} AdaptiveOverrides
 * @property {number} particleStrideBoost
 * @property {number} effectScale
 * @property {number} resolutionStep Auto-tier steps below the `minimal` profile's renderScale (0 = none).
 */

/**
 * @typedef {Object} PerfMetrics
 * @property {number} fps
 * @property {number} smoothedFps
 * @property {number} frameMs
 * @property {number} smoothedFrameMs
 * @property {number} particleCount
 * @property {number} particleLimit
 * @property {number} particleStride
 * @property {number} envParticleCount
 * @property {number} shockwaveCount
 * @property {number} distortionPrecomputeMs
 * @property {number} distortionGridCells
 * @property {number} distortionLookupCount
 * @property {number} instantFps
 * @property {number} trailCount
 * @property {number} energyRingCount
 * @property {number} sporeCount
 * @property {number} particleDrawMs
 * @property {number} particleUpdateMs
 * @property {'webgpu' | 'worker' | 'main' | 'idle'} [particleIntegratorPath]
 * @property {number} [particleWorkerMs]
 * @property {number} [particleWorkerBacklog]
 */

/**
 * @typedef {Object} RenderQualityProfile
 * @property {number} maxDust
 * @property {number} maxParticles
 * @property {number} particleStride
 * @property {number} gridBase
 * @property {'high' | 'medium' | 'low'} crystalDetail
 * @property {boolean} postFX
 * @property {boolean} lightShafts
 * @property {boolean} shaftDust
 * @property {boolean} fog
 * @property {boolean} allowGridDistortion
 * @property {boolean} bloom
 * @property {number} bloomStrength
 * @property {number} grainAmount
 * @property {boolean} grainHighQuality
 * @property {boolean} colorGrade
 * @property {number} scanlineBase
 * @property {'high' | 'medium' | 'low'} caveDetail
 * @property {number} maxEnvParticles
 * @property {number} shadowScale Multiplier for every Canvas2D shadowBlur (0 disables shadows).
 * @property {number} lightRadiusScale Multiplier for additive light radii.
 * @property {number} renderScale Display backing-store resolution relative to CSS pixels.
 * @property {number} [maxSporeLights] Most spores that cast an additive light (newest first; unset = all).
 * @property {number} [maxSporeLightRadius] Cap on a spore light's radius before lightRadiusScale (unset = none).
 * @property {number} [webgpuMaxDust]
 * @property {number} [webgpuMaxParticles]
 * @property {number} [webgpuMaxEnvParticles]
 */

/**
 * @typedef {Record<RenderQualityLevel, RenderQualityProfile>} RenderQualityProfileMap
 */

/**
 * Lane lookup uses live crystal class instances at runtime.
 * @typedef {Object} LaneCrystalPair
 * @property {InstanceType<typeof import('./Entities.js').Crystal> | null} top
 * @property {InstanceType<typeof import('./Entities.js').Crystal> | null} bottom
 */

/**
 * @typedef {Object} CollisionResult
 * @property {boolean} topHit
 * @property {boolean} topMatch
 * @property {boolean} bottomHit
 * @property {boolean} bottomMatch
 */

/**
 * @typedef {Object} SporeLightningArc
 * @property {number} angle
 * @property {number} lenRatio
 * @property {number[]} jaggedOffsets
 */

/**
 * @typedef {Object} GameColor
 * @property {string} name
 * @property {string} hex
 * @property {string} glow
 */

/**
 * @typedef {'circle' | 'triangle' | 'square' | 'diamond' | 'star'} ColorShape
 */

/**
 * @typedef {GameColor & { shape: ColorShape, glyph: string, shortLabel?: string }} PaletteColor
 */

/**
 * @typedef {Object} GameConfig
 * @property {number} lanes
 * @property {number} baseGrowthRate
 * @property {number} sporeExpandRate
 * @property {number} maxSporeSize
 * @property {number} penaltyGrowth
 * @property {number} matchShrink
 */

/**
 * @typedef {'score' | 'survival' | 'streak' | 'clearance'} ObjectiveType
 */

/**
 * @typedef {'on_shoot' | 'on_activate' | 'on_pickup'} PowerUpActivation
 */

/**
 * @typedef {Object} Crystal
 * @property {number} lane
 * @property {CrystalType} type
 * @property {number} height
 * @property {number} colorIdx
 * @property {number} flash
 * @property {number} shapeSeed
 * @property {number} lightPhase
 * @property {number} spawnDelay
 * @property {number} spawnTimer
 * @property {boolean} hasSpawned
 * @property {number} scaleX
 * @property {number} scaleY
 * @property {number} velScaleX
 * @property {number} velScaleY
 * @property {number} age
 * @property {boolean} isCritical
 * @property {number} shakeX
 * @property {number} shakeY
 * @property {number} matchFlash
 * @property {number} crackSeed
 * @property {number} displayHeight
 * @property {number} displayHeightVel
 * @property {number[]} shardPhaseOffsets
 * @property {number} facetDensity
 * @property {number} jitterX
 * @property {number} jitterY
 * @property {number} shardConfigIndex
 * @property {CrystalKind} kind
 * @property {number} armor       armored: matching hits still needed to crack it.
 * @property {boolean} cracked    An armored crystal whose armor is gone (visual).
 * @property {number} prismOffset prism: second color is `(colorIdx + prismOffset) % colorSpan`.
 * @property {number} facets      prism: bit 1 = first color hit, bit 2 = second color hit.
 * @property {number} colorSpan   Palette size the second color wraps around.
 */

/**
 * @typedef {Object} Spore
 * @property {number} x
 * @property {number} y
 * @property {number} lane
 * @property {number} radius
 * @property {number} colorIdx
 * @property {boolean} active
 * @property {number} spawnTime
 * @property {number} maxRadius
 * @property {number} wobblePhase
 * @property {number} inFlightAge
 * @property {SporeLightningArc[]} lightningArcs
 * @property {{ rainbow?: boolean }} modifiers
 */

/**
 * @typedef {Object} PolyPoint
 * @property {number} x
 * @property {number} y
 */

/**
 * @typedef {Object} Particle
 * @property {number} x
 * @property {number} y
 * @property {ParticleType} type
 * @property {false} isTrail Discriminates {@link AnyParticle}.
 * @property {number} vx
 * @property {number} vy
 * @property {number} life
 * @property {number} maxLife
 * @property {string} color
 * @property {number} size
 * @property {number} rotation
 * @property {number} rotationSpeed
 * @property {number} angleX
 * @property {number} angleY
 * @property {number} velAngleX
 * @property {number} velAngleY
 * @property {boolean} hitFloor
 * @property {boolean} hitWall
 * @property {number} gravity
 * @property {number} friction
 * @property {boolean} [floorBounce]
 * @property {number} [emberHeat]
 * @property {PolyPoint[]} [polyPoints]
 * @property {number} [_drawAlpha]
 * @property {number} [_screenSize]
 * @property {boolean} [_onScreen]
 * @property {number} [_poolIndex]
 */

/**
 * @typedef {Object} TrailParticle
 * @property {true} isTrail Discriminates {@link AnyParticle}.
 * @property {ParticleType} [type]
 * @property {boolean} [hitFloor]
 * @property {boolean} [hitWall]
 * @property {number} x
 * @property {number} y
 * @property {string} color
 * @property {boolean} isEnergy
 * @property {number} life
 * @property {number} maxLife
 * @property {number} size
 * @property {number} wispStretch
 * @property {number} glowPhase
 * @property {number} rotation
 * @property {number} vx
 * @property {number} vy
 * @property {number} [_drawAlpha]
 * @property {number} [_screenSize]
 * @property {boolean} [_onScreen]
 * @property {number} [_poolIndex]
 */

/** @typedef {Particle | TrailParticle} AnyParticle */

/**
 * @typedef {Object} Shockwave
 * @property {number} x
 * @property {number} y
 * @property {string} color
 * @property {number} radius
 * @property {number} maxRadius
 * @property {number} life
 * @property {number} width
 */

/**
 * @typedef {Object} EnergyRingOptions
 * @property {boolean} [flash]
 */

/**
 * @typedef {Object} EnergyRing
 * @property {number} x
 * @property {number} y
 * @property {string} color
 * @property {boolean} isFlash
 * @property {number} comboLevel
 * @property {number} radius
 * @property {number} life
 * @property {number} maxLife
 * @property {number} width
 */

/**
 * @typedef {Object} FloatingText
 * @property {number} x
 * @property {number} y
 * @property {string} text
 * @property {string} baseText Label without a merge counter.
 * @property {number} repeatCount
 * @property {string} color
 * @property {number} life
 * @property {number} vy
 * @property {number} scale
 * @property {number} targetScale
 * @property {number} scaleVel
 * @property {number} rotation
 * @property {number} rotVel
 */

/**
 * @typedef {Object} SoulParticle
 * @property {number} x
 * @property {number} y
 * @property {string} color
 * @property {number} targetX
 * @property {number} targetY
 * @property {number} scoreValue
 * @property {number} vx
 * @property {number} vy
 * @property {number} life
 * @property {number} speed
 * @property {number} agility
 * @property {number} size
 * @property {number} trailTimer
 * @property {boolean} active
 * @property {number} swayPhase
 * @property {number} swayAmplitude
 */

/**
 * @typedef {Object} DustParticle
 * @property {number} x
 * @property {number} y
 * @property {number} baseVx
 * @property {number} baseVy
 * @property {number} vx
 * @property {number} vy
 * @property {number} size
 * @property {number} alpha
 * @property {number} renderAlpha
 * @property {number} phase
 */

/**
 * @typedef {Object} EnvParticle
 * @property {EnvParticleType} type
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} size
 * @property {number} life
 * @property {number} decayRate
 * @property {boolean} [glowing]
 * @property {string | null} [color]
 */

/**
 * @typedef {Object} Launcher
 * @property {number} laneWidth
 * @property {number} rendererHeight
 * @property {number} targetLane
 * @property {number} x
 * @property {number} y
 * @property {number} tilt
 * @property {number} recoil
 * @property {number} scaleX
 * @property {number} scaleY
 * @property {number} speed
 * @property {number} velX
 * @property {number} lerpFactor
 * @property {number} tiltFactor
 * @property {number} recoilRecovery
 * @property {number} squashRecovery
 * @property {number} age
 * @property {number} wingPhase
 * @property {number} antennaOffset
 * @property {number} antennaVel
 * @property {boolean} _anticipating
 * @property {number} _anticipateTimer
 */

/**
 * @typedef {Object} GameState
 * @property {boolean} active
 * @property {boolean} [paused]
 * @property {number} gameClockMs
 * @property {number} score
 * @property {number} level
 * @property {number} lastTime
 * @property {InstanceType<typeof import('./Entities.js').Crystal>[]} crystals
 * @property {InstanceType<typeof import('./Entities.js').Spore>[]} spores
 * @property {(InstanceType<typeof import('./Entities.js').Particle> | InstanceType<typeof import('./Entities.js').TrailParticle>)[]} particles
 * @property {InstanceType<typeof import('./Entities.js').Shockwave>[]} shockwaves
 * @property {InstanceType<typeof import('./Entities.js').FloatingText>[]} floatingTexts
 * @property {InstanceType<typeof import('./Entities.js').SoulParticle>[]} soulParticles
 * @property {InstanceType<typeof import('./Entities.js').DustParticle>[]} dustParticles
 * @property {number} nextSporeColorIdx
 * @property {number} growthMultiplier
 * @property {number} shake
 * @property {number} shakeVel
 * @property {number} displayScore
 * @property {number} pendingOrbScore Credited score still riding soul orbs to the HUD; the counter shows `score - pendingOrbScore`.
 * @property {number} impactFlash
 * @property {string} impactFlashColor
 * @property {number} sleepTimer
 * @property {number} kickY
 * @property {ShakeOffset} shakeOffset
 * @property {number} combo
 * @property {number} comboTimer
 * @property {number} zoom
 * @property {number} zoomVel
 * @property {Vec2} zoomFocus
 * @property {number} criticalIntensity
 * @property {number} heartbeatTimer
 * @property {number} timeScale
 * @property {number} targetTimeScale
 * @property {number} slowMoTimer
 * @property {boolean} paused
 * @property {number} motionScale
 * @property {boolean} reducedMotion
 * @property {boolean} colorBlindMode
 * @property {import('./types.js').PaletteColor[]} colorPalette
 * @property {QualityMode} qualityMode
 * @property {RenderQualityLevel} renderQuality
 * @property {boolean} devPerfOverlay
 * @property {PerfMetrics} perfMetrics
 * @property {AdaptiveOverrides} adaptiveOverrides
 * @property {boolean} [allowRenderFallback] Mirrors the "Allow Canvas2D fallback" setting.
 * @property {VisualStyle} [visualStyle] Mirrors the "Look" setting.
 * @property {DebrisPhysics} [debrisPhysics] Mirrors the "Debris physics" setting.
 * @property {Map<number, LaneCrystalPair>} laneMap
 * @property {InstanceType<typeof import('./Entities.js').EnergyRing>[]} energyRings
 * @property {EnvParticle[]} envParticles
 * @property {BossHudState | null} [boss]
 * @property {import('./HazardController.js').HazardRenderState | null} [hazards]
 */

// ---------------------------------------------------------------------------
// Rendering (Renderer.js and src/modules/renderers/)
// ---------------------------------------------------------------------------

/**
 * One stalactite (top) or stalagmite (bottom) of the generated cave outline.
 * @typedef {Object} CaveSpike
 * @property {number} x
 * @property {number} w
 * @property {number} depth
 * @property {number} baseDepth
 * @property {number} colorIdx
 */

/**
 * @typedef {Object} CaveVein
 * @property {Vec2[]} points
 * @property {string} color
 * @property {number} width
 * @property {number} phase
 * @property {number} pulseSpeed
 */

/**
 * @typedef {Object} CaveBioPatch
 * @property {number} x
 * @property {number} y
 * @property {number} radius
 * @property {number} colorIdx
 * @property {number} phase
 */

/**
 * Cave layout generated once per canvas size by CaveRenderer (Tier-3 randomness).
 * @typedef {Object} CaveGeometry
 * @property {CaveSpike[]} topStalactites
 * @property {CaveSpike[]} bottomStalactites
 * @property {CaveVein[]} veins
 * @property {CaveBioPatch[]} bioPatches
 * @property {Vec2[]} dripSpawnPositions
 */

/**
 * Shockwave displacement precomputed each frame for crystals, the launcher and the holo grid.
 * @typedef {Object} DistortionField
 * @property {boolean} active
 * @property {boolean} gridReady
 * @property {Float32Array} entityDx Per crystal index.
 * @property {Float32Array} entityDy
 * @property {number} entityCount
 * @property {number} launcherDx
 * @property {number} launcherDy
 * @property {Shockwave[]} shockwaves
 * @property {number} cellSize
 * @property {number} cols
 * @property {number} rows
 * @property {Float32Array} dx Row-major grid, valid while `gridReady`.
 * @property {Float32Array} dy
 */

/**
 * @typedef {Object} GlitchRect
 * @property {number} x
 * @property {number} y
 * @property {number} w
 * @property {number} h
 * @property {string} color
 * @property {number} vx
 * @property {number} vy
 */

/**
 * @typedef {Object} ShaftDustMote
 * @property {number} nx
 * @property {number} ny
 * @property {number} phase
 * @property {number} size
 * @property {number} drift
 */

/**
 * Tint for the red/cyan offset copies drawn while the view is moving fast.
 * @typedef {'red' | 'blue'} ChromaOverride
 */

/** @typedef {import('./renderers/RendererHost.js').RendererHost} RendererHost */

/**
 * What every composed renderer draws through: the RendererHost as it is guaranteed to be
 * *during a frame*. `Renderer` wires up the sub-renderers before the first draw and returns
 * early when the host has no 2D context, so none of these are null here (they are on the bare
 * host). Get one from `RendererHost#asRenderContext`.
 *
 * `ctx` is the live draw target and is swapped mid-frame (scene, overlay, display), so read
 * it from the context; don't keep a copy across calls.
 * @typedef {Omit<RendererHost, 'ctx' | 'crystal' | 'cave' | 'post' | 'hud' | 'particles'> & {
 *     ctx: CanvasRenderingContext2D,
 *     crystal: import('./renderers/CrystalRenderer.js').CrystalRenderer,
 *     cave: import('./renderers/CaveRenderer.js').CaveRenderer,
 *     post: import('./renderers/PostEffectsRenderer.js').PostEffectsRenderer,
 *     hud: import('./renderers/HudEffectsRenderer.js').HudEffectsRenderer,
 *     particles: import('./renderers/ParticleRenderer.js').ParticleRenderer,
 * }} RenderContext
 */

/**
 * The slice of {@link GameState} that renderers may read. Anything missing here (score,
 * growth, timers, ...) is gameplay the renderer has no business depending on; `perfMetrics`
 * is the only part it writes to.
 * @typedef {Pick<GameState,
 *     'active' | 'crystals' | 'spores' | 'particles' | 'shockwaves' | 'floatingTexts' |
 *     'soulParticles' | 'dustParticles' | 'envParticles' | 'energyRings' | 'boss' | 'hazards' |
 *     'nextSporeColorIdx' | 'combo' | 'criticalIntensity' | 'impactFlash' | 'impactFlashColor' |
 *     'shake' | 'shakeOffset' | 'zoom' | 'zoomFocus' | 'timeScale' | 'motionScale' |
 *     'colorBlindMode' | 'colorPalette' | 'visualStyle' | 'qualityMode' | 'renderQuality' |
 *     'allowRenderFallback' | 'adaptiveOverrides' | 'devPerfOverlay' | 'perfMetrics'
 * >} RenderState
 */

/**
 * @typedef {Object} BossColors
 * @property {string} primary
 * @property {string} secondary
 * @property {string} telegraph
 * @property {string} [vulnerable]
 */

/**
 * @typedef {Object} BossPhaseDefinition
 * @property {string} id
 * @property {number} formationPhase
 * @property {number} telegraphMs
 * @property {number} surgeMs
 * @property {number} vulnerableMs
 * @property {number} [surgeGrowth]
 * @property {number} [idleGrowth]
 * @property {{ kind: SpecialCrystalKind, count: number }} [crystals] Special crystals placed on
 *   vulnerable lanes when the phase starts.
 */

/**
 * @typedef {Object} BossRewards
 * @property {number} [scoreBonus]
 * @property {Record<string, number>} [powerUps] Power-up id → count granted on defeat.
 */

/**
 * @typedef {Object} BossDefinition
 * @property {string} id
 * @property {string} name
 * @property {number} triggerLevelId
 * @property {BossColors} colors
 * @property {number} hp
 * @property {number} [introMs]
 * @property {number} [defeatMs]
 * @property {number} [fireRateMultiplier]
 * @property {boolean} [colorLockAlternating]
 * @property {BossPhaseDefinition[]} phases
 * @property {BossRewards} [rewards]
 */

/**
 * @typedef {Object} BossHudState
 * @property {boolean} active
 * @property {string} name
 * @property {number} hp
 * @property {number} maxHp
 * @property {number} telegraph
 * @property {number} phaseIndex
 * @property {number} phaseCount
 * @property {string} state
 * @property {string} phaseStep
 * @property {BossColors} colors
 * @property {number} vulnerableMask
 * @property {number} lanes
 */

/**
 * @callback CreateParticlesCallback
 * @param {number} x
 * @param {number} y
 * @param {string} color
 * @param {number} [count]
 * @param {number | null} [angle]
 * @param {number} [spread]
 * @param {ParticleType} [type]
 * @returns {void}
 */

/**
 * @callback SporeScoreCallback
 * @param {number} points
 * @param {boolean} isMatch
 * @param {number} x
 * @param {number} y
 * @param {string} color
 * @param {boolean} [partial] A match that did not finish the crystal (armor crack, first prism color).
 * @returns {void}
 */

/**
 * @callback CreateShockwaveCallback
 * @param {number} x
 * @param {number} y
 * @param {string} color
 * @returns {void}
 */

/**
 * @callback CreateTrailCallback
 * @param {number} x
 * @param {number} y
 * @param {string} color
 * @returns {void}
 */

/**
 * @callback CreateDebrisCallback
 * @param {number} x
 * @param {number} y
 * @param {string} color
 * @param {number} [count]
 * @param {number | null} [angle]
 * @returns {void}
 */

/**
 * @callback CreateChunkCallback
 * @param {number} x
 * @param {number} y
 * @param {string} color
 * @param {number} [dirY]
 * @returns {void}
 */

/**
 * @callback ImpactDustCallback
 * @param {number} x
 * @param {number} y
 * @param {string} color
 * @returns {void}
 */

/**
 * @typedef {Object} WasmExports
 * @property {(seed: number) => void} [setSeed]
 * @property {(y: number, radius: number, lane: number, colorIdx: number, topHeight: number, topColorIdx: number, bottomHeight: number, bottomColorIdx: number, canvasHeight: number) => number} [checkCollisions]
 * @property {(currentHeight: number, shrinkAmount: number, minHeight: number) => number} [calculateMatchHeight]
 * @property {(currentHeight: number, growthAmount: number) => number} [calculatePenaltyHeight]
 * @property {(index: number, total: number, force: number) => number} [getShatterVx]
 * @property {(index: number, total: number, force: number) => number} [getShatterVy]
 * @property {(vy: number, damping: number) => number} [getBounceVy]
 * @property {(index: number, total: number, force: number, angle: number, spread: number) => number} [getDirectionalVx]
 * @property {(index: number, total: number, force: number, angle: number, spread: number) => number} [getDirectionalVy]
 * @property {(random: number) => number} [getSmokeVx]
 * @property {(random: number) => number} [getSmokeVy]
 * @property {(currVx: number, currVy: number, x: number, y: number, tx: number, ty: number, speed: number, agility: number) => number} [calculateHomingVx]
 * @property {(currVx: number, currVy: number, x: number, y: number, tx: number, ty: number, speed: number, agility: number) => number} [calculateHomingVy]
 * @property {(index: number, total: number, force: number, spiralFactor: number) => number} [getSpiralVx]
 * @property {(index: number, total: number, force: number, spiralFactor: number) => number} [getSpiralVy]
 * @property {() => number} [getBossHeightsByteOffset]
 * @property {() => number} [getBossHeightsCapacity]
 * @property {(seed: number, phase: number, lanes: number) => number} [generateBossHeights]
 * @property {(phase: number, lanes: number) => number} [getBossVulnerableMask]
 * @property {(elapsedMs: number, telegraphMs: number) => number} [getBossTelegraphProgress]
 * @property {(batchCount: number, timeScale: number, lifeDecay: number) => void} [batchIntegrateSimpleParticles]
 * @property {(batchCount: number, timeScale: number) => void} [batchIntegrateTrailParticles]
 * @property {() => number} [getSimpleBatchByteOffset]
 * @property {() => number} [getSimpleBatchStride]
 * @property {() => number} [getSimpleBatchFloatCount]
 * @property {() => number} [getTrailBatchByteOffset]
 * @property {() => number} [getTrailBatchStride]
 * @property {() => number} [getTrailBatchFloatCount]
 * @property {WebAssembly.Memory} [memory]
 */

/**
 * Alias for the raw ASC-generated bindings surface loaded via `wasmBridge.js`.
 * @typedef {WasmExports} WasmBindings
 */

/**
 * Public WASM wrapper surface — each method falls back to JavaScript when WASM is unavailable.
 * @typedef {Object} WasmManagerApi
 * @property {() => Promise<boolean>} init
 * @property {() => boolean} isReady
 * @property {(seed: number) => void} setGameplaySeed
 * @property {(spore: Spore, topCrystal: Crystal, bottomCrystal: Crystal, canvasHeight: number) => CollisionResult} checkCollisions
 * @property {(currentHeight: number, shrinkAmount: number, minHeight: number) => number} calculateMatchHeight
 * @property {(currentHeight: number, growthAmount: number) => number} calculatePenaltyHeight
 * @property {(baseRate: number, multiplier: number) => number} calculateCrystalGrowth
 * @property {(score: number, divisor?: number) => number} calculateGrowthMultiplier
 * @property {(height1: number, height2: number, maxHeight: number) => boolean} checkCrystalGameOver
 * @property {(index: number, total: number, force: number) => number} getShatterVx
 * @property {(index: number, total: number, force: number) => number} getShatterVy
 * @property {(vy: number, damping: number) => number} getBounceVy
 * @property {(index: number, total: number, force: number, angle: number, spread: number) => number} getDirectionalVx
 * @property {(index: number, total: number, force: number, angle: number, spread: number) => number} getDirectionalVy
 * @property {(random: number) => number} getSmokeVx
 * @property {(random: number) => number} getSmokeVy
 * @property {(currVx: number, currVy: number, x: number, y: number, tx: number, ty: number, speed: number, agility: number) => number} calculateHomingVx
 * @property {(currVx: number, currVy: number, x: number, y: number, tx: number, ty: number, speed: number, agility: number) => number} calculateHomingVy
 * @property {(index: number, total: number, force: number, spiralFactor: number) => number} getSpiralVx
 * @property {(index: number, total: number, force: number, spiralFactor: number) => number} getSpiralVy
 * @property {(seed: number, phase: number, lanes: number) => Float64Array} generateBossHeights
 * @property {(phase: number, lanes: number) => number} getBossVulnerableMask
 * @property {(elapsedMs: number, telegraphMs: number) => number} getBossTelegraphProgress
 * @property {(ambientParticles: InstanceType<typeof import('./Entities.js').Particle>[], count: number, timeScale: number, rendererWidth: number, rendererHeight: number) => boolean} batchIntegrateAmbientParticles
 * @property {(trailParticles: InstanceType<typeof import('./Entities.js').TrailParticle>[], count: number, timeScale: number, rendererWidth: number, rendererHeight: number) => boolean} batchIntegrateTrailParticles
 */

/**
 * @typedef {'campaign' | 'endless' | 'daily'} GameMode
 */

/**
 * @typedef {Object} SporeModifiers
 * @property {boolean} [rainbow]
 */

/**
 * @typedef {Object} PowerUpDefinition
 * @property {string} id
 * @property {string} name
 * @property {PowerUpActivation} activation
 * @property {number | null} durationMs
 * @property {number} rarity
 * @property {string} color
 * @property {string} hudLabel
 * @property {string} icon
 * @property {string} description
 * @property {string} [activateKey]
 * @property {string} [activateText]
 * @property {PowerUpEffect} effect
 */

/**
 * @typedef {Object} PowerUpEffect
 * @property {'rainbow_shot' | 'growth_scale' | 'lane_shockwave'} kind
 * @property {number} [charges]    rainbow_shot: shots granted per pickup.
 * @property {number} [scale]      growth_scale: growth multiplier while active (0 = frozen).
 * @property {number} [shrink]     lane_shockwave: px removed from each crystal.
 * @property {number} [minHeight]  lane_shockwave: floor height.
 * @property {number} [radius]     lane_shockwave: neighbouring lanes hit on each side.
 */

/**
 * @typedef {Object} ActivePowerUpTimer
 * @property {string} typeId
 * @property {number} remainingMs
 * @property {number} durationMs
 * @property {number} [stacks]
 */

/**
 * @typedef {Object} HudPowerUpSlot
 * @property {string} typeId
 * @property {string} label
 * @property {string} color
 * @property {string} icon
 * @property {number} count
 * @property {number | null} remainingMs
 * @property {number | null} durationMs
 * @property {string} activation
 */

/**
 * @typedef {Object} LevelObjective
 * @property {ObjectiveType} type
 * @property {number} target
 */

/**
 * @typedef {Object} LevelGrowthConfig
 * @property {number} baseMultiplier
 * @property {number} scoreDivisor
 */

/**
 * @typedef {Object} LevelRuntimeConfig
 * @property {number} lanes
 * @property {number} colorCount
 * @property {{ min: number, max: number }} crystalHeight
 * @property {LevelGrowthConfig} growth
 * @property {LevelObjective} [objective]
 */

/**
 * @typedef {Object} LevelDefinition
 * @property {number} id
 * @property {string} name
 * @property {number} lanes
 * @property {number} colorCount
 * @property {{ min: number, max: number }} crystalHeight
 * @property {LevelGrowthConfig} growth
 * @property {LevelObjective} objective
 * @property {string} description
 * @property {string} [bossId]
 * @property {LevelHazard[]} [hazards]
 * @property {string[]} [powerUpPool] Power-up ids that can drop; defaults to the catalog's defaultPool.
 * @property {SpawnTable} [spawnTable] Special crystals the level starts with.
 */

/**
 * One entry of the daily-challenge pool (`src/data/challenges.json`). A day's challenge is
 * picked from the pool by its date hash; see ChallengeDefinitions.js.
 * @typedef {Object} ChallengeDefinition
 * @property {string} id
 * @property {string} name
 * @property {string} description
 * @property {number} lanes
 * @property {number} colorCount
 * @property {{ min: number, max: number }} crystalHeight
 * @property {LevelGrowthConfig} growth
 * @property {LevelObjective} objective Only `score` and `survival` are allowed.
 * @property {string[]} [bannedPowerUps] Power-up ids that never drop during this challenge.
 * @property {LevelHazard[]} [hazards]
 */

/**
 * A challenge resolved for one UTC day: the definition plus its date key and seed.
 * @typedef {Object} DailyChallenge
 * @property {string} dailyKey `YYYY-MM-DD` (UTC).
 * @property {number} seed u32 gameplay seed derived from `dailyKey`.
 * @property {ChallengeDefinition} definition
 * @property {LevelDefinition} level The challenge as a one-level runtime config.
 */

/**
 * Personal record for one daily challenge, stored under its `dailyKey`.
 * @typedef {Object} DailyRecord
 * @property {string} challengeId
 * @property {number} bestScore
 * @property {number} attempts
 * @property {boolean} cleared
 */

/**
 * @typedef {Object} LevelHazard
 * @property {'overgrowth' | 'tremor' | 'color_shift'} kind
 * @property {number[]} [lanes]            overgrowth: affected lanes; tremor/color_shift: candidate lanes.
 * @property {number} [growthMultiplier]   overgrowth
 * @property {number} [intervalMs]         tremor/color_shift
 * @property {number} [warningMs]          tremor/color_shift: telegraph before it fires.
 * @property {number} [growth]             tremor: px added instantly.
 * @property {number} [laneCount]          tremor/color_shift: lanes picked per event.
 */

/**
 * @typedef {Object} CampaignArc
 * @property {string} id
 * @property {string} name
 * @property {string} [subtitle]
 * @property {string} [color]
 * @property {LevelDefinition[]} levels
 */

/**
 * @typedef {Object} SpawnConfig
 * @property {number} lanes
 * @property {number} colorCount
 * @property {number} heightMin
 * @property {number} heightMax
 */

/**
 * @typedef {Object} ObjectiveProgress
 * @property {string} label
 * @property {number} current
 * @property {number} target
 * @property {number} percent
 * @property {string} levelName
 * @property {number} levelNumber
 */

/**
 * @typedef {Object} GameUiElements
 * @property {HTMLElement} start
 * @property {HTMLElement} gameOver
 * @property {HTMLElement} score
 * @property {HTMLElement} finalScore
 * @property {HTMLElement} level
 * @property {HTMLElement} preview
 * @property {HTMLElement} startBtn
 * @property {HTMLElement} restartBtn
 * @property {HTMLElement | null} fps
 * @property {HTMLSelectElement | null} [qualitySelect]
 * @property {HTMLSelectElement | null} [modeSelect]
 * @property {HTMLElement | null} objectiveLabel
 * @property {HTMLElement | null} objectiveProgress
 * @property {HTMLElement | null} objectiveBar
 * @property {HTMLElement | null} levelName
 * @property {HTMLElement | null} gameOverTitle
 * @property {HTMLElement | null} powerUpHud
 * @property {HTMLButtonElement | null} powerUpActivateBtn
 * @property {HTMLElement | null} pause
 * @property {HTMLButtonElement | null} resumeBtn
 * @property {HTMLElement | null} highScoreVal
 * @property {HTMLElement | null} bestComboVal
 * @property {HTMLElement | null} accuracyVal
 * @property {HTMLElement | null} totalGamesVal
 * @property {HTMLElement | null} totalShotsVal
 * @property {HTMLElement | null} bossesDefeatedVal
 * @property {HTMLElement | null} timePlayedVal
 * @property {HTMLElement | null} achievementsUnlockedCount
 * @property {HTMLElement | null} achievementsTotalCount
 * @property {HTMLElement | null} achievementsList
 */

// ---------------------------------------------------------------------------
// Persisted settings and stats (SaveManager, SettingsManager)
// ---------------------------------------------------------------------------

/**
 * Persisted audio preferences. Every level is a unit gain in 0..1.
 * @typedef {Object} AudioSettingsData
 * @property {number} master
 * @property {number} music
 * @property {number} sfx
 * @property {number} ui
 * @property {boolean} muted
 * @property {boolean} reducedIntensity Quieter SFX and no tension/combo layers in the ambient bed.
 */

/**
 * @typedef {Object} InputSettings
 * @property {boolean} keyboard
 * @property {boolean} gamepad
 */

/**
 * Validated settings as stored in the save and used at runtime.
 * @typedef {Object} GameSettings
 * @property {QualityMode} graphics
 * @property {boolean} allowRenderFallback Opt-in: let Canvas2D stand in (labelled) when a tier's WebGL2 backend is unavailable.
 * @property {VisualStyle} visualStyle
 * @property {DebrisPhysics} debrisPhysics
 * @property {GameMode} gameMode
 * @property {boolean} reducedMotion
 * @property {boolean} colorBlindMode
 * @property {boolean} showTutorial
 * @property {boolean} tutorialCompleted
 * @property {InputSettings} input
 * @property {AudioSettingsData} audio
 */

/**
 * Settings from outside the type system: parsed localStorage JSON, a save written by an
 * older version, or a raw DOM control value. `normalizeSettings` accepts this and returns a
 * validated {@link GameSettings}. Every `GameSettings` is also a valid `RawGameSettings`.
 * @typedef {Omit<Partial<GameSettings>, 'graphics' | 'gameMode' | 'visualStyle' | 'debrisPhysics' | 'input' | 'audio'> & {
 *     graphics?: string,
 *     gameMode?: string,
 *     visualStyle?: string,
 *     debrisPhysics?: string,
 *     input?: Partial<InputSettings>,
 *     audio?: Partial<AudioSettingsData>,
 * }} RawGameSettings
 */

/**
 * @typedef {Object} GameStats
 * @property {number} highScore
 * @property {number} bestCombo
 * @property {number} totalGames
 * @property {number} totalShots
 * @property {number} totalMatches
 * @property {number} totalMismatches
 * @property {number} bossesDefeated
 * @property {number} timePlayedMs
 * @property {Record<string, number>} achievements Achievement id -> unlock timestamp (epoch ms).
 */

/**
 * @typedef {Object} SaveData
 * @property {number} version
 * @property {GameSettings} settings
 * @property {GameStats} stats
 * @property {Record<string, DailyRecord>} daily Per-day daily-challenge records keyed by `dailyKey`.
 * @property {EndlessEntry[]} endlessLeaderboard Best Endless runs on this device, best first.
 */

/**
 * @typedef {Object} EndlessEntry
 * @property {number} score
 * @property {number} wave
 * @property {number} seed Run seed, which fixes the run's escalation curve.
 * @property {string} date `YYYY-MM-DD` (UTC), or '' if unknown.
 */

/**
 * A save blob before validation. `normalizeSave` accepts this and returns {@link SaveData}.
 * @typedef {Object} RawSaveData
 * @property {number} [version]
 * @property {RawGameSettings} [settings]
 * @property {Partial<GameStats>} [stats]
 * @property {Record<string, Partial<DailyRecord>>} [daily]
 * @property {Partial<EndlessEntry>[]} [endlessLeaderboard]
 */

// ---------------------------------------------------------------------------
// Input polling (InputManager, ReplayPlayer, GameLoop)
// ---------------------------------------------------------------------------

/**
 * Lane movement requested this frame: one lane left, none, or one lane right.
 * @typedef {-1 | 0 | 1} LaneDelta
 */

/**
 * What one input source (keyboard/gamepad or a replay) asks for this frame.
 * @typedef {Object} InputPollResult
 * @property {LaneDelta} laneDelta
 * @property {boolean} fire Buffered fire intent. It stays true until `InputManager#consumeFire`.
 */

/**
 * Which physical sources `InputManager#poll` should read. A missing key counts as enabled.
 * @typedef {Partial<InputSettings>} InputPollSettings
 */

// ---------------------------------------------------------------------------
// Tutorial (TutorialManager)
// ---------------------------------------------------------------------------

/**
 * `idle` before the tutorial starts and `complete` after it ends or is skipped. Neither shows copy.
 * @typedef {'idle' | 'aim' | 'match' | 'mismatch' | 'hints' | 'complete'} TutorialStep
 */

/**
 * Keys of the tutorial copy table: one per visible step, plus the keyboard variant of `aim`
 * and the two context hints that can replace the `hints` copy.
 * @typedef {Exclude<TutorialStep, 'idle' | 'complete'> | 'aimKeyboard' | 'combo' | 'critical'} TutorialCopyKey
 */

// ---------------------------------------------------------------------------
// Audio (SoundManager, AmbientMusic, audio/*)
// ---------------------------------------------------------------------------

/**
 * @typedef {'master' | 'music' | 'sfx' | 'ui'} AudioChannel
 */

/**
 * The gain nodes a synthesized sound can be routed through. `masterGain` feeds the destination
 * and the other three feed `masterGain`.
 * @typedef {Object} AudioBuses
 * @property {GainNode} masterGain
 * @property {GainNode} musicGain
 * @property {GainNode} sfxGain
 * @property {GainNode} uiGain
 */

/**
 * Game state the ambient bed reacts to, as passed to `SoundManager#updateSession`.
 * @typedef {Object} AudioSessionState
 * @property {boolean} [active] False while paused. A missing value counts as active.
 * @property {number} [criticalIntensity] 0..1 danger level.
 * @property {number} [combo]
 * @property {number} [level]
 */

/**
 * {@link AudioSessionState} plus the intensity preference that `SoundManager` merges in.
 * @typedef {AudioSessionState & { reducedIntensity?: boolean }} AmbientMusicState
 */

/**
 * One oscillator voice of the ambient drone, wired osc -> filter -> gain -> music bus.
 * @typedef {Object} AmbientLayer
 * @property {OscillatorNode} osc
 * @property {BiquadFilterNode} filter
 * @property {GainNode} gain
 */

/**
 * The part of `SoundManager` that browser-lifecycle code needs.
 * @typedef {Object} AudioResumable
 * @property {() => Promise<void> | undefined} resume Resolves when an AudioContext resumes.
 *   Returns undefined when there is nothing to resume.
 */

export {};
