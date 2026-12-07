# Independent NPC experiment — verification guide

Status: experimental standalone ambient garden and educational walking-curve demo. Not integrated with live matches, not a competitive AI. Source is merged into main; publication must be verified separately.

## Run locally from a full checkout

- Use Node.js 20+ and Python 3.
- Run `node --test tests/ai-*.test.mjs` for the synthetic tests.
- Run `node tests/ai-garden-benchmark.mjs` for the synthetic population benchmark.
- Serve the repository using `python -m http.server 8080` on a trusted local network (or bind to 127.0.0.1).
- Open `http://127.0.0.1:8080/ai/preview.html` for the mannequin garden.
- Open `http://127.0.0.1:8080/ai/animation-study.html` for the 2D curve comparison.
- Optional: with Playwright and Chromium installed, run `python tests/ai-browser-smoke.py` (2D) and `python tests/ai-garden-browser-smoke.py` (synthetic 3D garden, requires WebGL).

## Verification checklist and results

1. Passed in Chromium: Garden: one and twelve mannequins, pause/resume, reset, three render resolutions, metrics, state panel, JSON/CSV export.
2. Passed in Chromium: Animation study: invalid and valid JSON, local storage, pause/resume, narrow screen.
3. Passed in Chromium and Node mock tests: educational training menu, actual module Worker, best checkpoint selection, model save/export/load, resume and simulated access revocation. The browser uses a test-only HTML response and simulated access state. This does not verify real Firebase authorization.
4. Browser smoke tests checked page errors. WebGL context restore and tab-switch behavior still need dedicated runtime checks.
5. Local map geometry smoke test requires the repository's binary map assets. It has not been executed.

No actual game integration, P2P, production Firebase model storage, existing game avatar animation, competitive behavior, or game FPS validation is included. The model is a small neural network trained on a synthetic scalar curve only. Local storage is not a security boundary. Synthetic benchmarks exclude GPU and network costs.

## Branch-only automated checks

The `Standalone NPC experiment checks` workflow is scoped to pushes affecting the standalone experiment on `ai/navigation-stage1` and `main`. It runs the synthetic test suite and both local-browser smoke scripts on GitHub-hosted runners. It has read-only repository permissions and no publishing step. A green result is required before describing browser verification as passed. Workflow execution depends on repository Actions permissions and runner availability. The automated test workflow does not publish Pages.

## Confirmed baseline

Commit `8d947ea2f299a3aed17b33ded32acbc7278ae761`, Actions run `47813051639`: completed successfully, Node.js 60 passed / 0 failed, 2D and synthetic 3D Chromium smoke tests passed. Commit `365fa2507fd7ebfcbbf0abd42fc31a3c6fd881a4`, Actions run `47813790672`: completed successfully, Node.js 60 passed / 0 failed; 2D animation study, test-only educational training menu and synthetic 3D garden Chromium smoke checks all passed. No main branch or site deployment.

## Handoff

The standalone non-combat garden and synthetic scalar-curve educational demonstration have reached their planned baseline. The tested implementation is retained in the experimental branch. This handoff changes documentation only; the verified source and tests are unchanged. The workflow may run again for this documentation commit. Outstanding checks (actual Firebase authorization, explicit context-loss/tab lifecycle tests and map assets) are outside the verified baseline. No claim of live match readiness or actual gameplay inference is made.

## Main branch and Pages packaging

Main commit `bbbded861dd17ed08f6dd81b70d749247c273cec`, Actions run `47815088678`: all synthetic and browser jobs completed successfully. The manual Pages workflow now includes the standalone experiment's HTML/ES modules and existing admin-menu script plus map loader, and checks their presence before uploading the Pages artifact. The existing manual deployment trigger remains unchanged. No production deployment was requested through a workflow dispatch by this change; a successful live deployment and actual Firebase authorization still need independent verification. After an authorized manual Pages deployment, the standalone pages are under `/ai/preview.html` and `/ai/animation-study.html`. The educational model remains local and is not connected to match behavior.

