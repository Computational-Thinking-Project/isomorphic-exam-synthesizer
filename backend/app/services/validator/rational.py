"""Small literal fractions only. Leave all other syntax to the usual parser."""

import re
from fractions import Fraction

_PLAIN = re.compile(r"(-?(?:0|[1-9][0-9]{0,17}))/([1-9][0-9]{0,17})")
_LATEX = re.compile(r"\\frac\{(-?(?:0|[1-9][0-9]{0,17}))\}\{([1-9][0-9]{0,17})\}")


def literal_fraction(text: str) -> Fraction | None:
    match = _PLAIN.fullmatch(text) or _LATEX.fullmatch(text)
    return Fraction(int(match[1]), int(match[2])) if match else None
