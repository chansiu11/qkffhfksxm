"""Optional real-browser smoke check for the standalone 2D educational demo.
Requires Python Playwright and a locally installed Chromium.
Run from repository root: python tests/ai-browser-smoke.py
Set CHROMIUM_PATH if using a system Chromium instead of Playwright's browser.
"""
import functools
import http.server
import json
import os
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
server = http.server.ThreadingHTTPServer(
    ("127.0.0.1", 0),
    functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(root)),
)
threading.Thread(target=server.serve_forever, daemon=True).start()
model = {
    "version": 1, "kind": "synthetic-walk-curve", "layers": [1, 8, 8, 1],
    "weights": [[[0] for _ in range(8)], [[0]*8 for _ in range(8)], [[0]*8]],
    "biases": [[0]*8, [0]*8, [.5]],
    "initialLoss": 1, "finalLoss": .2, "history": [{"epoch": 5, "loss": .2}],
}
try:
    with sync_playwright() as p:
        options = {}
        if os.environ.get("CHROMIUM_PATH"):
            options["executable_path"] = os.environ["CHROMIUM_PATH"]
        browser = p.chromium.launch(**options)
        try:
            page = browser.new_page(viewport={"width": 390, "height": 844})
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(f"http://127.0.0.1:{server.server_port}/ai/animation-study.html")
            page.wait_for_function("/FPS [1-9]/.test(document.querySelector('#metrics').textContent)")
            page.locator("#local").click()
            expect(page.locator("#status")).to_have_text("저장된 모델 없음")
            page.locator("#file").set_input_files({"name": "invalid.json", "mimeType": "application/json", "buffer": b"{}"})
            expect(page.locator("#status")).to_have_text("지원하지 않는 모델")
            page.locator("#file").set_input_files({"name": "model.json", "mimeType": "application/json", "buffer": json.dumps(model).encode()})
            expect(page.locator("#status")).to_contain_text("모델 불러오기 완료")
            page.evaluate('(m)=>localStorage.setItem("ambient-walk-curve-v1",JSON.stringify(m))', model)
            page.reload()
            page.locator("#local").click()
            expect(page.locator("#status")).to_contain_text("모델 불러오기 완료")
            page.locator("#pause").click()
            expect(page.locator("#metrics")).to_have_text("일시정지")
            before = page.locator("#stage").evaluate("(c)=>c.toDataURL()")
            page.wait_for_timeout(180)
            assert before == page.locator("#stage").evaluate("(c)=>c.toDataURL()")
            page.locator("#pause").click()
            page.wait_for_function("/FPS [1-9]/.test(document.querySelector('#metrics').textContent)")
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
            assert not errors, errors
            print("2D browser smoke checks passed")
        finally:
            browser.close()
finally:
    server.shutdown()
    server.server_close()
