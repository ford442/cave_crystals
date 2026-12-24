"""Golden level replays: special crystal kinds, boss crystals and editor exports reproduce exactly.

Plays every verification/fixtures/golden_level_*.ccreplay twice, each in a fresh page on the
fixed-step clock, the second time with a differently seeded Math.random, and asserts:

* playback reaches exactly expect.finalScore, both times,
* both playbacks see the same kind events and the same board on the winning frame.

The level 16 fixture must also clear the level and hit every kind interaction (armor cracks,
prism facet, split, void feed). A replay exported by the level editor can be added as
golden_level_<name>.ccreplay if it was recorded in a 1280x800 window.

Regenerate the fixture with verification/generate_level_fixture.py after an intentional
gameplay or content change.
"""

import glob
import json
import os
import sys

from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(__file__))
from fixed_step import new_fixed_step_page, open_game  # noqa: E402
from server import CHROMIUM_ARGS, DistServer  # noqa: E402
from verify_daily_replay import PERTURB_TIER2_JS  # noqa: E402

FIXTURE_GLOB = os.path.join(os.path.dirname(__file__), "fixtures", "golden_level_*.ccreplay")
REQUIRED_EVENTS = {"crack", "facet", "split", "feed"}
# Fixtures that must also clear their level and see every event above.
FULL_COVERAGE = {"golden_level_16.ccreplay"}

# Shared by the generator (live run) and this script (playback) so both observe the same way.
OBSERVE_JS = """
(() => {
    const g = window.game;
    const events = [];
    const forward = g.systems.collision.onCrystalEvent;
    g.systems.collision.onCrystalEvent = (ev) => {
        events.push(`${ev.type}:${ev.crystal.type}:${ev.crystal.lane}:${g.state.gameClockMs}`);
        forward(ev);
    };
    // Snapshot on the winning frame. Later frames aren't comparable: the run settles when the
    // last score orb lands, and orb flight uses visual RNG.
    let board = null;
    const complete = g.handleLevelComplete.bind(g);
    g.handleLevelComplete = () => {
        board ??= g.state.crystals.map((c) => [c.lane, c.type, c.kind, c.colorIdx, Math.round(c.height * 100) / 100]);
        complete();
    };
    // The run is settled once the level is won and every shot and score orb has landed.
    window.__levelSettled = () => g.progression.transitioning
        && g.state.spores.length === 0 && g.state.soulParticles.length === 0;
    window.__levelResult = () => ({
        score: g.state.score,
        cleared: g.progression.transitioning,
        levelId: g.progression.getActiveConfig().id,
        events,
        board,
    });
})()
"""

REPLAY_LEVEL_JS = """
(replay) => {
    const g = window.game;
    g.replay.player.load(replay);
    g.replay.player.start(g);
    let frames = 0;
    while (!window.__levelSettled() && g.state.active && frames < 40000) {
        if (g.replay.player.isActive()) g.replay.player.step(g, 16);
        else { g.state.gameClockMs += 16; g.update(16); }
        frames += 1;
    }
    return window.__levelResult();
}
"""


def run_once(browser, url, replay, *, perturb_tier2=False):
    # The canvas height decides when crystals meet, so it must match the recording.
    page = new_fixed_step_page(browser, viewport={"width": 1280, "height": 800})
    open_game(page, url)
    if perturb_tier2:
        page.evaluate(PERTURB_TIER2_JS)
    page.evaluate(OBSERVE_JS)
    result = page.evaluate(REPLAY_LEVEL_JS, replay)
    page.close()
    return result


def verify_fixture(browser, url, path):
    with open(path, encoding="utf-8") as handle:
        replay = json.load(handle)
    expected = replay["expect"]["finalScore"]

    first = run_once(browser, url, replay)
    second = run_once(browser, url, replay, perturb_tier2=True)
    seen = {event.split(":")[0] for event in first["events"]}
    print(f"{os.path.basename(path)}: level={first['levelId']} score={first['score']} "
          f"cleared={first['cleared']} events={sorted(seen)}")

    assert first["score"] == expected, f"score mismatch: got {first['score']}, expected {expected}"
    if os.path.basename(path) in FULL_COVERAGE:
        assert first["cleared"], "level was not cleared"
        assert REQUIRED_EVENTS <= seen, f"missing kind events: {sorted(REQUIRED_EVENTS - seen)}"
    assert first == second, "playback with different visual RNG differs"


def run():
    fixtures = sorted(glob.glob(FIXTURE_GLOB))
    if not fixtures:
        raise AssertionError("no golden level replay fixtures found")
    with DistServer() as server, sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, args=CHROMIUM_ARGS)
        try:
            for path in fixtures:
                verify_fixture(browser, server.url, path)
        finally:
            browser.close()
    print(f"Golden level replay verification passed ({len(fixtures)} fixture(s)).")


if __name__ == "__main__":
    run()
