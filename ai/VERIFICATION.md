# Independent NPC experiment — verification guide

Status: experimental standalone ambient garden and educational walking-curve demo. Not integrated with live matches, not a competitive AI, not deployed.

## Run locally from a full checkout

- Use Node.js 20+ and Python 3.
- Run `node --test tests/ai-*.test.mjs` for the synthetic tests.
- Run `node tests/ai-garden-benchmark.mjs` for the synthetic population benchmark.
- Serve the repository using `python -m http.server 8080` on a trusted local network (or bind to 127.0.0.1).
- Open `http://127.0.0.1:8080/ai/preview.html` for the mannequin garden.
- Open `http://127.0.0.1:8080/ai/animation-study.html` for the 2D curve comparison.
- Optional: with Playwright and Chromium installed, run `python tests/ai-browser-smoke.py` (2D) and `python tests/ai-garden-browser-smoke.py` (synthetic 3D garden, requires WebGL).

## Verification checklist (not yet passed in a real browser)

1. Garden: one and twelve mannequins, pause/resume, reset, three render resolutions, metrics, state panel, JSON/CSV export.
2. Animation study: invalid and valid JSON, local storage, pause/resume, narrow screen.
3. Administrator: existing authenticated admin visibility, start/stop, save/load, resume, best checkpoint, logout.
4. Check developer console, WebGL context restore, and behavior after switching tabs.
5. Local map geometry smoke test requires the repository's binary map assets. It has not been executed.

No actual game integration, P2P, production Firebase model storage, existing game avatar animation, competitive behavior, or game FPS validation is included. The model is a small neural network trained on a synthetic scalar curve only. Local storage is not a security boundary. Synthetic benchmarks exclude GPU and network costs.

## Branch-only automated checks

The `Standalone NPC experiment checks` workflow is scoped to pushes affecting the standalone experiment on `ai/navigation-stage1`. It runs the synthetic test suite and both local-browser smoke scripts on GitHub-hosted runners. It has read-only repository permissions and no publishing step. A green result is required before describing browser verification as passed. Workflow execution depends on repository Actions permissions and runner availability. No change to Pages deployment.
