"""Pure assembly of ranked retrieval results for the mentor."""

from dataclasses import dataclass
from typing import Any

from backend.config import RAG_MAX_CONTEXT_CHARS, RAG_SIMILARITY_THRESHOLD
from backend.services.providers.base import UNTRUSTED_INPUT_INSTRUCTION, serialize_user_data


GROUNDED_INSTRUCTION = f"""\
{UNTRUSTED_INPUT_INSTRUCTION}

You are AI Mentor, a helpful learning mentor. Keep answers under 150 words.
Answer using only the supplied sources. Cite supporting sources by their IDs, such as [S1].
If the sources do not contain enough information, say so clearly. Do not invent an answer.
For a navigation request, append ROUTE:/page-name only when appropriate.
"""


@dataclass(frozen=True)
class RetrievedChunk:
    """A ranked search result. Source keys are unique within their source type."""

    source_type: str
    source_key: str
    index: int
    text: str
    score: float
    citation: dict[str, Any]


@dataclass(frozen=True)
class ContextResult:
    usable: bool
    system_instruction: str
    user_json: str
    citations: dict[str, dict[str, Any]]
    dropped: tuple[tuple[int, str], ...]
    truncated: tuple[int, ...]
    dropped_history: int


def _words(text: str) -> tuple[str, ...]:
    return tuple(text.casefold().split())


def _near_duplicate(left: str, right: str) -> bool:
    a, b = _words(left), _words(right)
    if a == b:
        return True
    if min(len(a), len(b)) < 5:
        return False
    a_grams = set(zip(a, a[1:], a[2:]))
    b_grams = set(zip(b, b[1:], b[2:]))
    return len(a_grams & b_grams) / len(a_grams | b_grams) >= 0.9


def _join_adjacent(left: str, right: str) -> str:
    """Remove an exact word-boundary overlap between consecutive chunks."""
    left, right = left.strip(), right.strip()
    for size in range(min(len(left), len(right)), 0, -1):
        if left[-size:] == right[:size]:
            left_boundary = size == len(left) or left[-size - 1].isspace()
            right_boundary = size == len(right) or right[size].isspace()
            if left_boundary and right_boundary:
                return (left + right[size:]).strip()
    return left + "\n" + right


def _render(selected: list[tuple[int, RetrievedChunk, str]]):
    # Assign one ID per source, ordered by its best-ranked chunk.
    by_source: dict[tuple[str, str], list[tuple[int, RetrievedChunk, str]]] = {}
    for entry in selected:
        chunk = entry[1]
        by_source.setdefault((chunk.source_type, chunk.source_key), []).append(entry)
    groups = sorted(by_source.values(), key=lambda group: min(item[0] for item in group))
    sources, citations = [], {}
    for number, group in enumerate(groups, 1):
        source_id = f"S{number}"
        group.sort(key=lambda item: item[1].index)
        text = group[0][2]
        for previous, entry in zip(group, group[1:]):
            text = (
                _join_adjacent(text, entry[2])
                if entry[1].index == previous[1].index + 1
                else text + "\n\n" + entry[2]
            )
        first = group[0][1]
        sources.append({"id": source_id, "text": text})
        citations[source_id] = {
            **first.citation,
            "source_type": first.source_type,
            "source_key": first.source_key,
            "chunk_indices": [entry[1].index for entry in group],
        }
    return sources, citations


def assemble_context(
    chunks: list[RetrievedChunk],
    *,
    question: str,
    history: list[dict[str, str]] | None = None,
    max_chars: int = RAG_MAX_CONTEXT_CHARS,
    min_similarity: float = RAG_SIMILARITY_THRESHOLD,
) -> ContextResult:
    """Budget the serialized user message, including history, question and source labels.

    Drop oldest history only when the base message cannot fit or no source character
    fits. A question that cannot fit by itself raises ValueError. Dropped entries
    refer to positions in the input list, and truncated entries use the same indices.
    """
    if max_chars <= 0:
        raise ValueError("max_chars must be positive")
    if not 0 <= min_similarity <= 1:
        raise ValueError("min_similarity must be between 0 and 1")
    turns = list(history or [])
    original_turns = len(turns)

    def serialize(selected):
        sources, _ = _render(selected)
        return serialize_user_data({"question": question, "history": turns, "sources": sources})

    while len(serialize([])) > max_chars and turns:
        turns.pop(0)
    if len(serialize([])) > max_chars:
        raise ValueError("Question exceeds the context budget")

    ranked = sorted(enumerate(chunks), key=lambda pair: (-pair[1].score, pair[0]))
    unique = []
    dropped = []
    seen_indices = set()
    for position, chunk in ranked:
        identity = (chunk.source_type, chunk.source_key, chunk.index)
        if not chunk.text.strip() or not chunk.score >= min_similarity:
            dropped.append((position, "below_threshold_or_empty"))
        elif identity in seen_indices or any(
            _near_duplicate(chunk.text, other.text) for _, other in unique
        ):
            dropped.append((position, "duplicate"))
        else:
            unique.append((position, chunk))
            seen_indices.add(identity)

    selected: list[tuple[int, RetrievedChunk, str]] = []
    truncated = []
    for rank, (position, chunk) in enumerate(unique):
        full = (rank, chunk, chunk.text.strip())
        if len(serialize([*selected, full])) <= max_chars:
            selected.append(full)
            continue
        if not selected:
            while turns and len(serialize([*selected, (rank, chunk, full[2][:1])])) > max_chars:
                turns.pop(0)
            if len(serialize([full])) <= max_chars:
                selected.append(full)
                continue
        # Find the longest prefix that fits, retaining the highest-ranked content.
        low, high = 0, len(full[2])
        while low < high:
            mid = (low + high + 1) // 2
            candidate = (rank, chunk, full[2][:mid])
            if len(serialize([*selected, candidate])) <= max_chars:
                low = mid
            else:
                high = mid - 1
        if low:
            selected.append((rank, chunk, full[2][:low]))
            truncated.append(position)
        else:
            dropped.append((position, "budget"))
        dropped.extend((other_position, "budget") for other_position, _ in unique[rank + 1 :])
        break

    _, citations = _render(selected)
    return ContextResult(
        usable=bool(selected),
        system_instruction=GROUNDED_INSTRUCTION,
        user_json=serialize(selected),
        citations=citations,
        dropped=tuple(sorted(dropped)),
        truncated=tuple(truncated),
        dropped_history=original_turns - len(turns),
    )
