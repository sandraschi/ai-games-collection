#!/usr/bin/env python3
"""
Real Edax 4.6 Server - Uses actual Edax Othello AI engine
"""

import argparse
import asyncio
import os
import re
import subprocess
import sys
import tempfile
import threading

import aiohttp_cors
from aiohttp import web

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import logging

from engine_input import single_line, whole_number

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    handlers=[logging.StreamHandler()],
)
logger = logging.getLogger("edax_server")

try:
    from security_middleware import get_security_stats, security_middleware
    SECURITY_ENABLED = True
except ImportError:
    logger.warning("security_middleware not found, running without security")
    SECURITY_ENABLED = False

_script_dir = os.path.dirname(os.path.abspath(__file__))
EDAX_PATH = os.environ.get(
    "EDAX_PATH",
    os.path.join(_script_dir, "..", "engines", "data", "wEdax-x86-64-v2.exe")
)


class EdaxEngine:
    """Manages Edax engine instance via subprocess per move"""

    def __init__(self, path):
        self.path = path
        self.lock = threading.Lock()
        self._check_binary()

    def _check_binary(self):
        if not os.path.isfile(self.path):
            logger.warning(f"Edax binary not found at: {self.path}")
        else:
            logger.info(f"Edax binary found at: {self.path}")

    def get_best_move(self, board_64, depth=12):
        """Run Edax -solve to get best move for a board position (64 chars + space + X/O)."""
        with self.lock:
            if not os.path.isfile(self.path):
                raise Exception("Edax engine binary not available")

            pos_line = board_64.strip()
            if len(pos_line) == 64:
                pos_line = f"{pos_line} X"

            tmp_path = None
            try:
                with tempfile.NamedTemporaryFile(
                    mode="w", suffix=".pos", delete=False, encoding="ascii"
                ) as tmp:
                    tmp.write(pos_line + "\n")
                    tmp_path = tmp.name

                result = subprocess.run(
                    [self.path, "-l", str(depth), "-solve", tmp_path],
                    capture_output=True,
                    text=True,
                    cwd=_script_dir,
                    timeout=30,
                )

                stdout = result.stdout
                move = self._parse_best_move(stdout)
                if not move:
                    raise Exception(
                        "No best move found in Edax output.\n"
                        + "\n".join(stdout.strip().splitlines()[-15:])
                    )
                return move

            except subprocess.TimeoutExpired:
                raise Exception("Edax engine timed out (30s)")
            except FileNotFoundError:
                raise Exception(f"Edax binary not found at: {self.path}")
            except Exception as e:
                logger.error(f"Error running Edax: {e}")
                raise
            finally:
                if tmp_path and os.path.exists(tmp_path):
                    os.unlink(tmp_path)

    def _parse_best_move(self, output):
        """Parse first move of principal variation from Edax -solve table."""
        for line in output.splitlines():
            m = re.match(
                r"^\s*\d+\|\s*\d+\s+[+-]?\d+\s+[\d:.]+\s+\d+\s+(?:\d+\s+)?([A-Ha-h][1-8]|ps|PS)",
                line,
            )
            if m:
                return m.group(1).lower()
            line_s = line.strip()
            if line_s.startswith("bestmove"):
                parts = line_s.split()
                if len(parts) >= 2 and parts[1] != "(none)":
                    return parts[1].lower()
        return None


edax_engine = EdaxEngine(EDAX_PATH)


async def handle_move(request):
    """Handle Othello move requests with real Edax engine"""
    try:
        data = await request.json()
        board = str(data.get("board", "")).strip()
        depth = data.get("depth", 12)

        if len(board) not in (64, 66):
            return web.json_response(
                {"success": False, "error": "Invalid board: must be 64-char string (or '<64> X/O')"},
                status=400,
            )
        board = single_line(board, 66)
        depth = whole_number(depth, 1, 30)

        move = edax_engine.get_best_move(board, depth)
        logger.info(f"Edax move for board {board[:16]}...: {move}")

        return web.json_response({
            "success": True,
            "move": move,
            "engine": "Edax 4.6",
            "strength": f"Depth {depth}",
        })

    except Exception as e:
        logger.error(f"Error in handle_move: {e}")
        return web.json_response({"success": False, "error": str(e)}, status=500)


async def handle_status(request):
    """Status endpoint"""
    try:
        test_board = (
            "---------------------------OX------XO---------------------------"
        )
        test_move = edax_engine.get_best_move(test_board, 5)
        ready = bool(test_move and len(test_move) >= 2)

        return web.json_response({
            "status": "online",
            "ready": ready,
            "engine": "Edax 4.6",
            "game": "othello",
            "strength": "Full Othello analysis",
        })
    except Exception as e:
        logger.error(f"Edax status check failed: {e}")
        return web.json_response({
            "status": "error",
            "ready": False,
            "engine": "Edax 4.6",
            "game": "othello",
            "error": str(e),
        })


async def handle_security_stats(request):
    if SECURITY_ENABLED:
        stats = get_security_stats()
        return web.json_response(stats)
    return web.json_response({"error": "Security not enabled"}, status=503)


async def create_app():
    app = web.Application()

    if SECURITY_ENABLED:
        app.middlewares.append(security_middleware)
        logger.info("Security middleware enabled: Rate limiting and authentication active")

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
    app.router.add_get("/api/security/stats", handle_security_stats)

    for route in list(app.router.routes()):
        cors.add(route)

    return app


async def startup_tasks(app):
    logger.info("Initializing Edax engine...")
    try:
        test_board = (
            "---------------------------OX------XO---------------------------"
        )
        test_move = edax_engine.get_best_move(test_board, 5)
        if test_move:
            logger.info(f"Edax engine initialized successfully (test move: {test_move})")
        else:
            logger.error("Edax engine test failed - no moves returned")
    except Exception as e:
        logger.error(f"Edax engine initialization failed: {e}")


async def shutdown_tasks(app):
    logger.info("Shutting down Edax engine...")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Edax Othello Server")
    parser.add_argument(
        "--port",
        type=int,
        default=int(os.environ.get("EDAX_PORT", 11214)),
        help="Port to run the server on",
    )
    args = parser.parse_args()

    port = args.port
    logger.info("Real Edax 4.6 Othello Server")
    logger.info(f"Starting on port {port}")
    logger.info("Using actual Edax 4.6 engine")

    app = asyncio.run(create_app())
    app.on_startup.append(startup_tasks)
    app.on_shutdown.append(shutdown_tasks)

    web.run_app(app, host=os.environ.get("EDAX_HOST", "127.0.0.1"), port=port)
