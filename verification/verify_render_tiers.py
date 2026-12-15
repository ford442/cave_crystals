"""
Verify the low-end render path and the backend labelling. Assertions only, no screenshots.

1. The HUD backend badge is always visible (no dev mode needed) and names the display
   backend and WebGPU state.
2. The ``minimal`` tier renders into a reduced backing store (75% of CSS size) while the
   canvas still fills the viewport, and switches the page to the cheap CSS (``gfx-lite``).
3. Loading the page logs neither "The AudioContext was not allowed to start" nor the WebGPU
   "No available adapters." warning.
4. Without WebGL (``--disable-webgl``): auto quality never selects ``high``; an explicit
   ``high`` blocks the frame with a banner instead of falling back silently, and pauses a
   live run; opting in (``__ALLOW_RENDER_FALLBACK__``) draws with a labelled Canvas2D
   fallback.

Waits poll page state with wait_for_function; nothing sleeps for a fixed time.
Run from repo root: python3 verification/verify_render_tiers.py
"""
import os
import sys

from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(__file__))
from server import CHROMIUM_ARGS, DistServer

VIEWPORT = {"width": 1280, "height": 800}

SET_GRAPHICS_JS = """
(mode) => {
    const select = document.querySelector('#qualitySelectStart');
    select.value = mode;
    select.dispatchEvent(new Event('change', { bubbles: true }));
}
"""

STATE_JS = """
() => {
    const g = window.game;
    const badge = document.getElementById('backendBadge');
    const canvas = g.canvas;
    return {
        quality: g.state.renderQuality,
        paused: g.state.paused,
        backend: g.renderer.postFxBackend,
        decision: g.renderer.getBackendDiagnostics().decision,
        badgeText: badge.textContent,
        badgeLevel: badge.dataset.level || '',
        badgeVisible: badge.getBoundingClientRect().height > 0
            && getComputedStyle(badge).visibility !== 'hidden',
        backingWidth: canvas.width,
        cssWidth: canvas.getBoundingClientRect().width,
        lite: document.body.classList.contains('gfx-lite'),
    };
}
"""

BAD_CONSOLE = ("AudioContext was not allowed to start", "No available adapters")


def open_page(browser, server):
    page = browser.new_context(viewport=VIEWPORT).new_page()
    page.set_default_timeout(20000)
    console = []
    errors = []
    page.on("console", lambda msg: console.append(msg.text))
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.goto(server.url, wait_until="domcontentloaded")
    page.wait_for_function("() => window.game && window.game.state")
    page.wait_for_function("() => document.getElementById('backendBadge').textContent.length > 0")
    return page, console, errors


def check_default(browser, server):
    page, console, errors = open_page(browser, server)
    state = page.evaluate(STATE_JS)
    print(f"Badge: {state['badgeText']!r} ({state['badgeLevel']})")
    assert state["badgeVisible"], "backend badge must be visible without dev mode"
    assert state["badgeText"].startswith(("Canvas2D", "WebGL2")), state["badgeText"]
    assert "WebGPU" in state["badgeText"], state["badgeText"]
    print("[pass] backend badge always visible")

    page.evaluate(SET_GRAPHICS_JS, "minimal")
    page.wait_for_function(
        f"() => window.game.canvas.width === {round(VIEWPORT['width'] * 0.75)}"
    )
    state = page.evaluate(STATE_JS)
    assert state["quality"] == "minimal"
    assert abs(state["cssWidth"] - VIEWPORT["width"]) < 1, (
        f"reduced backing store must still fill the viewport, css width {state['cssWidth']}"
    )
    assert "@75%" in state["badgeText"], state["badgeText"]
    assert state["lite"], "minimal tier should enable the cheap CSS (body.gfx-lite)"
    print(f"[pass] minimal tier renders {state['backingWidth']}px into {state['cssWidth']}px")

    page.click("#startBtn")
    page.wait_for_function("() => window.game.state.active")
    page.evaluate(SET_GRAPHICS_JS.replace("#qualitySelectStart", "#qualitySelectPause"), "high")
    page.wait_for_function(f"() => window.game.canvas.width === {VIEWPORT['width']}")
    assert not page.evaluate(STATE_JS)["lite"], "high tier must drop gfx-lite"
    print("[pass] raising quality restores the full-resolution backing store")

    noisy = [line for line in console if any(bad in line for bad in BAD_CONSOLE)]
    assert not noisy, f"unexpected console warnings: {noisy}"
    assert not errors, f"page errors: {errors}"
    print("[pass] no AudioContext / WebGPU adapter warnings on load and start")
    page.context.close()


def check_without_webgl(playwright, server):
    browser = playwright.chromium.launch(headless=True, args=[*CHROMIUM_ARGS, "--disable-webgl"])
    page, _console, errors = open_page(browser, server)

    state = page.evaluate(STATE_JS)
    assert state["quality"] != "high", "auto must not select high without WebGL2"
    assert state["badgeLevel"] == "ok" and "Canvas2D" in state["badgeText"], state["badgeText"]
    print(f"[pass] auto without WebGL2 stays on a Canvas2D tier ({state['quality']}): {state['badgeText']!r}")

    page.evaluate(SET_GRAPHICS_JS, "high")
    page.wait_for_function("() => document.getElementById('backendBadge').dataset.level === 'blocked'")
    state = page.evaluate(STATE_JS)
    assert state["backend"] == "none" and state["decision"]["blocked"], state
    assert "Allow Canvas2D fallback" in state["badgeText"], state["badgeText"]
    print("[pass] explicit high without WebGL2 blocks with an explanation instead of falling back")

    page.click("#startBtn")
    page.wait_for_function("() => window.game.state.active && window.game.state.paused")
    print("[pass] a live run pauses while the frame is blocked")

    page.evaluate("() => { window.__ALLOW_RENDER_FALLBACK__ = true; }")
    page.wait_for_function("() => document.getElementById('backendBadge').dataset.level === 'fallback'")
    state = page.evaluate(STATE_JS)
    assert state["backend"] == "canvas2d" and state["decision"]["fallback"], state
    assert "FALLBACK" in state["badgeText"], state["badgeText"]
    print(f"[pass] opted-in fallback is labelled: {state['badgeText']!r}")

    # Leave the slow software HIGH+Canvas2D path before closing.
    page.evaluate(SET_GRAPHICS_JS.replace("#qualitySelectStart", "#qualitySelectPause"), "minimal")
    assert not errors, f"page errors: {errors}"
    browser.close()


def run():
    print("verify_render_tiers: starting")
    with DistServer() as server:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
            check_default(browser, server)
            browser.close()
            check_without_webgl(p, server)
    print("verify_render_tiers: PASS")


if __name__ == "__main__":
    run()
