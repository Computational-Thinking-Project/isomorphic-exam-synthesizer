from app.core.id_batches import MAX_IDS_PER_QUERY, id_batches


def test_long_id_lists_are_split_without_losing_or_repeating_ids():
    ids = [str(number) for number in range(152)]  # 38 questions, four versions
    batches = list(id_batches(ids))
    assert [item for batch in batches for item in batch] == ids
    assert all(0 < len(batch) <= MAX_IDS_PER_QUERY for batch in batches)
    assert list(id_batches([])) == []
