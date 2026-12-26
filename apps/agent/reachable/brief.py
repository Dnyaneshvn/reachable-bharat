"""What the buyer wants."""

from typing import Literal

from pydantic import BaseModel, ConfigDict

from reachable.events import Lang

NeededBy = Literal["today", "tomorrow", "week"]


class Brief(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    lang: Lang = "mr-IN"
    item: str
    item_en: str | None = None
    also_called: list[str] = []  # the item in other languages, for when the shopkeeper switches
    must_have: list[str] = []
    budget_inr: int | None = None
    needed_by: NeededBy | None = None


DEMO = Brief(
    item="डबल बेडची मच्छरदाणी",
    item_en="Double-bed mosquito net",
    must_have=["चेनवाली, उघडता येणारी"],
    budget_inr=1500,
)
