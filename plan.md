# Cave Crystals - Fun Casual Game Enhancement Plan

## Overview
Transform Cave Crystals into a more engaging and polished casual game by adding graphical polish, enhanced audio feedback, gameplay depth, and player engagement features.

---

## Open

Only what is still missing (audited against the code, December 2026).

### Visuals
- [ ] Combo-specific color trails
- [ ] Sparkles when a crystal changes color (matches and the `color_shift` hazard)
- [ ] "Perfect shot" concept with its own rainbow burst (today the burst is tied to combo ≥ 5)
- [ ] Real parallax layers (layers only offset with screen shake)
- [ ] Level-up badge/icon
- [ ] Color grading that follows level/difficulty (today: danger and combo)
- [ ] Animations on the game-over screen

### Audio
- [ ] Shoot sound layering and pitch variation
- [ ] A distinct note per color, so matches play a melody
- [ ] Crunch on shrink, whoosh on spore expansion
- [ ] Cave ambience: drips and echoes (only a drone today)
- [ ] Combo chord progression, cheer, "Perfect!" voice sample
- [ ] Proximity warning beep and near-touch rumble
- [ ] Music: reverb, tempo change with intensity, optional loops

### Gameplay
- [ ] Combo score multiplier (every match scores a flat 10)
- [ ] True multi-shot power-up (`prism_volley` fires three shots in sequence)
- [ ] Daily challenge rewards
- [ ] Time-attack challenge mode
- [ ] "Games completed" stat (only games started are counted)

### Input and PWA
- [ ] Swipe to aim
- [ ] Add-to-home-screen prompt (`beforeinstallprompt`)
- [ ] iOS splash screens (`apple-touch-startup-image`)
- [ ] Social features (optional)

---

## Done

- [x] Combo counter text, high-combo shake, combo timer and break, rising pitch
- [x] Crystal shatter, danger glow pulses, match flash, mismatch shake, game-over chromatic aberration (WebGL2)
- [x] Dust motes, dripping water, glowing fungi, state-driven lighting
- [x] Animated score counter, danger indicator, power-up icons and timers
- [x] Pause menu with settings, tutorial overlay
- [x] Aiming: trajectory, color-match indicator, target highlight
- [x] Procedural ambient music that reacts to danger, victory fanfare, heartbeat, volume and mute
- [x] Power-ups: rainbow, freeze, lane shockwave, time slow
- [x] Level objectives, color unlocks, difficulty curve, boss levels
- [x] Achievements, daily challenges, statistics, high score and settings persistence
- [x] Keyboard, gamepad, input buffering, touch, fullscreen, responsive layout
- [x] Options: graphics quality, color-blind palette, reduced motion, tutorial toggle
- [x] PWA: manifest, icons, offline service worker

---

## 🛠️ Technical Considerations

- Keep bundle size small (no external audio libraries needed)
- Use Web Audio API for all sound generation
- Leverage CSS animations for UI elements
- Use requestAnimationFrame for smooth animations
- LocalStorage for data persistence
- Maintain 60 FPS target on desktop
- Test on mobile devices regularly

---

## Success Metrics

A successful enhancement will achieve:
- 🎯 Higher player retention (longer average play sessions)
- 🎨 More visual appeal (noticeable on first impression)
- 🔊 Better audio feedback (satisfying player actions)
- 🎮 Increased replayability (players want to beat high scores)
- ✨ Professional polish (feels like a complete game)
