"""Game catalog discovery and browser/engine launcher tools for ai-games-collection MCP."""

from __future__ import annotations

import asyncio
import os
import re
import subprocess
import sys
import webbrowser
from pathlib import Path
from typing import Any

import aiohttp
from fastmcp import FastMCP

REPO_ROOT = Path(__file__).resolve().parents[4]
GAMES_DIR = REPO_ROOT / "games"
LOGS_DIR = REPO_ROOT / "logs"
GATEWAY_PORT = int(os.environ.get("AI_GAMES_GATEWAY_PORT", "10987"))
GATEWAY_URL = f"http://127.0.0.1:{GATEWAY_PORT}"

ENGINE_SPECS: dict[str, dict[str, Any]] = {
    "stockfish": {
        "name": "Stockfish",
        "script": "engines/stockfish-server.py",
        "port": 11211,
        "health": "/api/status",
    },
    "shogi": {
        "name": "YaneuraOu",
        "script": "engines/shogi-server.py",
        "port": 11212,
        "health": "/api/status",
    },
    "go": {
        "name": "KataGo",
        "script": "engines/go-server.py",
        "port": 11213,
        "health": "/api/status",
    },
    "edax": {
        "name": "Edax",
        "script": "engines/edax-server.py",
        "port": 11214,
        "health": "/api/status",
    },
    "openspiel": {
        "name": "OpenSpiel",
        "script": "engines/open_spiel_server.py",
        "port": 11216,
        "health": "/api/games",
    },
    "pikafish": {
        "name": "Pikafish",
        "script": "engines/pikafish-server.py",
        "port": 11351,
        "health": "/api/status",
    },
    "fairy-stockfish": {
        "name": "Fairy-Stockfish",
        "script": "engines/fairy-stockfish-server.py",
        "port": 11352,
        "health": "/api/status",
    },
    "rapfi": {
        "name": "Rapfi",
        "script": "engines/rapfi-server.py",
        "port": 11353,
        "health": "/api/status",
    },
}

SLUG_TO_ENGINE: dict[str, str] = {
    "chess": "stockfish",
    "chess-3d": "stockfish",
    "chess-clay": "stockfish",
    "shogi": "shogi",
    "go": "go",
    "reversi": "edax",
    "othello": "edax",
    "xiangqi": "pikafish",
    "fairy-arena": "fairy-stockfish",
    "gomoku": "rapfi",
}

ALIASES: dict[str, str] = {
    "othello": "reversi",
    "chinese chess": "xiangqi",
    "five in a row": "gomoku",
    "renju": "gomoku",
    "weiqi": "go",
    "baduk": "go",
    "fairy chess": "fairy-arena",
    "chess variants": "fairy-arena",
    "crazyhouse": "fairy-arena",
    "atomic chess": "fairy-arena",
    "antichess": "fairy-arena",
    "claymation": "clay-director",
    "clay": "clay-director",
    "clay chess": "chess-clay",
    "claymation chess": "chess-clay",
}

SKIP_DIRS = {"shared", "technical-tree"}
TITLE_RE = re.compile(r"<title>(.*?)</title>", re.IGNORECASE | re.DOTALL)


def _read_title(html_path: Path, fallback: str) -> str:
    try:
        head = html_path.read_text(encoding="utf-8", errors="ignore")[:2048]
        match = TITLE_RE.search(head)
        if match:
            title = re.sub(r"\s+", " ", match.group(1)).strip()
            if title:
                return title
    except OSError:
        pass
    return fallback.replace("-", " ").title()


def discover_games(
    category: str | None = None,
    query: str | None = None,
    include_education: bool = False,
) -> list[dict[str, Any]]:
    """Scan games/ for playable HTML pages and return structured catalog entries."""
    entries: list[dict[str, Any]] = []
    if not GAMES_DIR.is_dir():
        return entries

    cat_filter = category.strip().lower() if category else None
    q_filter = query.strip().lower() if query else None

    for html_path in sorted(GAMES_DIR.rglob("*.html")):
        rel = html_path.relative_to(GAMES_DIR)
        parts = rel.parts
        if any(part in SKIP_DIRS for part in parts[:-1]):
            continue
        slug = html_path.stem.lower()
        if not include_education and slug.endswith("-education"):
            continue
        cat = parts[0] if len(parts) > 1 else "root"
        if cat_filter and cat_filter not in cat.lower():
            continue
        title = _read_title(html_path, slug)
        engine_key = SLUG_TO_ENGINE.get(slug)
        if q_filter:
            haystack = f"{slug} {title} {cat} {engine_key or ''}".lower()
            if q_filter not in haystack:
                continue
        rel_url = "/games/" + "/".join(parts)
        entries.append(
            {
                "slug": slug,
                "title": title,
                "category": cat,
                "path": rel.as_posix(),
                "url": f"{GATEWAY_URL}{rel_url}",
                "engine": engine_key,
            }
        )
    return entries


