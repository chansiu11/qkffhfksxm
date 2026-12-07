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
            # Test-only HTML response: no production account or Firebase connection.
            training = browser.new_page(accept_downloads=True)
            training_errors = []
            training.on("pageerror", lambda error: training_errors.append(str(error)))
            fixture_url = f"http://127.0.0.1:{server.server_port}/tests/ai-training-fixture.html"
            training.route(fixture_url, lambda route: route.fulfill(
                content_type="text/html",
                body="""<!doctype html><html lang="ko"><meta charset="utf-8">
                <div id="crosshair-settings"><div></div></div>
                <script>
                let testAuthorized = false;
                window.gameBugReports = {isAdmin: () => testAuthorized};
                window.setFixtureAccess = value => {
                  testAuthorized = value;
                  document.dispatchEvent(new Event('game-admin-state-change'));
                };
                </script>
                <script type="module" src="../ai/ai-admin-ui.mjs"></script></html>"""
            ))
            training.goto(fixture_url)
            panel = training.locator("#admin-ai-settings")
            expect(panel).to_have_count(1)
            expect(panel).to_be_hidden()
            training.evaluate("setFixtureAccess(true)")
            expect(panel).to_be_visible()
            panel.locator("summary").click()
            q = panel.locator
            q("[data-auto]").uncheck()
            q("[data-epochs]").fill("10")
            q("[data-start]").click()
            expect(q("[role=status]")).to_contain_text("학습 완료")
            expect(q("progress")).to_have_js_property("value", 100)
            q("[data-best]").click()
            expect(q("[role=status]")).to_contain_text("최저 검증 오차 모델 선택")
            q("[data-local-save]").click()
            expect(q("[role=status]")).to_contain_text("저장 완료")
            saved = training.evaluate('JSON.parse(localStorage.getItem("ambient-walk-curve-v1"))')
            with training.expect_download() as download:
                q("[data-export]").click()
            exported = json.loads(Path(download.value.path()).read_text(encoding="utf-8"))
            assert saved == exported
            training.evaluate("setFixtureAccess(false)")
            expect(panel).to_be_hidden()
            training.evaluate("setFixtureAccess(true)")
            panel.locator("summary").click()
            expect(q("[data-resume]")).to_be_disabled()
            q("[data-local-load]").click()
            expect(q("[role=status]")).to_contain_text("불러오기 완료")
            q("[data-epochs]").fill("5")
            q("[data-resume]").click()
            expect(q("[role=status]")).to_contain_text("학습 완료")
            q("[data-local-save]").click()
            resumed = training.evaluate('JSON.parse(localStorage.getItem("ambient-walk-curve-v1"))')
            assert resumed["history"][-1]["epoch"] == saved["history"][-1]["epoch"] + 5
            # Revoke access in the same task before any worker response can arrive.
            training.evaluate("""() => {
                document.querySelector('[data-epochs]').value = 500;
                document.querySelector('[data-start]').click();
                setFixtureAccess(false);
            }""")
            expect(panel).to_be_hidden()
            expect(q("progress")).to_have_js_property("value", 0)
            expect(q("[data-start]")).to_be_disabled()
            assert not training_errors, training_errors
            print("Test-only training menu browser checks passed")
        finally:
            browser.close()
finally:
    server.shutdown()
    server.server_close()
