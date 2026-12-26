"""What the API hands to the worker: a planned search."""

from pydantic import BaseModel, ConfigDict

from reachable.brief import Brief
from reachable.events import Lang

# In front of the job's metadata, to tell a search from a `/api/try` call.
SEARCH = "search:"
# The data topic on which the API passes on what the buyer pressed.
COMMANDS = "commands"


class SearchOrder(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    brief: Brief  # `brief.lang` is the language calls open in
    buyer_lang: Lang
    max_distance_km: float
    shops: list[str]  # ids in calling order, near and far
