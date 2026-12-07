"""Standalone abstract points educational UI smoke test; no live Firebase."""
import functools
import http.server
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        try:
            page = browser.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"http://127.0.0.1:{server.server_port}/ai/strategy-study.html")
            expect(page.locator("#cloud-latest")).to_be_disabled()
            page.locator("#episodes").fill("100")
            page.locator("#repeat-runs").fill("2")
            page.locator("#repeat-train").click()
            expect(page.locator("#repeat-result")).to_contain_text("별도 평가 1500경기")
            expect(page.locator("#policy-comparison")).to_contain_text("항상 균형")
            page.locator("#remaining").fill("4")
            page.locator("#difference").fill("1")
            expect(page.locator("#choose")).to_be_disabled()
            page.locator("#difference").fill("0")
            expect(page.locator("#choose")).to_be_enabled()
            page.reload()
            expect(page.locator("#results")).to_contain_text("누적 학습: 100회")
            assert not errors, errors
            print("Standalone abstract points browser smoke passed")
        finally:
            browser.close()
finally:
    server.shutdown()
    server.server_close()
