"""Record the golden daily-challenge replay (verification/fixtures/golden_daily_<key>.ccreplay).

Not a verification script (run_all.py only picks up verify_*.py). Run it after an
intentional change to daily-challenge gameplay, then commit the regenerated fixture:

    npm run build
    python3 verification/generate_daily_fixture.py [YYYY-MM-DD]

A simple bot plays the day's challenge live (recording on) in fixed 16 ms frames: it aims at
the tallest lane whose crystal matches the next spore and fires every 192 ms for BOT_MS, then
stops and lets the crystals close. The recorded inputs are then replayed in a fresh page, and
the replayed score becomes `expect.finalScore`. The script fails if the live and replayed
scores differ, since a shared daily replay must reproduce the player's score exactly.
"""

import json
import os
import sys

from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(__file__))
from fixed_step import new_fixed_step_page, open_game  # noqa: E402
from server import CHROMIUM_ARGS, DistServer  # noqa: E402
from verify_daily_replay import REPLAY_DAILY_JS  # noqa: E402

DEFAULT_DAILY_KEY = "2026-12-08"
BOT_MS = 120000
FIXTURES = os.path.join(os.path.dirname(__file__), "fixtures")

RECORD_JS = """
({ dailyKey, botMs }) => {
    const g = window.game;
    window.__DAILY_KEY__ = dailyKey;
    g.save.updateSettings({ gameMode: 'daily', showTutorial: false });
    g.startGame();

    const pickLane = () => {
        const color = g.state.nextSporeColorIdx;
        let best = -1;
        let bestHeight = -1;
        let fallback = 0;
        let fallbackHeight = Infinity;
        for (const [lane, pair] of g.state.laneMap) {
            const height = (pair.top?.height || 0) + (pair.bottom?.height || 0);
            const matches = pair.top?.colorIdx === color || pair.bottom?.colorIdx === color;
            if (matches && height > bestHeight) { best = lane; bestHeight = height; }
            if (height < fallbackHeight) { fallback = lane; fallbackHeight = height; }
        }
        return best >= 0 ? best : fallback;
    };

    let t = 0;
    while (g.state.active && t < botMs + 180000) {
        if (t < botMs && t % 192 === 0) {
            g.setTargetLane(pickLane());
            g.shootSpore();
        }
        g.update(16);
        t += 16;
    }
    if (g.state.active) throw new Error('Daily run did not end');
    const replay = g.replay.recorder.export({ finalScore: g.state.score, tolerance: 0 });
    return {
        replay,
        score: g.state.score,
        cleared: g.progression.challengeCleared,
        challengeId: g.progression.challenge.definition.id,
    };
}
"""


def format_replay(replay):
    """Pretty header, one event per line: readable diffs without a 2,000-line file."""
    events = replay["events"]
    head = json.dumps({k: v for k, v in replay.items() if k != "events"}, indent=2)
    lines = ",\n".join("    " + json.dumps(ev, separators=(", ", ": ")) for ev in events)
    return head[:-2] + ',\n  "events": [\n' + lines + "\n  ]\n}\n"


def main():
    daily_key = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_DAILY_KEY
    with DistServer() as server, sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, args=CHROMIUM_ARGS)
        page = new_fixed_step_page(browser, viewport={"width": 1280, "height": 800})
        open_game(page, server.url)
        live = page.evaluate(RECORD_JS, {"dailyKey": daily_key, "botMs": BOT_MS})

        page2 = new_fixed_step_page(browser, viewport={"width": 1280, "height": 800})
        open_game(page2, server.url)
        replayed = page2.evaluate(REPLAY_DAILY_JS, live["replay"])
        browser.close()

    print(f"live:   score={live['score']} cleared={live['cleared']} challenge={live['challengeId']}")
    print(f"replay: {replayed}")
    if replayed["score"] != live["score"]:
        raise SystemExit("Replayed score differs from the live run; not writing the fixture.")

    replay = live["replay"]
    replay.pop("recordedAt", None)  # keep the fixture byte-stable across regenerations
    replay["expect"] = {"finalScore": replayed["score"], "tolerance": 0}
    path = os.path.join(FIXTURES, f"golden_daily_{daily_key}.ccreplay")
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(format_replay(replay))
    print(f"wrote {path} ({len(replay['events'])} events)")


if __name__ == "__main__":
    main()