## Local cosmetic animation link

A saved synthetic walking-curve model can adjust only the existing offline mannequin/character walk clip's playback rate by at most 0.08. Missing, invalid or deleted models retain the original visual rate. Online mode, range, non-walk clips, actual position, hitboxes and decisions are unchanged. The existing game logic is not trained or replaced. The new helper has three unit checks; complete live site testing remains outstanding.

## Educational points strategy study

`ai/strategy-study.html` provides a tabular reinforcement-learning demo for an abstract eight-turn resource-allocation contest. It uses synthetic score, turn and point-budget states, three abstract spending choices and a terminal score reward. It can train and export a separate model; it does not replace the game AI, learn from actual matches or control in-game behavior. The user requested implementation before verification, so browser and learning evaluation checks remain pending.

## Firebase educational model storage

The existing admin grant gates `aiModels/walking/{latest,best}` and `aiModels/abstractStrategy/{latest,best}`. Models are validated JSON strings with bounded size and metadata. Latest is replaced on save; best uses a transaction and lower validation loss (walking) or lower synthetic points-contest loss score. A coalescing queue prevents overlapping writes from the same UI. Walking checkpoints are generated every 100 epochs and at completion; abstract points checkpoints every 100 episodes and at completion; intermediate network writes may be coalesced. Models remain local on network errors. The strategy page needs to be opened in the admin settings embedded panel for Firebase access. No actual match data or real gameplay strategy is uploaded. Merge the `aiModels` rules into the existing console rules, preserving the configured private verifier, before using cloud features. Live Firebase validation and full browser testing are not yet performed.

## Shared educational training coordinator

The administrator overview displays lifecycle, progress, model schema version, training count, score and storage status for each of the two independent educational models. Within one admin page only one worker training job can acquire the shared lease; stop, completion, error, iframe closure and logout release it. The separate public demonstration retains an independent coordinator. This is not a cross-device lock or a live match AI manager. Existing Firebase rules and gameplay logic are unchanged. Full browser and live Firebase tests remain pending.

## Abstract points state representation

Stage 8 adds a shared state normalizer for the independent eight-turn synthetic points contest. It validates integer fields and the score/round parity invariant, derives score totals and display progress, and supports score-based state entry. The existing table dimensions, model format and Firebase paths remain unchanged. No live game state is read. Browser integration is pending final verification.

## Ambient mannequin lifecycle (stage 9)

A finite-state lifecycle now tracks waiting, walking, resting, blocked, yielding and no-route states in the existing isolated mannequin preview. It records simulation-clock state durations and bounded transition history, and exposes summary information to the diagnostics panel. The legacy walk/rest mode is retained for existing consumers; path choice, speeds, collision rules and game logic are unchanged. The unit test file was added; full execution and browser verification are deferred.

## Stage 10: abstract policy comparison

The standalone points experiment compares the saved learned policy with two fixed reference policies using exact finite-horizon probability calculations under the existing synthetic rules. The UI reports conditional win/tie/loss probabilities and expected final point difference. This is not actual match prediction; the training format, Firebase paths and live game behavior remain unchanged. Evaluation tests were added; full execution and browser verification remain deferred.

## Stage 11: repeated synthetic points study

The abstract points study can train 2–5 independent models using distinct deterministic training seeds and at most 20,000 total simulated episodes. Each trial selects its validation checkpoint; the winning trial is chosen solely by the existing validation score. Three separate fixed evaluation seeds (500 games each by default) provide a report-only held-out estimate of the selected model. The report does not alter the existing model schema or cloud ranking. Only the selected model is stored when the batch completes; stopping the batch preserves the previous saved model. The study is independent of actual game matches. Full runtime and Firebase verification remain pending.

## Stage 12: ambient personality presets

