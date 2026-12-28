#!/usr/bin/env python3
"""Real Rapfi Gomoku/Renju NNUE Server - Gomocup protocol."""

import argparse
import asyncio
import logging
import os
import re
import subprocess
import sys
import threading
from pathlib import Path

import aiohttp_cors
from aiohttp import web

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from engine_input import whole_number

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    handlers=[logging.StreamHandler()],
)
logger = logging.getLogger("rapfi_server")

_ENGINES_DIR = Path(__file__).resolve().parent
_DEFAULT_EXE = _ENGINES_DIR / "rapfi" / "pbrain-rapfi-windows-avx2.exe"
_COORD_RE = re.compile(r"^(\d+),(\d+)$")


def _find_binary() -> str:
    env_path = os.environ.get("RAPFI_PATH")
    if env_path and Path(env_path).is_file():
        return env_path
    candidates = [
        _DEFAULT_EXE,
        _ENGINES_DIR / "rapfi" / "pbrain-rapfi-windows-sse.exe",
        _ENGINES_DIR / "rapfi" / "pbrain-rapfi-linux-clang-avx2",
    ]
    for path in candidates:
        if path.is_file():
            return str(path.resolve())
    return str(_DEFAULT_EXE)


class RapfiEngine:
    """Runs Rapfi via Gomocup BOARD command (stateless per request, zero desync)."""

    def __init__(self, path: str):
        self.path = path
        self.lock = threading.Lock()

    def is_ready(self) -> bool:
        return Path(self.path).is_file()

    def get_best_move(
        self,
        board_size: int,
        stones: list[tuple[int, int, int]],
        timeout_ms: int = 1000,
        rule: int = 0,
    ) -> tuple[int, int]:
        """Return (x, y) from Rapfi.

        stones: list of (x, y, field) where field is 1 (AI's own stone) or 2 (opponent stone).
        rule: 0=freestyle, 1=standard (exact 5), 4=renju.
        """
        with self.lock:
            if not Path(self.path).is_file():
                raise RuntimeError("Rapfi binary not available")
            lines = [
                f"START {board_size}",
                f"INFO timeout_turn {timeout_ms}",
                f"INFO rule {rule}",
            ]
            if not stones:
                lines.append("BEGIN")
            else:
                lines.append("BOARD")
                for x, y, field in stones:
                    lines.append(f"{x},{y},{field}")
                lines.append("DONE")
            lines.append("END")

            result = subprocess.run(
                [self.path],
                input="\n".join(lines) + "\n",
                capture_output=True,
                text=True,
                cwd=str(Path(self.path).resolve().parent),
                timeout=max(10, timeout_ms // 1000 + 8),
            )
            for raw in reversed(result.stdout.splitlines()):
                m = _COORD_RE.match(raw.strip())
                if m:
                    return int(m.group(1)), int(m.group(2))
            raise RuntimeError(
                "Rapfi returned no move: " + " | ".join(result.stdout.strip().splitlines()[-5:])
            )


rapfi_engine = RapfiEngine(_find_binary())


async def handle_move(request: web.Request) -> web.Response:
    try:
        data = await request.json()
        board_size = whole_number(data.get("board_size", 15), 5, 22)
        timeout_ms = whole_number(data.get("timeout_ms", 1000), 100, 5000)
        rule = whole_number(data.get("rule", 0), 0, 4)

        stones: list[tuple[int, int, int]] = []
        if "stones" in data and isinstance(data["stones"], list):
            for entry in data["stones"]:
                x = whole_number(entry["x"], 0, board_size - 1)
                y = whole_number(entry["y"], 0, board_size - 1)
                field = whole_number(entry["player"], 1, 2)
                stones.append((x, y, field))
        elif "board" in data and isinstance(data["board"], list):
            # 2D board array: 0=empty, ai_player -> 1, opponent -> 2
            ai_player = whole_number(data.get("ai_player", 2), 1, 2)
            for row_idx, row in enumerate(data["board"][:board_size]):
                for col_idx, cell in enumerate(row[:board_size]):
                    if cell in (1, 2):
                        field = 1 if cell == ai_player else 2
                        stones.append((col_idx, row_idx, field))

        x, y = await asyncio.to_thread(rapfi_engine.get_best_move, board_size, stones, timeout_ms, rule)
        return web.json_response(
            {
                "success": True,
                "x": x,
                "y": y,
                "row": y,
                "col": x,
                "engine": "Rapfi NNUE (250615)",
            }
        )
    except (ValueError, KeyError, TypeError) as e:
        return web.json_response({"success": False, "error": str(e)}, status=400)
    except Exception as e:
        logger.error(f"Error in handle_move: {e}")
        return web.json_response({"success": False, "error": str(e)}, status=500)


async def handle_status(request: web.Request) -> web.Response:
    ready = rapfi_engine.is_ready()
    return web.json_response(
        {
            "status": "online" if ready else "error",
            "ready": ready,
            "engine": "Rapfi NNUE",
            "version": "250615",
            "game": "Gomoku/Renju",
        }
    )


async def create_app() -> web.Application:
    app = web.Application()
    cors = aiohttp_cors.setup(
        app,
        defaults={
            "*": aiohttp_cors.ResourceOptions(
                allow_credentials=True,
                expose_headers="*",
                allow_headers="*",
                allow_methods="*",
            )
        },
    )
    app.router.add_post("/api/move", handle_move)
    app.router.add_get("/api/status", handle_status)
    for route in list(app.router.routes()):
        cors.add(route)
    return app


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Rapfi Gomoku Server")
    parser.add_argument(
        "--port",
        type=int,
        default=int(os.environ.get("RAPFI_PORT", 11353)),
    )
    args = parser.parse_args()
    app = asyncio.run(create_app())
    web.run_app(app, host=os.environ.get("RAPFI_HOST", "127.0.0.1"), port=args.port)
