# NPC AI stages 1–2 (experimental)
Stage 1 adds a sampled walkable 3D navigation graph and A* search. Stage 2 adds an isolated non-combat walker that reuses GameMovement, turns gradually, exposes idle/walk animation state, and stops when geometry changes or floor disappears. No game spawn, rendering, multiplayer or live game changes yet.

Use ascentGeometryQueries(THREE, world) as the geometry adapter. Build with bounded coordinates and verified foot-position seeds outside the render loop. Cache per geometry revision. Graphs are sampled grids, not polygon NavMeshes. A truncated graph is incomplete. Doors, ropes, crouching and runtime graph invalidation are not implemented. The walker currently reports blocked rather than automatically replanning.

Tests: node --test tests/ai-navigation.test.mjs tests/ai-movement.test.mjs
Actual local Ascent model smoke test (requires full repository checkout with binary map asset): node tests/ai-ascent-walk.mjs
The synthetic movement tests were executed with the repository movement physics; the real map test is added but not yet executed.