The standalone synthetic garden offers natural, calm, curious, steady and mixed personality selections. Mixed assigns a deterministic repeating set of profiles to the mannequins. Presets change only bounded leisure pace, curiosity and rest tendency within existing limits; the default seeded personality is unchanged. Selecting a preset rebuilds the garden and clears its transient diagnostics. The optional local-map preview retains the original default personality. No match difficulty or competitive behavior is changed; full runtime verification is deferred.

## Stage 13: synthetic garden movement validation matrix

Run `node tests/ai-garden-validation.mjs` from a full checkout to compare five mannequin personality presets and five population sizes (25 flat synthetic garden cases, 30 simulated seconds each). Checks cover finite in-bounds positions, minimum mannequin spacing, maximum per-step displacement and walking/rest sample accounting. Completion, blocked and yielding counts are reported rather than guaranteed. Existing default benchmark inputs remain unchanged. This is not real-map navigation testing or game performance verification. The final full execution is deferred.

## Stage 14: local cosmetic playback preference

The existing offline cosmetic walk-clip link now has an administrator toggle and saved-model status. The preference is local to the browser, defaults to the previous enabled behavior, and can be disabled without deleting or changing the trained model. The cached reader refreshes within approximately one second of the next eligible playback update. Missing or inaccessible storage falls back to original playback. Actual movement, online state, match decisions and model training are unchanged. Two regression tests were added; full runtime and browser verification remain deferred.

## Stage 15: educational worker message throttling

The synthetic points learner still evaluates every 100 episodes; intermediate full model messages are delivered at most once per second and progress messages at most ten times per second. The final result (including the best checkpoint) is always delivered, independent of throttling. This reduces structured-clone work, local storage serialization and queued cloud writes on the main thread. Manual stop retains the last delivered checkpoint; rapid intermediate checkpoints may be skipped. Repeated experiments continue to save only their selected final model. No live game logic or Firebase schema changes. Syntax checks and focused deterministic gate tests were performed; full runtime, actual Firebase and device performance verification remain pending.

## Stage 16 verification coverage

The stage-15 commit `4a6bedd9` completed its synthetic GitHub Actions job successfully. Added cloud adapter round-trip and access-revocation tests using a mock database, an independent abstract-points browser smoke test, and the full 25-case garden matrix to CI. The new workflow results must be checked independently; mock tests are not Firebase security rules or production connectivity verification. Actual Firebase configuration, device FPS, real map and live game testing are outside this standalone verification.

## Continuous educational training and early autosave

The default automatic mode resumes the locally saved model and runs until the existing 500-epoch walking / 20,000-episode abstract points limit or manual stop. Unchecking auto mode restores bounded manual runs. Walking checkpoints now include the first valid epoch and every 25 cumulative epochs, plus completion; points checkpoints start at 100 episodes and retain the worker rate limit. Both save locally even without cloud connectivity, and attempt cloud writes with an active administrator bridge. The previous model is saved at resume start. This does not collect live match data or connect actual combat to training. Browser closure, logout or stopping terminates the relevant worker; pending remote writes are not guaranteed on exit. No Firebase schema changes.

## One-button educational training

With the default automatic option, the administrator start button resumes locally saved walking and standalone points models, completes the walking study up to its existing 500-epoch cap, and then launches the points worker up to 20,000 synthetic episodes. The same stop button and authorization lifecycle control both jobs. Independent checkpoint queues prevent the two model kinds from replacing each other's pending writes. A previously completed walking model is skipped. A points remainder below 100 cannot start another valid batch and is reported instead. No match or combat input is used. The page must remain open; this is not a server-side training service. Integration tests added; runtime verification pending.

## Repeating educational studies until stopped

