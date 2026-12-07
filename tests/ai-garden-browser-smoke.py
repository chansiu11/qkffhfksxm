"""Optional real-browser smoke test for the standalone synthetic 3D garden.
Requires a full checkout, Python Playwright and Chromium with WebGL support.
Run: python tests/ai-garden-browser-smoke.py
"""
import csv
import functools
import http.server
import json
import os
from pathlib import Path
import re
import threading

from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
server = http.server.ThreadingHTTPServer(
    ("127.0.0.1", 0),
    functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(root)),
)
threading.Thread(target=server.serve_forever, daemon=True).start()

def seconds(page):
    return float(re.search(r"시뮬레이션 ([\d.]+)초", page.locator("#npc-metrics").inner_text())[1])

def assert_canvas_size(page):
    page.wait_for_function("""() => {
        const view = document.querySelector('#view');
        const canvas = view.querySelector('canvas');
        if (!canvas) return false;
        const a = view.getBoundingClientRect(), b = canvas.getBoundingClientRect();
        return a.height > 0 && a.width > 0 && Math.abs(a.height-b.height)<=1 && Math.abs(a.width-b.width)<=1;
    }""")

try:
    with sync_playwright() as p:
        options = {}
        if os.environ.get("CHROMIUM_PATH"):
            options["executable_path"] = os.environ["CHROMIUM_PATH"]
        browser = p.chromium.launch(**options)
        try:
            page = browser.new_page(viewport={"width": 390, "height": 844}, accept_downloads=True)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(f"http://127.0.0.1:{server.server_port}/ai/preview.html")
            expect(page.locator("#status")).to_contain_text("테스트 정원")
            expect(page.locator("#npc-metrics")).to_contain_text("NPC 3명")
            for count in ("1", "12"):
                page.locator("#npc-count").select_option(count)
                expect(page.locator("#npc-metrics")).to_contain_text(f"NPC {count}명")
                expect(page.locator("#trace-select option")).to_have_count(int(count))
            for mode in ("low", "balanced", "high"):
                page.locator("#render-quality").select_option(mode)
                assert_canvas_size(page)
            page.locator("#trace-panel summary").click()
            assert_canvas_size(page)
            page.locator("#trace-select").select_option("npc-11")
            expect(page.locator("#trace-text")).to_contain_text("현재:")
            page.locator("#toggle").click()
            expect(page.locator("#toggle")).to_have_text("계속")
            page.wait_for_timeout(650)
            before = seconds(page)
            page.wait_for_timeout(650)
            assert seconds(page) == before
            with page.expect_download() as download:
                page.locator("#trace-json").click()
            report = json.loads(Path(download.value.path()).read_text(encoding="utf-8"))
            assert report["kind"] == "synthetic-garden-diagnostics"
            assert len(report["mannequins"]) == 12
            with page.expect_download() as download:
                page.locator("#trace-csv").click()
            rows = list(csv.DictReader(Path(download.value.path()).read_text(encoding="utf-8").splitlines()))
            assert len(rows) == 12
            page.locator("#reset").click()
            expect(page.locator("#npc-metrics")).to_contain_text("시뮬레이션 0.0초")
            page.locator("#toggle").click()
            page.wait_for_function("""() => {
                const match = document.querySelector('#npc-metrics').textContent.match(/시뮬레이션 ([\d.]+)초/);
                return match && Number(match[1]) > 0;
            }""")
            assert_canvas_size(page)
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
            assert not errors, errors
            print("3D synthetic garden browser checks passed")
        finally:
            browser.close()
finally:
    server.shutdown()
    server.server_close()
