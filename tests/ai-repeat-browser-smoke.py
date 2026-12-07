"""Bounded real Chromium repeat test with real synthetic workers and an in-memory cloud.
No production administrator credentials, live match data or Firebase writes.
"""
import functools
import http.server
import os
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright, expect

cycles = int(os.environ.get('AI_REPEAT_CYCLES', '12'))
if not 3 <= cycles <= 30:
    raise ValueError('AI_REPEAT_CYCLES must be between 3 and 30')
root = Path(__file__).resolve().parents[1]
server = http.server.ThreadingHTTPServer(
    ("127.0.0.1", 0),
    functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(root)),
)
threading.Thread(target=server.serve_forever, daemon=True).start()
fixture = """<!doctype html><html lang="ko"><meta charset="utf-8">
<div id="crosshair-settings"><div></div></div>
<script>
const counters={created:0,terminated:0,active:0,maxActive:0,writes:0};
const models=new Map();
const NativeWorker=window.Worker;
window.Worker=class extends NativeWorker{
 constructor(...args){super(...args);this.closedByFixture=false;counters.created++;
 counters.active++;counters.maxActive=Math.max(counters.maxActive,counters.active);}
 terminate(){if(!this.closedByFixture){this.closedByFixture=true;counters.terminated++;counters.active--;}
 return super.terminate();}
};
window.gameBugReports={
 isAdmin:()=>true,
 async publishAIModel(kind,latest,best){
  await new Promise(resolve=>setTimeout(resolve,20));
  models.set(kind+'/latest',structuredClone(latest));
  const prior=models.get(kind+'/best');
  const score=m=>kind==='walking'?m.finalLoss:1-(m.after.wins+.5*m.after.ties)/m.after.episodes;
  if(!prior||score(best)<score(prior))models.set(kind+'/best',structuredClone(best));
  counters.writes++;
 },
 async loadAIModel(kind,slot){return structuredClone(models.get(kind+'/'+slot)??null);}
};
window.fixtureCounters=()=>({...counters});
</script><script type="module" src="../ai/ai-admin-ui.mjs"></script></html>"""
try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        try:
            page = browser.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            url = f"http://127.0.0.1:{server.server_port}/tests/ai-repeat-fixture.html"
            page.route(url, lambda route: route.fulfill(content_type="text/html", body=fixture))
            page.goto(url)
            panel = page.locator("#admin-ai-settings")
            expect(panel).to_be_visible()
            panel.locator("summary").click()
            expect(panel.locator("[data-auto]")).to_be_checked()
            cdp = page.context.new_cdp_session(page)
            cdp.send("HeapProfiler.collectGarbage")
            before = cdp.send("Runtime.getHeapUsage")["usedSize"]
            heap_samples = [{"cycle": 0, "bytes": before}]
            panel.locator("[data-start]").click()
            for target in range(3, cycles, 3):
                page.wait_for_function("""target => {
                    const text=document.querySelector('[data-repeat-metrics]').textContent;
                    return Number(text.match(/확인 주기: ([0-9]+)/)?.[1]??0)>=target;
                }""", arg=target, timeout=180000)
                cdp.send("HeapProfiler.collectGarbage")
                heap_samples.append({"cycle": target, "bytes": cdp.send("Runtime.getHeapUsage")["usedSize"]})
            page.wait_for_function("""target => {
                const text=document.querySelector('[data-repeat-metrics]').textContent;
                const completed=Number(text.match(/확인 주기: ([0-9]+)/)?.[1]??0);
                if(completed<target)return false;
                document.querySelector('[data-stop]').click();
                return true;
            }""", arg=cycles, timeout=180000)
            expect(panel.locator("[data-start]")).to_be_enabled()
            count = page.evaluate("fixtureCounters()")
            assert count["created"] == 2 * cycles, count
            assert count["active"] == 0 and count["created"] == count["terminated"], count
            assert count["maxActive"] == 1, count
            assert count["writes"] >= 2 * cycles, count
            page.wait_for_timeout(1300)
            assert page.evaluate("fixtureCounters()") == count
            panel.locator("[data-cloud-check]").click()
            expect(panel.locator("[data-cloud-check-result]")).to_contain_text("포인트 최고: 읽기 및 형식 검증 성공")
            report = panel.locator("[data-cloud-check-result]").inner_text()
            assert report.count("기기와 일치") == 4, report
            saved = page.evaluate("""() => Object.fromEntries([
                'ambient-walk-curve-v1','ambient-walk-curve-best-v1',
                'abstract-points-strategy-v1','abstract-points-strategy-best-v1'
            ].map(k=>[k,JSON.parse(localStorage.getItem(k))]))""")
            assert saved["ambient-walk-curve-v1"]["history"][-1]["epoch"] == 500
            assert saved["abstract-points-strategy-v1"]["episodes"] == 20000
            cdp.send("HeapProfiler.collectGarbage")
            after = cdp.send("Runtime.getHeapUsage")["usedSize"]
            heap_samples.append({"cycle": cycles, "bytes": after})
            print(f"Real Chromium repeat checks passed: {count}; completed cycles={cycles}")
            print(f"Page heap samples after garbage collection: {heap_samples} (diagnostic only)")
            assert not errors, errors
        finally:
            browser.close()
finally:
    server.shutdown()
    server.server_close()
