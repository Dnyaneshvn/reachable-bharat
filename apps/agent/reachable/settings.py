"""Paths and model choices. Secrets come from the repo's .env and never leave this process."""

import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[3]
RUNS = ROOT / "apps" / "agent" / "runs"
RECORDED = ROOT / "fixtures" / "runs"

load_dotenv(ROOT / ".env")

SARVAM_URL = "https://api.sarvam.ai"
STT_MODEL = os.environ.get("REACHABLE_STT_MODEL", "saaras:v4")
CALL_LLM = os.environ.get("REACHABLE_CALL_LLM", "sarvam-105b-conversations")
TTS_MODEL = os.environ.get("REACHABLE_TTS_MODEL", "bulbul:v4-flash")
TTS_SPEAKER = os.environ.get("REACHABLE_TTS_SPEAKER", "ritu_hi_customer")
OPENING_LANGUAGE = os.environ.get("REACHABLE_OPENING_LANGUAGE", "mr-IN")

AGENT_NAME = "reachable-call"
VISITOR = "visitor"
RING_SECONDS = 20
SILENCE_SECONDS = 8
MAX_CALL_SECONDS = 180


def sarvam_key() -> str:
    key = os.environ.get("SARVAM_API_KEY")
    if not key:
        raise RuntimeError("SARVAM_API_KEY is not set. See .env.example.")
    return key
