#!/usr/bin/env python3
"""Real Fairy-Stockfish Server - 50+ Chess, Shogi, and Regional Variants (UCI)."""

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
from engine_input import single_line, whole_number

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    handlers=[logging.StreamHandler()],
)
logger = logging.getLogger("fairy_stockfish_server")

_ENGINES_DIR = Path(__file__).resolve().parent
_DEFAULT_EXE = _ENGINES_DIR / "fairy-stockfish" / "fairy-stockfish-largeboard_x86-64-bmi2.exe"
_VARIANT_RE = re.compile(r"^[a-z0-9_-]{1,40}$")

POPULAR_VARIANTS = [
    "chess",
    "gardner",
    "minishogi",
    "micro",
    "losalamos",
    "crazyhouse",
    "atomic",
    "antichess",
    "horde",
    "3check",
    "5check",
    "kingofthehill",
    "makruk",
    "xiangqi",
    "janggi",
    "shogi",
    "sittuyin",
    "capablanca",
    "seirawan",
]


def _find_binary() -> str:
    env_path = os.environ.get("FAIRY_STOCKFISH_PATH")
    if env_path and Path(env_path).is_file():
        return env_path
    candidates = [
        _DEFAULT_EXE,
        _ENGINES_DIR / "fairy-stockfish" / "fairy-stockfish-largeboard_x86-64-modern.exe",
        _ENGINES_DIR / "fairy-stockfish" / "fairy-stockfish.exe",
    ]
    for path in candidates:
        if path.is_file():
            return str(path.resolve())
    return str(_DEFAULT_EXE)


class FairyStockfishEngine:
    """Manages persistent Fairy-Stockfish UCI process with variant switching."""

    def __init__(self, path: str):
        self.path = path
        self.process: subprocess.Popen | None = None
        self.lock = threading.Lock()
        self.current_variant = "chess"

    def start(self) -> None:
        if self.process is not None and self.process.poll() is not None:
            self.process = None
        if self.process is None and Path(self.path).is_file():
            self.process = subprocess.Popen(
                [self.path],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                text=True,
                bufsize=1,
                cwd=str(Path(self.path).resolve().parent),
            )
            self._send("uci")
            self._read_until("uciok")
            self._sync()
            self.current_variant = "chess"
            logger.info("Fairy-Stockfish started successfully")

    def stop(self) -> None:
        if self.process:
            try:
                self._send("quit")
                self.process.terminate()
                self.process.wait(timeout=5)
            except Exception:
                self.process.kill()
            self.process = None

    def _send(self, cmd: str) -> None:
        if self.process and self.process.stdin:
            self.process.stdin.write(cmd + "\n")
            self.process.stdin.flush()

    def _read_until(self, keyword: str) -> str:
        assert self.process and self.process.stdout
        for line in self.process.stdout:
            if line.split()[:1] == [keyword]:
                return line.strip()
        raise RuntimeError("Fairy-Stockfish stopped unexpectedly")

    def _sync(self) -> None:
        self._send("isready")
        self._read_until("readyok")

    def is_ready(self) -> bool:
        with self.lock:
            self.start()
            if not self.process:
                return False
            self._sync()
            return True

    def get_best_move(
        self, fen: str, variant: str = "chess", skill: int = 10, movetime: int = 1000
    ) -> str:
        if not _VARIANT_RE.match(variant):
            raise ValueError(f"invalid variant name: {variant}")
        with self.lock:
            self.start()
            if not self.process:
                raise RuntimeError("Fairy-Stockfish binary not available")
            if variant != self.current_variant:
                self._send(f"setoption name UCI_Variant value {variant}")
                self._sync()
                self.current_variant = variant
            self._send(f"setoption name Skill Level value {min(20, max(0, skill))}")
            self._sync()
            if fen == "startpos":
                self._send("position startpos")
            else:
                self._send(f"position fen {fen}")
            self._send(f"go movetime {movetime}")
            line = self._read_until("bestmove")
            move = line.split()[1]
            if move == "(none)":
                raise ValueError("no legal move, the game is over")
            return move


fairy_engine = FairyStockfishEngine(_find_binary())


async def handle_move(request: web.Request) -> web.Response:
    try:
        data = await request.json()
        raw_fen = str(data.get("fen", "startpos")).strip()
        fen = "startpos" if raw_fen == "startpos" else single_line(raw_fen, 160)
        variant = str(data.get("variant", "chess")).strip().lower()
        skill = whole_number(data.get("skill", data.get("depth", 10)), 0, 20)
        movetime = whole_number(data.get("movetime", 1000), 50, 5000)
        move = await asyncio.to_thread(fairy_engine.get_best_move, fen, variant, skill, movetime)
        return web.json_response(
            {
                "success": True,
                "move": move,
                "variant": variant,
                "engine": "Fairy-Stockfish 14 LB",
            }
        )
    except (ValueError, AttributeError) as e:
        return web.json_response({"success": False, "error": str(e)}, status=400)
    except Exception as e:
        logger.error(f"Error in handle_move: {e}")
        return web.json_response({"success": False, "error": str(e)}, status=500)


async def handle_variants(request: web.Request) -> web.Response:
    return web.json_response({"variants": POPULAR_VARIANTS})


async def handle_status(request: web.Request) -> web.Response:
    try:
        ready = await asyncio.to_thread(fairy_engine.is_ready)
        return web.json_response(
            {
                "status": "online",
                "ready": ready,
                "engine": "Fairy-Stockfish 14 LB",
                "variants": len(POPULAR_VARIANTS),
            }
        )
    except Exception as e:
        return web.json_response({"status": "error", "ready": False, "error": str(e)})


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
    app.router.add_get("/api/variants", handle_variants)
    app.router.add_get("/api/status", handle_status)
    for route in list(app.router.routes()):
        cors.add(route)
    return app


async def shutdown_tasks(app: web.Application) -> None:
    fairy_engine.stop()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Fairy-Stockfish Variants Server")
    parser.add_argument(
        "--port",
        type=int,
        default=int(os.environ.get("FAIRY_STOCKFISH_PORT", 11352)),
    )
    args = parser.parse_args()
    app = asyncio.run(create_app())
    app.on_shutdown.append(shutdown_tasks)
    web.run_app(app, host=os.environ.get("FAIRY_STOCKFISH_HOST", "127.0.0.1"), port=args.port)
