"""Record a golden campaign-level replay (verification/fixtures/golden_level_<id>.ccreplay).

Not a verification script (run_all.py only picks up verify_*.py). Run it after an intentional
change to a special crystal kind or to the level, then commit the regenerated fixture:

    npm run build
    python3 verification/generate_level_fixture.py [level-id]

A bot plays the level live (recording on) in fixed 16 ms frames. It feeds one void crystal on
purpose, then shoots whatever advances the tallest lane, until the level is cleared. The
recording is replayed in a fresh page; the fixture is written only if score, kind events and
the winning board all match the live run.
"""

import os
import sys

from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(__file__))
from fixed_step import new_fixed_step_page, open_game  # noqa: E402
from generate_daily_fixture import format_replay  # noqa: E402
from server import CHROMIUM_ARGS, DistServer  # noqa: E402
from verify_level_replay import OBSERVE_JS, REQUIRED_EVENTS, run_once  # noqa: E402

DEFAULT_LEVEL_ID = 16
SHOT_EVERY_MS = 496
FIXTURES = os.path.join(os.path.dirname(__file__), "fixtures")

RECORD_JS = """
({ levelId, everyMs }) => {
    const g = window.game;
    g.save.updateSettings({ gameMode: 'campaign', showTutorial: false });
    g.progression.levelIndex = levelId - 1;
    g.startGame();

    const advances = (c, color) => {
        if (c.kind === 'void') return color !== c.colorIdx;
        if (c.kind === 'prism') {
            const second = (c.colorIdx + c.prismOffset) % c.colorSpan;
            return (color === c.colorIdx && !(c.facets & 1)) || (color === second && !(c.facets & 2));
        }
        return c.colorIdx === color;
    };
    let fed = false;
    const pickLane = () => {
        const color = g.state.nextSporeColorIdx;
        const y = g.launcher.y;
        const H = g.renderer.height;
        const busy = new Set(g.state.spores.map((s) => s.lane));
        let best = null;
        let bestScore = -Infinity;
        let dump = null;
        let dumpGap = -Infinity;
        for (const [lane, pair] of g.state.laneMap) {
            if (!pair.top || !pair.bottom || busy.has(lane)) continue;
            // A spore grows from the launcher, so it reaches the nearer crystal first.
            const hit = y - pair.top.height <= H - pair.bottom.height - y ? pair.top : pair.bottom;
            const gap = H - pair.top.height - pair.bottom.height;
            if (!fed && hit.kind === 'void' && hit.colorIdx === color && gap > H * 0.5) {
                fed = true;
                return lane;
            }
            const open = g.boss.isBusy() && ((g.boss.vulnerableMask >>> lane) & 1) ? 150 : 0;
            if (advances(hit, color)) {
                if (open - gap > bestScore) { best = lane; bestScore = open - gap; }
            } else if (gap > dumpGap) {
                dump = lane;
                dumpGap = gap;
            }
        }
        return best ?? dump;
    };

    let t = 0;
    while (g.state.active && !window.__levelSettled() && t < 600000) {
        if (!g.progression.transitioning && t % everyMs === 0) {
            const lane = pickLane();
            if (lane !== null) {
                g.setTargetLane(lane);
                g.shootSpore();
            }
            g.activateHeldPowerUp();
        }
        g.update(16);
        t += 16;
    }
    return { replay: g.replay.recorder.export(), result: window.__levelResult() };
}
"""


def main():
    level_id = int(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_LEVEL_ID
    with DistServer() as server, sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, args=CHROMIUM_ARGS)
        page = new_fixed_step_page(browser, viewport={"width": 1280, "height": 800})
        open_game(page, server.url)
        page.evaluate(OBSERVE_JS)
        live = page.evaluate(RECORD_JS, {"levelId": level_id, "everyMs": SHOT_EVERY_MS})
        replayed = run_once(browser, server.url, live["replay"])
        browser.close()

    result = live["result"]
    seen = {event.split(":")[0] for event in result["events"]}
    print(f"live: score={result['score']} cleared={result['cleared']} events={sorted(seen)}")
    if not result["cleared"]:
        raise SystemExit("The bot did not clear the level; not writing the fixture.")
    if not REQUIRED_EVENTS <= seen:
        raise SystemExit(f"The run never saw {sorted(REQUIRED_EVENTS - seen)}; not writing the fixture.")
    if replayed != result:
        differing = [key for key in result if result[key] != replayed[key]]
        raise SystemExit(f"Playback differs from the live run in {differing}; not writing the fixture.")

    replay = live["replay"]
    replay.pop("recordedAt", None)  # keep the fixture byte-stable across regenerations
    replay["expect"] = {"finalScore": result["score"], "tolerance": 0}
    path = os.path.join(FIXTURES, f"golden_level_{level_id}.ccreplay")
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(format_replay(replay))
    print(f"wrote {path} ({len(replay['events'])} events)")


if __name__ == "__main__":
    main()
