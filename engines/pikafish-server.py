#!/usr/bin/env python3
"""Real Pikafish Xiangqi (Chinese Chess) Server - UCI + NNUE."""

import argparse
import asyncio
import logging
import os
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
logger = logging.getLogger("pikafish_server")

_ENGINES_DIR = Path(__file__).resolve().parent
_DEFAULT_EXE = _ENGINES_DIR / "pikafish" / "Pikafish-Windows-x86-64-universal.exe"


def _find_binary() -> str:
    env_path = os.environ.get("PIKAFISH_PATH")
    if env_path and Path(env_path).is_file():
        return env_path
    candidates = [
        _DEFAULT_EXE,
        _ENGINES_DIR / "pikafish" / "pikafish.exe",
        _ENGINES_DIR / "pikafish" / "Pikafish-Linux-x86-64-universal",
    ]
    for path in candidates:
        if path.is_file():
            return str(path.resolve())
    return str(_DEFAULT_EXE)


class PikafishEngine:
    """Manages persistent Pikafish UCI process."""

    def __init__(self, path: str):
        self.path = path
        self.process: subprocess.Popen | None = None
        self.lock = threading.Lock()

    def start(self) -> None:
        if self.process is not None and self.process.poll() is not None:
            logger.warning("Pikafish exited unexpectedly, restarting")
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
            logger.info("Pikafish engine started successfully")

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
        raise RuntimeError("Pikafish stopped unexpectedly")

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

    def get_best_move(self, fen: str, depth: int = 12, movetime: int = 1000) -> str:
        with self.lock:
            self.start()
            if not self.process:
                raise RuntimeError("Pikafish binary not available")
            self._sync()
            if fen == "startpos":
                self._send("position startpos")
            else:
                self._send(f"position fen {fen}")
            skill = min(20, max(0, depth))
            self._send(f"setoption name Skill Level value {skill}")
            self._send(f"go movetime {movetime}")
            line = self._read_until("bestmove")
            move = line.split()[1]
            if move == "(none)":
                raise ValueError("no legal move, the game is over")
            return move


pikafish_engine = PikafishEngine(_find_binary())


async def handle_move(request: web.Request) -> web.Response:
    try:
        data = await request.json()
        raw_fen = str(data.get("fen", "startpos")).strip()
        fen = "startpos" if raw_fen == "startpos" else single_line(raw_fen, 160)
        depth = whole_number(data.get("depth", 12), 0, 20)
        movetime = whole_number(data.get("movetime", 1000), 50, 5000)
        move = await asyncio.to_thread(pikafish_engine.get_best_move, fen, depth, movetime)
        return web.json_response(
            {
                "success": True,
                "move": move,
                "engine": "Pikafish 2026-09-06",
                "strength": f"Skill {depth}, {movetime}ms",
            }
        )
    except (ValueError, AttributeError) as e:
        return web.json_response({"success": False, "error": str(e)}, status=400)
    except Exception as e:
        logger.error(f"Error in handle_move: {e}")
        return web.json_response({"success": False, "error": str(e)}, status=500)


async def handle_status(request: web.Request) -> web.Response:
    try:
        ready = await asyncio.to_thread(pikafish_engine.is_ready)
        return web.json_response(
            {
                "status": "online",
                "ready": ready,
                "engine": "Pikafish",
                "version": "2026-09-06",
                "game": "Xiangqi",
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
    app.router.add_get("/api/status", handle_status)
    for route in list(app.router.routes()):
        cors.add(route)
    return app


async def shutdown_tasks(app: web.Application) -> None:
    pikafish_engine.stop()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Pikafish Xiangqi Server")
    parser.add_argument(
        "--port",
        type=int,
        default=int(os.environ.get("PIKAFISH_PORT", 11351)),
    )
    args = parser.parse_args()
    app = asyncio.run(create_app())
    app.on_shutdown.append(shutdown_tasks)
    web.run_app(app, host=os.environ.get("PIKAFISH_HOST", "127.0.0.1"), port=args.port)
