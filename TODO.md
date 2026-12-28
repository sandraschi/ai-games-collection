# AI Games Collection - Actionable Backlog

**Last updated:** 2026-12-28

## Fixes and Stability

- [ ] **OpenSpiel game sweep** - Systematically test all 107+ OpenSpiel games; flag broken/non-terminal games (`quoridor`, `stones_and_gems`) in the UI and add short descriptions to `/api/game/{name}/info`.
- [ ] **Hex AI error handling** - When MoHex server (11210) is down, surface a clear connection timeout and retry UI instead of failing silently.
- [ ] **Mahjong 3D tile symbols** - Replace emoji CanvasTextures with SVG/colored shapes (and optionally a single texture atlas instead of 144 textures).
- [ ] **Consistent error UI** - Replace remaining `alert()` calls with a shared toast/modal component.

## Engine Integrations

- [ ] **Upgrade Othello/Reversi** - Wire `games/board-games/reversi.html` to `engines/edax-server.py` (port 11214) instead of local greedy AI.
- [ ] **Backgammon UI** - Build a board UI backed by `engines/gnubg-server.py` (port 11215).
- [ ] **Hex difficulty levels** - Add board size selector (7x7, 9x9, 11x11) and AI strength control.
- [ ] **Universal Game Replay (Phase 3-5)** - Wire remaining 15/17 2-player games, add per-move engine analysis and game library export.

## Parked / Needs Decision

- [ ] **Firebase Multiplayer** - Parked since 2026-08-02: refresh `ai-games-collection-mcp/firebase-service-account.json` (currently `invalid_grant`) or formally disable Firebase lobby UI. See `docs/MULTIPLAYER_STATUS.md`.
- [ ] **Uncommitted VRM/Bevy prototype** - Decide whether to keep or move `avatar-native/`, `games/avatar-viewer.html`, and `docs/3D_STACK.md` (currently untracked).
- [ ] **Docs cleanup** - Archive stale 2025 docs under `docs/` and verify `games/multiplayer/` for orphaned files.
- [ ] **Tauri/NSIS pipeline** - Audit against `mcp-central-docs/standards/TAURI_PRODUCTION_PITFALLS.md` before next desktop release.
