"""What the buyer wants."""

from pydantic import BaseModel, ConfigDict

from reachable.events import Lang


class Brief(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    lang: Lang = "mr-IN"
    item: str
    item_en: str | None = None
    must_have: list[str] = []
    budget_inr: int | None = None


DEMO = Brief(
    item="डबल बेडची मच्छरदाणी",
    item_en="Double-bed mosquito net",
    must_have=["चेनवाली, उघडता येणारी"],
    budget_inr=1500,
)
