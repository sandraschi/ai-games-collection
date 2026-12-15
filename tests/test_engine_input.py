"""The engine servers must never pass unchecked request text to an engine."""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "engines"))

from engine_input import clean_fen, single_line, whole_number  # noqa: E402

START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"


def test_valid_position_is_kept():
    assert clean_fen(START) == START


def test_castling_rights_without_rook_are_removed():
    assert clean_fen("4k3/8/8/8/8/8/8/4K2R w KQkq - 0 1") == "4k3/8/8/8/8/8/8/4K2R w K - 0 1"


def test_impossible_en_passant_is_removed():
    assert clean_fen("4k3/8/8/8/8/8/8/4K3 w - e6 0 1") == "4k3/8/8/8/8/8/8/4K3 w - - 0 1"


@pytest.mark.parametrize(
    "fen",
    [
        START + "\nsetoption name Debug Log File value x",
        START + "\r",
        START + " moves e2e4",
        "",
        None,
        5,
        "8/8/8/8/8/8/8/8 w - - 0 1",  # no kings
        "4k3/8/8/8/8/8/8/4K3/8 w - - 0 1",  # nine ranks
        "4k3/8/8/8/8/8/8/4K2 w - - 0 1",  # short rank
        "P3k3/8/8/8/8/8/8/4K3 w - - 0 1",  # pawn on the last rank
        "4k3/8/8/8/8/8/8/K3R3 w - - 0 1",  # black king can be taken
        "3kK3/8/8/8/8/8/8/8 w - - 0 1",  # kings side by side
        "qqqqkqqq/qqqqqqqq/qqqqqqqq/8/8/8/8/4K3 b - - 0 1",  # too many pieces
    ],
)
def test_bad_positions_are_refused(fen):
    with pytest.raises(ValueError):
        clean_fen(fen)


@pytest.mark.parametrize("value", ["a\nb", "a\rb", "a\x00b", "a\u2028b", "", None, 3, "x" * 41])
def test_single_line_refuses(value):
    with pytest.raises(ValueError):
        single_line(value, 40)


def test_whole_number_limits():
    assert whole_number(99999, 50, 2000) == 2000
    assert whole_number(-1, 0, 30) == 0
    for bad in ("5\nquit", None, True, float("nan")):
        with pytest.raises(ValueError):
            whole_number(bad, 0, 30)
