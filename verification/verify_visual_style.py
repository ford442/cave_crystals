"""
Verify the "Look" (Modern / Classic) and "Debris physics" settings end to end.
Assertions only, no screenshots.

1. Both selects exist in the start menu, write the save, survive a reload, and reach
   ``game.state`` (and, after a frame, ``game.renderer.visualStyle``).
2. Classic draws the glowing spore core: on the same injected scene, the disc between 0.3x
   and 0.48x a grown spore's radius is white in Classic (the inside of its full-size halo
   gradient), while Modern covers it with the flat colour-shape cue (its own halo gradient
   never reaches past ~2 px). This is the "radial burst around a glowing core" the Classic
   look exists for.
3. Classic plays without page errors, with and without the colour-blind palette.

Driven by the fixed-step clock (see fixed_step.py), so it is deterministic.
Run from repo root: python3 verification/verify_visual_style.py
"""
import os
import sys

from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(__file__))
from fixed_step import new_fixed_step_page, open_game, reload_game, render_frame, step
from server import CHROMIUM_ARGS, DistServer

VIEWPORT = {"width": 1280, "height": 800}

SELECT_JS = """
([selector, value]) => {
    const select = document.querySelector(selector);
    if (!select) throw new Error(`missing control ${selector}`);
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
}
"""

SETTINGS_JS = """
() => ({
    stateStyle: window.game.state.visualStyle,
    stateDebris: window.game.state.debrisPhysics,
    rendererStyle: window.game.renderer.visualStyle,
    saved: JSON.parse(localStorage.getItem('cave-crystals-save') || '{}').settings || {},
    startStyle: document.querySelector('#styleSelectStart').value,
    pauseStyle: document.querySelector('#styleSelectPause').value,
    startDebris: document.querySelector('#debrisSelectStart').value,
})
"""

# Grow the first live spore to a fixed size at screen centre, clear moving clutter, and
# return how white the disc around the core is for the requested style. Drawn with renderer.draw only, so
# no update runs and both styles see the identical scene.
HALO_RING_JS = """
(style) => {
    const g = window.game;
    const s = g.state.spores[0];
    const r = 120;
    s.x = g.renderer.width / 2;
    s.y = g.renderer.height / 2;
    s.radius = r;
    s.spawnTime = -1e6;
    g.state.spores.length = 1;
    g.state.visualStyle = style;
    g.renderer.draw(g.state, g.launcher, performance.now());
    const ctx = g.renderer.ctx;
    const scale = g.canvas.width / g.renderer.width;
    let sum = 0;
    let n = 0;
    for (let a = 0; a < 64; a++) {
        const ang = (a / 64) * Math.PI * 2;
        for (const k of [0.3, 0.35, 0.4, 0.45, 0.48]) {
            const x = Math.round((s.x + Math.cos(ang) * r * k) * scale);
            const y = Math.round((s.y + Math.sin(ang) * r * k) * scale);
            const px = ctx.getImageData(x, y, 1, 1).data;
            // Darkest channel: white scores high, any saturated colour scores low.
            sum += Math.min(px[0], px[1], px[2]);
            n++;
        }
    }
    return { mean: sum / n, rendererStyle: g.renderer.visualStyle };
}
"""


def fire_until_spore(page):
    for x in (180, 520, 860, 1100, 320):
        page.mouse.move(x, 700)
        step(page, 48)
        page.mouse.click(x, 700)
        step(page, 32)
        if page.evaluate("() => window.game.state.spores.length") > 0:
            return
    raise AssertionError("no spore in flight after several shots")


def check_settings(page, server):
    page.evaluate(SELECT_JS, ["#styleSelectStart", "classic"])
    page.evaluate(SELECT_JS, ["#debrisSelectStart", "classic"])
    step(page, 16)
    s = page.evaluate(SETTINGS_JS)
    assert s["stateStyle"] == "classic", s
    assert s["stateDebris"] == "classic", s
    assert s["saved"].get("visualStyle") == "classic", s
    assert s["saved"].get("debrisPhysics") == "classic", s
    assert s["pauseStyle"] == "classic", "pause menu select must mirror the setting"

    reload_game(page)
    s = page.evaluate(SETTINGS_JS)
    assert s["stateStyle"] == "classic" and s["startStyle"] == "classic", s
    assert s["stateDebris"] == "classic" and s["startDebris"] == "classic", s
    print("[pass] Look and Debris physics persist and reach game state")


def check_halo(page):
    page.click("#startBtn")
    step(page, 400)
    fire_until_spore(page)
    modern = page.evaluate(HALO_RING_JS, "modern")
    classic = page.evaluate(HALO_RING_JS, "classic")
    print(f"Core whiteness (darkest channel): modern {modern['mean']:.1f}, classic {classic['mean']:.1f}")
    assert classic["rendererStyle"] == "classic" and modern["rendererStyle"] == "modern"
    assert classic["mean"] > 215, f"Classic spore core should be white, got {classic['mean']:.1f}"
    assert classic["mean"] > modern["mean"] + 60, (
        f"Classic core should be far whiter than Modern's (modern {modern['mean']:.1f}, "
        f"classic {classic['mean']:.1f})"
    )
    print("[pass] Classic draws the glowing spore core and halo")


def check_play(page, errors):
    page.evaluate("() => { window.game.state.visualStyle = 'classic'; }")
    for x in (120, 300, 480, 660, 840, 1020, 1180):
        page.mouse.move(x, 700)
        step(page, 64)
        page.mouse.click(x, 700)
        step(page, 160)
    # Colour-blind palette through the real setting (the checkbox's change event).
    page.evaluate(
        "() => { const c = document.querySelector('#startScreen [data-setting=\"colorBlindMode\"]');"
        " c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); }"
    )
    assert page.evaluate("() => window.game.state.colorBlindMode") is True
    step(page, 320, draw_every_frame=True)
    render_frame(page)
    assert not errors, f"page errors during classic play: {errors}"
    print("[pass] Classic plays without page errors")


def main():
    with DistServer() as server, sync_playwright() as p:
        browser = p.chromium.launch(args=CHROMIUM_ARGS)
        try:
            page = new_fixed_step_page(browser, viewport=VIEWPORT)
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            open_game(page, server.url)
            page.evaluate(
                "() => { const t = document.querySelector('#startScreen [data-setting=\"showTutorial\"]');"
                " if (t && t.checked) { t.checked = false; t.dispatchEvent(new Event('change', { bubbles: true })); } }"
            )
            check_settings(page, server)
            check_halo(page)
            check_play(page, errors)
        finally:
            browser.close()
    print("verify_visual_style: all checks passed")


if __name__ == "__main__":
    main()