def resolve_game(name: str) -> dict[str, Any] | None:
    """Resolve a user game name or slug to a catalog entry."""
    raw = name.strip().lower()
    if not raw:
        return None
    target = ALIASES.get(raw, raw).replace("_", "-").replace(" ", "-")
    all_games = discover_games(include_education=True)

    for g in all_games:
        if g["slug"] == target:
            return g
    for g in all_games:
        if g["slug"] == raw:
            return g
    for g in all_games:
        if target in g["slug"] and not g["slug"].endswith("-education"):
            return g
    for g in all_games:
        if raw in g["title"].lower() and not g["slug"].endswith("-education"):
            return g
    return None


def _python_exe() -> str:
    venv_py = REPO_ROOT / ".venv" / "Scripts" / "python.exe"
    if venv_py.is_file():
        return str(venv_py)
    return sys.executable


async def _is_http_ready(url: str, timeout_s: float = 1.5) -> bool:
    try:
        async with (
            aiohttp.ClientSession() as session,
            session.get(url, timeout=aiohttp.ClientTimeout(total=timeout_s)) as resp,
        ):
            return resp.status == 200
    except Exception:
        return False


def _spawn_detached(cmd: list[str], log_prefix: str) -> int:
    LOGS_DIR.mkdir(parents=True, exist_ok=True)
    out_path = LOGS_DIR / f"{log_prefix}.stdout.log"
    err_path = LOGS_DIR / f"{log_prefix}.stderr.log"
    env = os.environ.copy()
    env.setdefault("AI_STOCKFISH_PORT", "11211")
    env.setdefault("YANEURAOU_PORT", "11212")
    env.setdefault("KATAGO_PORT", "11213")
    env.setdefault("EDAX_PORT", "11214")
    env.setdefault("OPENSPIEL_PORT", "11216")
    env.setdefault("PIKAFISH_PORT", "11351")
    env.setdefault("FAIRY_STOCKFISH_PORT", "11352")
    env.setdefault("RAPFI_PORT", "11353")
    env.setdefault("STOCKFISH_URL", "http://localhost:11211")
    env.setdefault("SHOGI_URL", "http://localhost:11212")
    env.setdefault("GO_URL", "http://localhost:11213")
    env.setdefault("EDAX_URL", "http://localhost:11214")
    env.setdefault("OPENSPIEL_URL", "http://localhost:11216")
    env.setdefault("PIKAFISH_URL", "http://localhost:11351")
    env.setdefault("FAIRY_STOCKFISH_URL", "http://localhost:11352")
    env.setdefault("RAPFI_URL", "http://localhost:11353")

    creationflags = 0
    if os.name == "nt":
        creationflags = (
            getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
            | getattr(subprocess, "DETACHED_PROCESS", 0)
            | getattr(subprocess, "CREATE_NO_WINDOW", 0)
        )

    with out_path.open("ab") as fout, err_path.open("ab") as ferr:
        proc = subprocess.Popen(
            cmd,
            cwd=str(REPO_ROOT),
            env=env,
            stdin=subprocess.DEVNULL,
            stdout=fout,
            stderr=ferr,
            creationflags=creationflags,
            close_fds=(os.name != "nt"),
        )
        return proc.pid


async def ensure_gateway(wait_s: float = 12.0) -> dict[str, Any]:
    health_url = f"{GATEWAY_URL}/health"
    if await _is_http_ready(health_url):
        return {"running": True, "started": False, "url": GATEWAY_URL}

    pid = _spawn_detached(
        [
            _python_exe(),
            "-m",
            "uvicorn",
            "web_sota.server:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(GATEWAY_PORT),
            "--log-level",
            "warning",
        ],
        "mcp-gateway",
    )
    deadline = asyncio.get_running_loop().time() + wait_s
    while asyncio.get_running_loop().time() < deadline:
        if await _is_http_ready(health_url):
            return {"running": True, "started": True, "pid": pid, "url": GATEWAY_URL}
        await asyncio.sleep(0.4)
    return {"running": False, "started": True, "pid": pid, "url": GATEWAY_URL}


