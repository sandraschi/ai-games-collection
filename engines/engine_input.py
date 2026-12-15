"""Input checks for the engine servers.

The engines are driven through text protocols (UCI, USI, GTP, HTP), one command
per line. A line break inside a request value would start a new command, and
some engines have commands that write files. So nothing from a request may
reach an engine before it went through this module.
"""

import math
import re

_FEN = re.compile(
    r"([1-8pnbrqkPNBRQK/]{15,71}) ([wb]) (-|[KQkq]{1,4}) (-|[a-h][36]) (\d{1,4}) (\d{1,5})"
)
_KNIGHT = [(1, 2), (2, 1), (2, -1), (1, -2), (-1, -2), (-2, -1), (-2, 1), (-1, 2)]
_ROOK = [(1, 0), (-1, 0), (0, 1), (0, -1)]
_BISHOP = [(1, 1), (1, -1), (-1, 1), (-1, -1)]


def single_line(value, max_length: int = 4000) -> str:
    """Return value if it is one line of printable text, else raise ValueError."""
    if not isinstance(value, str) or not value:
        raise ValueError("text value expected")
    if len(value) > max_length or not value.isprintable():
        raise ValueError("value is too long or contains control characters")
    return value


def whole_number(value, low: int, high: int) -> int:
    """Return value limited to low..high. Anything but a number is an error."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError("number expected")
    if math.isnan(value):
        raise ValueError("number expected")
    return int(min(high, max(low, value)))


def _attacked(board: list[list[str]], row: int, col: int, by_white: bool) -> bool:
    """True if the square is attacked by the given side. Row 0 is rank 8."""

    def at(r: int, c: int) -> str:
        return board[r][c] if 0 <= r < 8 and 0 <= c < 8 else ""

    def is_piece(square: str, kind: str) -> bool:
        return square == (kind.upper() if by_white else kind)

    pawn_row = row + 1 if by_white else row - 1
    if any(is_piece(at(pawn_row, col + d), "p") for d in (-1, 1)):
        return True
    if any(is_piece(at(row + r, col + c), "n") for r, c in _KNIGHT):
        return True
    if any(is_piece(at(row + r, col + c), "k") for r, c in _ROOK + _BISHOP):
        return True
    for directions, slider in ((_ROOK, "r"), (_BISHOP, "b")):
        for dr, dc in directions:
            r, c = row + dr, col + dc
            while 0 <= r < 8 and 0 <= c < 8 and not board[r][c]:
                r, c = r + dr, c + dc
            if is_piece(at(r, c), slider) or is_piece(at(r, c), "q"):
                return True
    return False


def clean_fen(fen) -> str:
    """Return a FEN that Stockfish can load safely, or raise ValueError.

    Stockfish does not check positions and can crash on impossible ones. The
    game pages also send all castling rights all the time, so rights without a
    matching king and rook are removed here instead of being refused.
    """
    match = _FEN.fullmatch(single_line(fen, 120))
    if not match:
        raise ValueError("not a FEN position")
    placement, side, castling, en_passant, halfmoves, number = match.groups()

    board: list[list[str]] = []
    for rank in placement.split("/"):
        row: list[str] = []
        for char in rank:
            row.extend([""] * int(char) if char.isdigit() else [char])
        board.append(row)
    if len(board) != 8 or any(len(row) != 8 for row in board):
        raise ValueError("board is not 8 by 8")

    pieces = [p for row in board for p in row if p]
    for own in (str.isupper, str.islower):
        mine = [p.lower() for p in pieces if own(p)]
        if mine.count("k") != 1 or mine.count("p") > 8 or len(mine) > 16:
            raise ValueError("impossible number of pieces")
    if any(p in "pP" for p in board[0] + board[7] if p):
        raise ValueError("pawn on the first or last rank")

    white_to_move = side == "w"
    waiting_king = "k" if white_to_move else "K"
    king_row, king_col = next(
        (r, c) for r in range(8) for c in range(8) if board[r][c] == waiting_king
    )
    if _attacked(board, king_row, king_col, by_white=white_to_move):
        raise ValueError("the side that just moved is in check")

    corners = {"K": (7, 7), "Q": (7, 0), "k": (0, 7), "q": (0, 0)}
    rights = "".join(
        flag
        for flag, (r, c) in corners.items()
        if flag in castling
        and board[r][4] == ("K" if flag.isupper() else "k")
        and board[r][c] == ("R" if flag.isupper() else "r")
    )

    if en_passant != "-":
        col = ord(en_passant[0]) - ord("a")
        target, pawn_row, pawn, rank = (2, 3, "p", "6") if white_to_move else (5, 4, "P", "3")
        if en_passant[1] != rank or board[target][col] or board[pawn_row][col] != pawn:
            en_passant = "-"

    return f"{placement} {side} {rights or '-'} {en_passant} {halfmoves} {max(1, int(number))}"
