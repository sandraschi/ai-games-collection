"""Orchestration tools through a real client with a sampling handler (fleet BUG-118)."""

import pytest
from ai_games_collection_mcp.services.game_service import game_service
from ai_games_collection_mcp.tools.orchestration import register_orchestration_tools
from fastmcp import Client, FastMCP

_REPLY = "White is better.\nI recommend castling on the next move.\nWatch king safety and tactics."


async def _call(tool: str, arguments: dict, reply: str = _REPLY) -> tuple[dict, list[str]]:
    prompts = []

    async def llm(messages, params, context) -> str:
        prompts.append(messages[0].content.text)
        return reply

    # Own server: the real one starts the database and the engines in its lifespan
    server = FastMCP("test")
    register_orchestration_tools(server)
    async with Client(server, sampling_handler=llm) as client:
        result = await client.call_tool(tool, arguments)
    return result.data, prompts


@pytest.fixture
def game(monkeypatch):
    monkeypatch.setitem(game_service.active_games, "g1", {"game_id": "g1", "fen": "8/8/8/8/8/8/8/K6k w - - 0 1"})


async def test_game_analysis_returns_the_llm_findings(game):
    out, prompts = await _call("intelligent_game_analysis", {"game_id": "g1"})
    assert "chess position" in prompts[0]
    assert out["analysis"]["findings"] == _REPLY.split("\n")
    assert out["analysis"]["recommendations"] == ["I recommend castling on the next move."]


async def test_game_analysis_survives_an_empty_reply(game):
    out, prompts = await _call("intelligent_game_analysis", {"game_id": "g1"}, reply="")
    assert prompts
    assert "error" not in out["analysis"]


async def test_learning_session_uses_the_llm_reply():
    out, prompts = await _call("adaptive_learning_session", {"player_id": "p1"})
    assert "player p1" in prompts[0]
    assert out["session_data"]["concepts"] == ["Tactics", "King Safety"]


async def test_coaching_program_samples_the_llm():
    out, prompts = await _call("design_coaching_program", {"player_id": "p1"})
    assert "player p1" in prompts[0]
    assert "curriculum" in out["program_data"]
