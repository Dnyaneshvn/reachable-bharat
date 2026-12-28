"""Paths and model choices. Secrets come from the repo's .env and never leave this process."""

import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[3]
RUNS = ROOT / "apps" / "agent" / "runs"
RECORDED = ROOT / "fixtures" / "runs"  # for scripts and tests; the web app serves them

load_dotenv(ROOT / ".env")

ON_VERCEL = bool(os.environ.get("VERCEL"))

SARVAM_URL = "https://api.sarvam.ai"
STT_MODEL = os.environ.get("REACHABLE_STT_MODEL", "saaras:v4")
CALL_LLM = os.environ.get("REACHABLE_CALL_LLM", "sarvam-105b-conversations")
PLAN_LLM = os.environ.get("REACHABLE_PLAN_LLM", "sarvam-105b")
TTS_MODEL = os.environ.get("REACHABLE_TTS_MODEL", "bulbul:v4-flash")
PRISM_MODEL = os.environ.get("REACHABLE_PRISM_MODEL", "sarvam-prism")
TRANSLATE_MODEL = "mayura:v1"
DICTATE_MODEL = "dictate-v1-2026-11-05"
DOCUMENT_MODEL = "sarvam-vision-v1"
TTS_SPEAKER = os.environ.get("REACHABLE_TTS_SPEAKER", "ritu_hi_customer")

AGENT_NAME = "reachable-call"
VISITOR = "visitor"
RING_SECONDS = 20
SILENCE_SECONDS = 8
MAX_CALL_SECONDS = 180

# A search. Every one spends credits, and anyone can start one. The daily limits are the owner's until judging
# ends: 1,000 credits have to last through the demo video (2026-12-26).
SEARCH_RING_SECONDS = 15
SEARCH_CALL_SECONDS = 90
CALLS_PER_SEARCH = 8
SEARCHES_PER_VISITOR = int(os.environ.get("REACHABLE_VISITOR_SEARCHES", "2"))
SEARCHES_PER_DAY = int(os.environ.get("REACHABLE_DAILY_SEARCHES", "15"))
# On one agent machine. Sarvam allows 60 chat requests a minute, which is about four calls.
RUNS_AT_ONCE = int(os.environ.get("REACHABLE_RUNS_AT_ONCE", "4"))
# `/api/try`, where one call can last three minutes.
TRIES_PER_DAY = int(os.environ.get("REACHABLE_DAILY_TRIES", "30"))

# Speaking the request instead of typing it: ₹0.13 for the longest.
DICTATIONS_PER_VISITOR, DICTATION_SECONDS = 10, 15
DICTATIONS_PER_DAY = int(os.environ.get("REACHABLE_DAILY_DICTATIONS", "60"))
# A place anywhere in India (backend-12). Looking places up costs nothing but the services' goodwill; a new
# area costs about ₹0.2 of 105B and Prism for its shops (2026-12-27).
PLACE_LOOKUPS_PER_VISITOR = int(os.environ.get("REACHABLE_VISITOR_PLACE_LOOKUPS", "300"))
PLACE_LOOKUPS_PER_DAY = int(os.environ.get("REACHABLE_DAILY_PLACE_LOOKUPS", "5000"))
AREAS_PER_VISITOR = int(os.environ.get("REACHABLE_VISITOR_AREAS", "20"))
NEW_AREAS_PER_DAY = int(os.environ.get("REACHABLE_DAILY_NEW_AREAS", "100"))
# Showing a label instead of typing: ₹0.50 each.
PHOTOS_PER_VISITOR = 5
PHOTOS_PER_DAY = int(os.environ.get("REACHABLE_DAILY_PHOTOS", "30"))


def sarvam_key() -> str:
    key = os.environ.get("SARVAM_API_KEY")
    if not key:
        raise RuntimeError("SARVAM_API_KEY is not set. See .env.example.")
    return key


REAL_SEARCH_CALLS = 7

# Daily access grants are snapshotted on approval. Existing invites retain their terms.
ACCESS_CATEGORIES = {
    "tester": ("person", "REACHABLE_TESTER_PER_DAY", 5),
    "real_search": ("reviewers", "REACHABLE_REVIEWERS_PER_DAY", 21),
}