async def ensure_engine(engine_key: str, wait_s: float = 10.0) -> dict[str, Any]:
    spec = ENGINE_SPECS.get(engine_key)
    if not spec:
        return {"engine": engine_key, "running": False, "error": f"Unknown engine: {engine_key}"}

    health_url = f"http://127.0.0.1:{spec['port']}{spec['health']}"
    if await _is_http_ready(health_url):
        return {
            "engine": spec["name"],
            "key": engine_key,
            "port": spec["port"],
            "running": True,
            "started": False,
        }

    script_path = REPO_ROOT / spec["script"]
    if not script_path.is_file():
        return {
            "engine": spec["name"],
            "key": engine_key,
            "port": spec["port"],
            "running": False,
            "error": f"Missing engine script: {script_path}",
        }

    pid = _spawn_detached([_python_exe(), str(script_path)], f"mcp-engine-{engine_key}")
    deadline = asyncio.get_running_loop().time() + wait_s
    while asyncio.get_running_loop().time() < deadline:
        if await _is_http_ready(health_url):
            return {
                "engine": spec["name"],
                "key": engine_key,
                "port": spec["port"],
                "running": True,
                "started": True,
                "pid": pid,
            }
        await asyncio.sleep(0.4)
    return {
        "engine": spec["name"],
        "key": engine_key,
        "port": spec["port"],
        "running": False,
        "started": True,
        "pid": pid,
        "note": "Engine process launched and warming up (e.g. KataGo OpenCL or NNUE load).",
    }


async def launch_game(
    game: str,
    open_browser: bool = True,
    start_engines: bool = True,
) -> dict[str, Any]:
    """Ensure gateway + required engine are running and open the game in the browser."""
    entry = resolve_game(game)
    if not entry:
        suggestions = [g["slug"] for g in discover_games(query=game)[:8]]
        return {
            "success": False,
            "error": f"Game '{game}' not found in ai-games-collection.",
            "suggestions": suggestions,
        }

    gateway_status = await ensure_gateway()
    engine_status: dict[str, Any] | None = None
    if entry["engine"] and start_engines:
        engine_status = await ensure_engine(entry["engine"])

    opened = False
    if open_browser and gateway_status.get("running"):
        opened = bool(webbrowser.open(entry["url"]))

    return {
        "success": bool(gateway_status.get("running")),
        "slug": entry["slug"],
        "title": entry["title"],
        "category": entry["category"],
        "url": entry["url"],
        "opened": opened,
        "gateway": gateway_status,
        "engine": engine_status,
    }


def register_launcher_tools(mcp: FastMCP) -> None:
    """Register list_games and play_game tools on the FastMCP server."""

    @mcp.tool()
    async def list_games(
        category: str | None = None,
        query: str | None = None,
        include_education: bool = False,
    ) -> dict[str, Any]:
        """List playable games in ai-games-collection (Chess, Go, Shogi, Xiangqi, Gomoku, Reversi,
        Fairy-Stockfish Arena, Onitama, Tak, Shobu, Santorini, Hive, Abalone, Claymation, etc.).

        Args:
            category: Optional category folder filter (e.g. 'board-games', 'strategy-games', 'claymation')
            query: Optional substring filter matched against slug, title, category, or engine name
            include_education: Include *-education.html tutorial pages (default False)
        """
        games = discover_games(category=category, query=query, include_education=include_education)
        return {
            "success": True,
            "count": len(games),
            "games": games,
            "engines": sorted(ENGINE_SPECS.keys()),
        }

    @mcp.tool()
    async def play_game(
        game: str = "chess",
        open_browser: bool = True,
        start_engines: bool = True,
    ) -> dict[str, Any]:
        """Launch a playable game from ai-games-collection in the user's browser.

        Automatically starts the local FastAPI gateway (port 10987) and the required native AI
        engine (Stockfish 11211, YaneuraOu 11212, KataGo 11213, Edax 11214, Pikafish 11351,
        Fairy-Stockfish 11352, Rapfi 11353) if not already running, then opens the game URL.

        Args:
            game: Game slug or name (e.g. 'chess', 'go', 'shogi', 'xiangqi', 'gomoku', 'reversi',
                  'fairy-arena', 'onitama', 'tak', 'clay-director', 'clay-sumo')
            open_browser: Open the game URL in the default browser (default True)
            start_engines: Auto-start the game's native AI engine if applicable (default True)
        """
        return await launch_game(game=game, open_browser=open_browser, start_engines=start_engines)
