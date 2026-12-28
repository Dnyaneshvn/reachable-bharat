"""One setting names Prism's model: a new ID is one change in `.env`, not nine in the code."""

import re

import pytest

from reachable import settings


def test_prism_is_named_in_settings_only() -> None:
    named = [
        str(path.relative_to(settings.ROOT))
        for path in (settings.ROOT / "apps" / "agent" / "reachable").rglob("*.py")
        if re.search(r"""["']sarvam-prism["']""", path.read_text()) and path.name != "settings.py"
    ]
    assert named == []
    assert settings.PRISM_MODEL  # "sarvam-prism", unless REACHABLE_PRISM_MODEL says otherwise


def test_a_prism_question_asks_the_model_the_setting_names(monkeypatch: pytest.MonkeyPatch) -> None:
    from reachable.search.plan import who_sells

    monkeypatch.setattr(settings, "PRISM_MODEL", "sarvam-prism-next")
    assert who_sells("drill machine")["model"] == "sarvam-prism-next"
