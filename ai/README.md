# NPC AI stages 1–2 (experimental)
Stage 1 adds a sampled walkable 3D navigation graph and A* search. Stage 2 adds an isolated non-combat walker that reuses GameMovement, turns gradually, exposes idle/walk animation state, and stops when geometry changes or floor disappears. No game spawn, rendering, multiplayer or live game changes yet.

Use ascentGeometryQueries(THREE, world) as the geometry adapter. Build with bounded coordinates and verified foot-position seeds outside the render loop. Cache per geometry revision. Graphs are sampled grids, not polygon NavMeshes. A truncated graph is incomplete. Doors, ropes, crouching and runtime graph invalidation are not implemented. The walker currently reports blocked rather than automatically replanning.

Tests: node --test tests/ai-navigation.test.mjs tests/ai-movement.test.mjs
Actual local Ascent model smoke test (requires full repository checkout with binary map asset): node tests/ai-ascent-walk.mjs
The synthetic movement tests were executed with the repository movement physics; the real map test is added but not yet executed.

Stage 3: isolated NPC personality and bounded short-term movement memory. Experimental administrator-only settings UI uses existing admin login state and a separate module Worker to train a small 1→8→8→1 neural network on synthetic walking-speed examples; progress, stop and JSON export are available. No player tracking, combat learning, actual gameplay model inference, or Firebase model storage. UI and worker integration are not browser-tested. The real Ascent smoke test remains unexecuted. Run `node --test tests/ai-character-learning.test.mjs`.

Stage 4: `ai-ambient.mjs` joins the walker, personality, movement memory and a bounded utility-style choice of local leisure waypoints. NPCs alternate walking/resting, remember recent destinations, and pause on obstruction. Uses no player observations or competitive actions. Synthetic tests executed against repository physics; no live integration yet. Run `node --test tests/ai-ambient.test.mjs`.

Stage 5: standalone `ai/preview.html` visualizes three neutral procedural mannequins in a synthetic garden; pause/reset controls and optional local Ascent start-area geometry test. Animation cycle uses measured walking speed. Serve from a full checkout via HTTP, e.g. `python -m http.server 8080`, then open `/ai/preview.html`. No live-game integration, no existing character assets, no combat. Animation unit checks passed and preview module syntax parsed; browser and actual Ascent test have not been executed. Run `node --test tests/ai-animation.test.mjs`.

Stage 6: `ai-manager.mjs` manages only the standalone ambient preview population. Fixed 50 Hz simulation with bounded catch-up, pause/reset, population cap, and walking/resting counts. Garden preview allows 1, 3, 6, 9, or 12 mannequins; actual Ascent local preview stays at one. No inter-NPC collision avoidance, no online match integration, no measured FPS or browser verification. Manager unit tests executed in JavaScript and preview syntax parsed. Run `node --test tests/ai-manager.test.mjs`.
