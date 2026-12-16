"""The Arabic dictionary's routes (PLAN P11.1): the letters, the roots, a root with every lexicon's articles, one
article whole. Content, so cached like the rest of a release."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Path, Query, Request
from fastapi.responses import Response

from . import dictionary
from .db import connect

router = APIRouter(prefix="/api/v1/dictionary", tags=["dictionary"])


def _cached(request: Request, payload: object) -> Response:
    from .main import cached

    return cached(request, payload)


def _missing(what: str) -> Exception:
    from .main import not_found

    return not_found(what)


@router.get("/letters", summary="How many roots begin with each letter, and how many are the Quran's")
def letters(request: Request) -> Response:
    with connect() as conn:
        return _cached(request, {"data": dictionary.letters(conn)})


@router.get("/roots", summary="The dictionary's roots in alphabetical order, by first letter and size, paged")
def roots(
    request: Request,
    first: Annotated[str | None, Query(max_length=2)] = None,
    letters: Annotated[int | None, Query(ge=2, le=5)] = None,
    quranic: bool | None = None,
    after: Annotated[str | None, Query(max_length=12)] = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 200,
) -> Response:
    with connect() as conn:
        return _cached(request, dictionary.roots(conn, first, letters, quranic, after, limit))


@router.get("/roots/{root}", summary="A root with every lexicon's articles on it, and the Quran as one layer")
def root(request: Request, root: Annotated[str, Path(max_length=40)]) -> Response:
    with connect() as conn:
        r = dictionary.root(conn, root)
        if r is None:
            raise _missing("root")
        return _cached(request, r)


@router.get("/entries/{entry_id}", summary="One article whole, by its id or its identifier (dict:lane:علم)")
def entry(request: Request, entry_id: Annotated[str, Path(max_length=80)]) -> Response:
    key: int | str | None = (
        int(entry_id)
        if entry_id.isascii() and entry_id.isdigit()
        else entry_id
        if entry_id.startswith("dict:")
        else None
    )
    with connect() as conn:
        e = dictionary.entry(conn, key) if key is not None else None
        if e is None:
            raise _missing("entry")
        return _cached(request, e)


# The books of wujūh, furūq, aḍdād and fields read as books (P11.1f, relbooks.py)


@router.get(
    "/books", summary="The books of wujūh, furūq, aḍdād and fields, each with how many sections it has"
)
def relation_books(request: Request) -> Response:
    from . import relbooks

    with connect() as conn:
        return _cached(request, {"data": relbooks.books(conn)})


@router.get("/books/{book}", summary="A book of wujūh, furūq, aḍdād or fields and the index of its sections")
def relation_book(
    request: Request, book: Annotated[str, Path(max_length=40, pattern=r"^[a-z0-9-]+$")]
) -> Response:
    from . import relbooks

    with connect() as conn:
        b = relbooks.book(conn, book)
        if b is None:
            raise _missing("book")
        return _cached(request, b)


@router.get("/books/{book}/{seq}", summary="One section of such a book, whole, with the verses it cites")
def relation_section(
    request: Request,
    book: Annotated[str, Path(max_length=40, pattern=r"^[a-z0-9-]+$")],
    seq: Annotated[int, Path(ge=1, le=100_000)],
) -> Response:
    from . import relbooks

    with connect() as conn:
        s = relbooks.section(conn, book, seq)
        if s is None:
            raise _missing("section")
        return _cached(request, s)


@router.get(
    "/book-sections/{root}",
    summary="The sections of the books of wujūh, furūq and aḍdād that concern a Quranic root, book by book",
)
def root_book_sections(request: Request, root: Annotated[str, Path(max_length=12)]) -> Response:
    from . import relbooks
    from .content import resolve_root

    with connect() as conn:
        r = resolve_root(conn, root)
        if r is None:
            raise _missing("root")
        return _cached(request, {"root": r["key"], "data": relbooks.of_root(conn, r["key"])})
