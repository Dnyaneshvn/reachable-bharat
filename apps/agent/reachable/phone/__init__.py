"""Calls to a real phone, placed by Sarvam Voice Agents ("Call my phone").

Voice Agents runs the call on its own platform. It calls our endpoints (`routes.py`) for the brief and to save
what it heard, and its webhook brings the transcript at the end. Everything becomes a normal run, so the site
shows it like any other. The guardrails are in `guard.py`; docs/API.md says how to set it up.
"""
