# NPC AI — stage 1

This branch adds a walkable 3D navigation graph builder and A* search only. It does not yet spawn NPCs or modify the live game. The graph is a sampled navigation grid, not a polygon NavMesh.

Use the existing `ascentGeometryQueries(THREE, world)` adapter as `mesh`. Supply finite world-coordinate `bounds` and known walkable `seeds` as `{x,y,z}` with foot height. Run `buildNavigation({mesh,seeds,bounds,stepHeight:0.29})` outside the render loop. Cache the result per geometry revision. `findPath(graph,startId,goalId)` returns waypoint objects, or null for invalid/unreachable destinations. `truncated` means the node budget was reached; do not treat the result as complete. Existing movement physics must still validate movement against current dynamic geometry. Doors, ropes, crouching and dynamic obstacles are not modeled yet. No real Ascent mesh run has been performed; synthetic tests only.

Run `node --test tests/ai-navigation.test.mjs`.
