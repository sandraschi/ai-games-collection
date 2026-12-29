# Games Collection - Status

**Last updated:** 2026-12-29
**Version:** 2.7.0
**Branch:** `master` (single trunk)

---

## Scope and Relationship to GameCraft

`ai-games-collection` is maintained for capabilities that `gamecraft` does not cover:
- Classical AI engine wrappers (Stockfish, KataGo, YaneuraOu, Edax, GNU Backgammon, MoHex, OpenSpiel's 119 games)
- Japanese learning suite (2,500 kanji, JLPT N5-N1, flashcards)
- Public Tailscale funnel arcade (`/games/`) and FastMCP 3.2 game-analysis tools

Original 3D/2D authored games and verified game-dev pipelines live in `gamecraft`.

---

## Project Health

| Category | Status | Notes |
|----------|--------|-------|
| Static checks | Passing | `ruff check` and `web_sota` `tsc --noEmit` exit 0 |
| Unit tests | Passing (30/30) | `test_engine_input.py` and `test_orchestration_sampling.py` |
| Gateway tests | Live-server only | `tests/test_gateway.py` requires gateway running on port 10987 |
| AI Engines | 8 native + 2 Docker | Stockfish, YaneuraOu, KataGo, Edax, OpenSpiel, Pikafish, Fairy-Stockfish, Rapfi all native via `start.bat`; GNU Bg & MoHex Docker |
| New Games (2026-12-29) | 16 shipped | 12 board/arcade/puzzle/strategy games + 4 Claymation stop-motion games (`games/claymation/`) |
| MCP Server | FastMCP 3.2 | Streamable HTTP at `/mcp/`, orchestration sampling fixed (BUG-118) |
| Webapp (Vite) | React 19 + Vite 7 | Dashboard + PWA on port 10986 |
| Desktop | Tauri 2.0 + NSIS | `native/` wrapper + `run_server.py` PyInstaller entry point |
| Replay & Analysis | In progress (Phase 3) | 2/17 2-player games wired (see `docs/plan/game-replay-analysis-plan.md`) |
| Firebase Multiplayer | Parked / Blocked | Invalid service account key (`invalid_grant`); see `docs/MULTIPLAYER_STATUS.md` |

---

## Game AI Engines

| Engine | Game | Port | Transport |
|--------|------|------|-----------|
| Stockfish 16 | Chess | 11211 | Native + Docker |
| YaneuraOu V9.00 NNUE + Suisho5 | Shogi | 11212 | Native + Docker |
| KataGo 1.15.3 (RTX 4090 OpenCL) | Go | 11213 | Native + Docker |
| Edax 4.6 | Othello/Reversi | 11214 | Native + Docker |
| GNU Backgammon 1.08 | Backgammon | 11215 | Docker (Linux binary) |
| OpenSpiel 1.6.15 | 107+ games | 11216 | Native (`pip`) + Docker |
| MoHex (Fuego+Benzene) | Hex | 11210 | Docker (source build) |
| Pikafish 2026-09-06 NNUE | Xiangqi | 11351 | Native |
| Fairy-Stockfish 14 LB | 50+ Chess/Shogi variants | 11352 | Native |
| Rapfi 250615 NNUE | Gomoku / Renju | 11353 | Native |

---

## Ports

| Service | Port |
|---------|------|
| Frontend (Vite) | 10986 |
| Gateway (FastAPI + FastMCP) | 10987 |
| MoHex (Hex) | 11210 |
| Stockfish (Chess) | 11211 |
| YaneuraOu (Shogi) | 11212 |
| KataGo (Go) | 11213 |
| Edax (Othello) | 11214 |
| GNU Backgammon | 11215 |
| OpenSpiel (119 games) | 11216 |

---

## Known Issues

- **Firebase multiplayer parked**: `ai-games-collection-mcp/firebase-service-account.json` is rejected with `invalid_grant: Invalid JWT Signature` until a fresh key is downloaded from Firebase Console.
- **MoHex container build**: ~15 minutes (Fuego + Benzene compiled from source).
- **KataGo Docker**: OpenCL CPU-only; GPU passthrough is WIP.
- **YaneuraOu Docker**: ORT-CPU build (weaker than native Windows build).
