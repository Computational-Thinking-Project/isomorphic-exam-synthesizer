import pytest

from app.models.question_type import (
    display_key,
    is_valid_answer,
    normalize_short_answer,
    normalize_truth,
    option_list,
    part_numbers,
    question_type,
    short_answer_value,
)
from app.models.schemas import SourceQuestion
from app.services.blueprint.adapters import source_to_item
from app.services.blueprint.common import ToolError
from app.services.blueprint.service import source_fingerprint

FOUR = ["1", "2", "3", "4"]
SOURCE_ID = "20000000-0000-0000-0000-000000000001"


def item(options, answer, text="Giải phương trình $2x+4=0$.", solution=""):
    return source_to_item(SourceQuestion(
        id=SOURCE_ID, question_text=text, options=options, correct_answer=answer, solution=solution,
    ))


@pytest.mark.parametrize("key", ["-0,5", "0,21", "10", "12,2", "1234", "-123", "0", "0,50"])
def test_official_grid_examples_are_short_answers(key):
    assert question_type([], key) == "short_answer"
    assert question_type({}, key) == "short_answer"


@pytest.mark.parametrize("key", ["-12,5", "12345", "1/3", ",5", "5,", "007", "-0", "-0,0", "1.5", "", "A", "TTFF", "１２", None])
def test_answers_that_do_not_fit_the_grid(key):
    assert not is_valid_answer([], key)


def test_type_follows_options_and_key():
    assert question_type(FOUR, "A") == "single_choice"
    assert question_type(dict(zip("ABCD", FOUR, strict=True)), "TTFT") == "true_false"
    for key in ("12", "TTF", "AB", "ttff", "E", ""):
        assert not is_valid_answer(FOUR, key)
    for options in (FOUR[:3], ["1", " ", "3", "4"], {"A": "1"}, "abcd", None):
        with pytest.raises(ValueError):
            option_list(options)


@pytest.mark.parametrize(("text", "expected"), [
    ("$-1{,}5$", "-1,5"), ("1.5", "1,5"), ("− 3", "-3"), ("1990.", "1990"),
    ("1 990", "1990"), ("7,349", ""), (r"\frac{1}{3}", ""), ("12,5 m", ""),
])
def test_normalize_short_answer_never_rounds(text, expected):
    assert normalize_short_answer(text) == expected


def test_values_labels_and_numbering():
    assert short_answer_value("0,50") == short_answer_value("0,5")
    assert [normalize_truth(x) for x in ("Đúng", "Đ", "**S**", "sai", "x")] == ["T", "T", "F", "F", ""]
    assert display_key("TFFT") == "a) Đúng, b) Sai, c) Sai, d) Đúng"
    assert display_key("-1,5") == "-1,5"
    assert part_numbers(["single_choice", "single_choice", "true_false", "short_answer", "short_answer"]) == [1, 2, 1, 1, 2]


def test_single_choice_fingerprints_are_unchanged():
    # Recorded before question types existed. A change invalidates confirmed Blueprints.
    assert source_fingerprint([item(["$x=-2$", "$x=2$", "$x=-4$", "$x=4$"], "A", solution="Ta có $x=-2$.")]) == (
        "15811d12565b8b467f03daa2539fca2bf80a38686bfcbce1ba4e55bdcf4810fe")
    assert source_fingerprint([item(FOUR, "3", text="Find x.")]) == (
        "ed34e262550b808ebe2dceb0bd96228516658d886a401192a2e246b0d464e8e1")


def test_new_types_map_to_blueprint_sources():
    group = item(["p", "q", "r", "s"], "TFFT")["source"]
    qid = group["question_id"]
    assert group["supplied_answer"]["option_ids"] == [f"{qid}.A", f"{qid}.D"]
    assert group["supplied_answer"]["value"] == {"type": "text", "value": "TFFT"}
    assert item(["p", "q", "r", "s"], "FFFF")["source"]["supplied_answer"]["option_ids"] == []
    short = item([], "-1,5")["source"]
    assert short["options"] == [] and short["supplied_answer"]["value"]["value"] == "-1,5"
    with pytest.raises(ToolError):
        item([], "-12,5")