The administrator's default automatic start now completes the current saved educational walking and abstract-points studies, then waits for both final checkpoint queues and successful local storage before a new independent cycle. Each new cycle uses a different deterministic seed and fresh models within the existing per-model limits (500 epochs / 20,000 episodes). The best models are retained separately in browser storage and by the existing Firebase best transaction; latest models represent the current cycle. A failed save or 15-second save confirmation timeout stops the loop visibly rather than discarding unconfirmed data. Stop, logout and pagehide cancel future cycles. This uses synthetic inputs only; no live match integration. Tests added; runtime verification pending.

### Repeat verification follow-up

Run 47837505987 passed all browser checks and 95 of 96 unit tests; the failed assertion sampled the promise chain before it had settled. Tests now wait for the event-loop turn, explicitly hold each mock Firebase write, and check that a failed save or logout prevents the next cycle. Progress also identifies the current cycle. Actual Firebase credentials and live server behavior are not covered by these mocks.

## Long-running lifecycle hardening

Run 47839822715 for `215a7180` passed 99/99 unit tests, 25/25 garden cases and all browser smoke checks. The follow-up adds a session confirmed-cycle counter, cancellation of pending checkpoint confirmation waiters on stop/logout/timeout, and a multi-cycle integration test with actual synthetic worker handlers and a mock cloud adapter. A simulated nonresponding save also exercises the timeout path. The models remain bounded, and each completed worker is terminated. This is a lifecycle test, not a measured long-duration heap profile or live Firebase test. New checks must be run independently.

## Deployment acceptance check

Run 47840863667 (`429db7bf`) passed 102/102 unit tests, 25/25 synthetic garden cases and all browser smoke checks, including three complete repeat cycles and simulated save timeout. Added a read-only administrator button to check all four cloud model slots and compare validated model contents against local copies without overwriting either. Differences can also reflect a newer model from a different device; they are not proof of corruption. After deployment, sign in, run the independent studies, stop after a confirmed cycle, click Firebase 저장 상태 검증 and check all four read results. Live Firebase access is not verified by the GitHub mock adapter; browser heap profiling over an extended session remains a separate check. No new Firebase rules are required.

## Synthetic curve quality acceptance

Run 47841742889 for `4e00ed12` passed 104/104 unit tests, 25/25 synthetic garden cases and all browser smoke checks, including the read-only cloud check. A new administrator button compares locally saved latest and best walking models against a simple linear baseline at 201 curve points. This is a deterministic curve approximation check, not independent real-world data or a game performance metric. No saved model or Firebase data is modified. New unit checks added; actual Firebase and extended device measurements remain pending.

## Real browser repeat acceptance

Run 47842348426 passed 106/106 unit tests, 25/25 garden cases and all browser smoke checks. Added a separate bounded Chromium acceptance check running at least three complete cycles with real synthetic Web Workers and a delayed in-memory cloud bridge. Checks include one active worker at a time, worker termination, no restart after stop, four validated cloud/local model slots, and final iteration counts. Chromium page heap before and after garbage collection is reported for diagnostics only (not a proof of no memory leak, nor worker/process total memory). This is not a live Firebase check. New browser acceptance results must be checked independently.

## Extended repeat acceptance

Run 47843125225 (`aee7e2e2`) passed all checks, including 106/106 unit tests, 25/25 garden cases and the real Chromium three-cycle test (six workers created/terminated, zero active at stop, max one concurrent, 37 mock writes; page heap 1,619,816 to 2,474,608 bytes). The follow-up extends the browser test to 12 complete cycles by default (configurable 3–30 through AI_REPEAT_CYCLES). It logs post-GC page heap samples every three cycles and verifies exactly two workers per cycle, no active workers at stop, four saved model slots and no restart. Intermediate heap samples are diagnostic and can include activity near the next cycle; they do not prove absence of leaks. This is still a bounded synthetic browser test, not production Firebase or a full device endurance profile. Actual administrator-side acceptance requires signing in, running a cycle, stopping and clicking Firebase 저장 상태 검증. No runtime training or Firebase rules changes in this follow-up.
