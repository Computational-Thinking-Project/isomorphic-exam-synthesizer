"""Split long id lists before they go into a PostgREST filter."""

from collections.abc import Iterator, Sequence

# Filters travel in the URL. A 38-question exam with four versions has 152 ids,
# about 6 KB, and the gateway answers 502 when the URL outgrows its header buffer.
MAX_IDS_PER_QUERY = 50


def id_batches(ids: Sequence[str]) -> Iterator[list[str]]:
    for start in range(0, len(ids), MAX_IDS_PER_QUERY):
        yield list(ids[start:start + MAX_IDS_PER_QUERY])
