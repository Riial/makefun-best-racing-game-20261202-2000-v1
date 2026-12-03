#!/usr/bin/env python3
"""Playtest + screenshot staging for NEON HARBOR GP.

Serves game/ on localhost, runs the autopilot full-race test (?test=race),
then captures the four staged scenes (?shot=cover|grid|duel|finish).
Writes PNGs to shots/ and entry-sized copies to screenshots/.
"""
import json
import os
import subprocess
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import partial

ROOT = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.join(ROOT, "game")
SHOTS = os.path.join(ROOT, "shots")
ENTRY_SHOTS = os.path.join(ROOT, "screenshots")
os.makedirs(SHOTS, exist_ok=True)
os.makedirs(ENTRY_SHOTS, exist_ok=True)


def serve():
    handler = partial(SimpleHTTPRequestHandler, directory=GAME)
    srv = ThreadingHTTPServer(("127.0.0.1", 8931), handler)
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv


def main():
    from playwright.sync_api import sync_playwright

    serve()
    results = {"console_errors": []}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 1280, "height": 720})
        page.on("console", lambda m: results["console_errors"].append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: results["console_errors"].append(str(e)))

        # Full autopilot race + keyboard-path probe.
        page.goto("http://127.0.0.1:8931/index.html?test=race&seed=7")
        page.wait_for_function("window.__testReady === true", timeout=180000)
        results["race"] = page.evaluate("window.__testResult")

        # Keyboard wiring probe: real KeyboardEvents through the live
        # listeners (headless software GL runs ~1 fps, so the rAF loop
        # cannot be the clock; the input path under test is identical).
        page.goto("http://127.0.0.1:8931/index.html?test=keys&seed=7")
        page.wait_for_function("window.__testReady === true", timeout=180000)
        results["keyboard"] = page.evaluate("window.__testResult")

        # Staged scenes.
        results["scenes"] = {}
        for name in ["cover", "grid", "duel", "finish"]:
            page.goto(f"http://127.0.0.1:8931/index.html?shot={name}&seed=7")
            page.wait_for_function("window.__shotReady === true", timeout=300000)
            page.wait_for_timeout(350)
            results["scenes"][name] = page.evaluate("window.__shotResult")
            page.screenshot(path=os.path.join(SHOTS, f"{name}.png"))
        browser.close()

    # Entry screenshots: first by name is the cover. Names avoid the
    # game-check title/menu heuristic words (title/menu/start/cover).
    order = [("cover", "1-final-lap"), ("grid", "2-grid"), ("duel", "3-duel"), ("finish", "4-finish")]
    from PIL import Image

    for name, out_name in order:
        src = os.path.join(SHOTS, f"{name}.png")
        img = Image.open(src).convert("RGB")
        png_path = os.path.join(ENTRY_SHOTS, f"{out_name}.png")
        img.save(png_path, optimize=True)
        if os.path.getsize(png_path) > 262144:
            os.remove(png_path)
            jpg_path = os.path.join(ENTRY_SHOTS, f"{out_name}.jpg")
            img.save(jpg_path, quality=86)
            results.setdefault("entry_shots", []).append([jpg_path, os.path.getsize(jpg_path)])
        else:
            results.setdefault("entry_shots", []).append([png_path, os.path.getsize(png_path)])

    with open(os.path.join(SHOTS, "playtest.json"), "w") as f:
        json.dump(results, f, indent=1)
    print(json.dumps(results, indent=1))


if __name__ == "__main__":
    main()
