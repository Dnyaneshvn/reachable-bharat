"""What the API hands to the worker: a planned search."""

from typing import Literal

from pydantic import BaseModel, ConfigDict

from reachable.brief import Brief, NeededBy
from reachable.events import Lang

# In front of the job's metadata, to tell a search from a `/api/try` call.
SEARCH = "search:"
# The data topic on which the API passes on what the buyer pressed.
COMMANDS = "commands"


class NotAnItem(ValueError):
    """Nothing a shop could be asked for."""


class _Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class Option(_Frozen):
    id: str
    label: str
    label_en: str
    limit: int | None = None  # what choosing it sets, if that needs no understanding
    needed_by: NeededBy | None = None


class Question(_Frozen):
    id: str
    about: Literal["size", "budget", "needed_by"]
    text: str
    text_en: str | None = None
    options: list[Option]


class SearchOrder(_Frozen):
    brief: Brief  # `brief.lang` is the language calls open in
    buyer_lang: Lang
    max_distance_km: float
    item_for_buyer: str | None = None  # the item in `buyer_lang`, if that was worked out
    shops: list[str]  # ids in calling order, near and far
    town: str = "Phaltan"
    unlikely: list[str] = []  # those in `shops` that only make up the numbers
    text: str = ""  # as typed, to plan again with the answers
    source: Literal["text", "voice", "photo"] = "text"  # how that text came about
    questions: list[Question] = []  # to ask before anything else
