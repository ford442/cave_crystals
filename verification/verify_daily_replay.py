"""Golden daily-challenge replay: same UTC day + same inputs => same score.

Plays every verification/fixtures/golden_daily_*.ccreplay twice, each time in a fresh page on
the fixed-step clock, and asserts:

* the replay resolves the challenge and seed it was recorded against (config.dailyKey /
  config.challengeId), not today's,
* the run ends (crystals close) with exactly expect.finalScore, both times, and the second
  playback swaps in a differently seeded Math.random first: Tier-2 visual randomness must
  not reach the score (docs/DETERMINISM.md),
* replay playback never writes a daily personal best.

Regenerate a fixture with verification/generate_daily_fixture.py after an intentional
gameplay change.
"""

import glob
import json
import os
import sys

from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(__file__))
from fixed_step import new_fixed_step_page, open_game  # noqa: E402
from server import CHROMIUM_ARGS, DistServer  # noqa: E402

FIXTURE_GLOB = os.path.join(os.path.dirname(__file__), "fixtures", "golden_daily_*.ccreplay")

# Different seed from fixed_step's DETERMINISTIC_RNG_INIT, so particles, shake and soul-orb
# flight all take different paths than when the fixture was recorded.
PERTURB_TIER2_JS = """
() => {
    let s = 0x9e3779b9;
    Math.random = () => {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = 0; i < 997; i++) Math.random();
}
"""

# Replays the recorded inputs, then keeps simulating 16 ms frames with no input until the
# crystals close: the score is compared at game over.
REPLAY_DAILY_JS = """
(replay) => {
    const g = window.game;
    g.replay.player.load(replay);
    g.replay.player.runToCompletion(g);
    let drained = 0;
    while (g.state.active && drained < 180000) {
        g.update(16);
        drained += 16;
    }
    const challenge = g.progression.challenge;
    return {
        score: g.state.score,
        active: g.state.active,
        replayComplete: g.replay.player.isComplete(),
        cleared: g.progression.challengeCleared,
        dailyKey: challenge ? challenge.dailyKey : null,
        challengeId: challenge ? challenge.definition.id : null,
        seed: challenge ? challenge.seed : null,
        lanes: g.progression.getSpawnConfig().lanes,
        savedRecord: challenge ? g.save.getDailyRecord(challenge.dailyKey) : null,
    };
}
"""


def run_once(browser, url, replay, *, perturb_tier2=False):
    # The canvas height decides when crystals meet, so it must match the recording.
    page = new_fixed_step_page(browser, viewport={"width": 1280, "height": 800})
    open_game(page, url)
    if perturb_tier2:
        page.evaluate(PERTURB_TIER2_JS)
    result = page.evaluate(REPLAY_DAILY_JS, replay)
    page.close()
    return result


def verify_fixture(browser, url, path):
    with open(path, encoding="utf-8") as handle:
        replay = json.load(handle)
    config = replay["config"]
    expected = replay["expect"]["finalScore"]
    tolerance = replay["expect"].get("tolerance", 0)

    assert config["gameMode"] == "daily", f"{path}: not a daily replay"
    first = run_once(browser, url, replay)
    second = run_once(browser, url, replay, perturb_tier2=True)
    print(f"{os.path.basename(path)}: {first}")

    assert first["replayComplete"], "replay did not dispatch every event"
    assert not first["active"], "daily run never reached game over"
    assert first["dailyKey"] == config["dailyKey"], "replay used the wrong day"
    assert first["challengeId"] == config["challengeId"], "replay used the wrong challenge"
    assert first["seed"] == replay["seed"], "daily seed does not match the recorded seed"
    assert first["savedRecord"] is None, "replay playback wrote a daily record"
    assert abs(first["score"] - expected) <= tolerance, (
        f"score mismatch: got {first['score']}, expected {expected}"
    )
    assert first == second, (
        f"playback with different visual RNG differs:\n  {first}\n  {second}"
    )


def run():
    fixtures = sorted(glob.glob(FIXTURE_GLOB))
    if not fixtures:
        raise AssertionError("no golden daily replay fixtures found")
    with DistServer() as server, sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, args=CHROMIUM_ARGS)
        try:
            for path in fixtures:
                verify_fixture(browser, server.url, path)
        finally:
            browser.close()
    print(f"Golden daily replay verification passed ({len(fixtures)} fixture(s)).")


if __name__ == "__main__":
    run()
