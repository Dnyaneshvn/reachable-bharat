"""Placing one call through Sarvam Voice Agents' instant outbound API.

From https://docs.sarvam.ai/api-reference/instant-outbound/create (read 2026-12-27): `POST .../outbounds` with
the workspace key in `X-API-Key`, and `{"attempt_id": …}` back. The result comes later, to the webhook. Not
yet tried against the real API.
"""

import json
import logging
import re
from typing import Any
from urllib.parse import quote

import httpx

from reachable.call.prompt import disclosure
from reachable.phone.guard import VoiceAgents, masked

logger = logging.getLogger("reachable.phone")

URL = "https://apps.sarvam.ai/api/outbounds/v1/orgs/{org}/workspaces/{workspace}/outbounds"
ANALYTICS = "https://apps.sarvam.ai/api/analytics/v1/{org}/{workspace}/{app}"
INTERACTION_ID = re.compile(r"[0-9]{8}/[A-Za-z0-9_:-]{1,200}")
# Voice Agents names languages, where we use codes.
LANGUAGE = {
    "mr-IN": "Marathi", "hi-IN": "Hindi", "en-IN": "English", "ta-IN": "Tamil", "te-IN": "Telugu",
    "kn-IN": "Kannada", "bn-IN": "Bengali", "gu-IN": "Gujarati", "ml-IN": "Malayalam", "pa-IN": "Punjabi",
    "od-IN": "Odia",
}  # fmt: skip


class NotPlaced(Exception):
    pass


def request_body(
    config: VoiceAgents,
    national: str,
    lang: str,
    variables: dict[str, Any],
    metadata: dict[str, str],
    intro: str | None = None,
) -> dict[str, Any]:
    """`intro` is the first sentence: the AI disclosure in `lang` unless given (a real shop also hears that
    the call is recorded)."""
    return {
        "app_config": {
            "app_id": config.app_id,
            "app_version": config.app_version,
            "connection_config": {
                "connection_id": config.connection_id, "agent_phone_number": config.from_number,
            },
            "agent_variables": variables,
            # Our first sentence, whatever the agent's welcome message says. On 28 Dec 2026 two calls opened
            # with Voice Agents' default greeting ("…from Sarvam, how can I help?"), not the AI disclosure:
            # the dashboard's `{{intro}}` sat in an uncommitted version.
            "app_overrides": {
                "initial_language_name": LANGUAGE[lang], "initial_bot_message": intro or disclosure(lang),
            },
        },
        "user_config": {"user_phone_number": f"+91{national}"},  # E.164, as in the docs' examples
        "webhook_config": {"url": f"{config.public_url}/api/phone/ended", "metadata": metadata},
    }  # fmt: skip


async def place_call(
    client: httpx.AsyncClient,
    config: VoiceAgents,
    national: str,
    lang: str,
    variables: dict[str, Any],
    metadata: dict[str, str],
    intro: str | None = None,
) -> str:
    """The attempt's ID. Never logs the number, the key or the body, which holds both."""
    url = URL.format(org=config.org, workspace=config.workspace)
    body = request_body(config, national, lang, variables, metadata, intro)
    try:
        response = await client.post(url, json=body, headers={"X-API-Key": config.key}, timeout=15)
    except httpx.HTTPError as error:
        logger.error("Voice Agents unreachable, calling %s: %s", masked(national), type(error).__name__)
        raise NotPlaced("Voice Agents could not be reached.") from error
    if response.is_error:
        # The body of an error may repeat what we sent: only its size is logged.
        logger.error(
            "Voice Agents refused the call to %s: HTTP %d, %d bytes",
            masked(national), response.status_code, len(response.content),
        )  # fmt: skip
        raise NotPlaced(f"Voice Agents answered {response.status_code}.")
    attempt = response.json().get("attempt_id")
    if not isinstance(attempt, str) or not attempt:
        raise NotPlaced("Voice Agents sent no attempt_id.")
    logger.info("call to %s placed: attempt %s", masked(national), attempt)
    return attempt


async def recording_url(
    client: httpx.AsyncClient, config: VoiceAgents, run_id: str, start: str, end: str
) -> str | None:
    """Match by the server's run variable so calls placed before playback can be found too."""
    base = ANALYTICS.format(
        org=quote(config.org, safe=""), workspace=quote(config.workspace, safe=""),
        app=quote(config.app_id, safe=""),
    )  # fmt: skip
    response = await client.get(
        f"{base}/interactions",
        headers={"X-API-Key": config.key},
        params={
            "start_datetime": start,
            "end_datetime": end,
            "limit": 2,
            "filter_conditions": json.dumps(
                [
                    {"field": "agent_variables.run_id", "operator": "equals", "value": run_id},
                    {"field": "channel_direction", "operator": "equals", "value": "outbound"},
                ]
            ),
        },
        timeout=10,
    )
    response.raise_for_status()
    payload = response.json()
    items = payload.get("items") if isinstance(payload, dict) else None
    if not isinstance(items, list) or len(items) != 1 or payload.get("total") != 1:
        return None
    item = items[0]
    variables = item.get("agent_variables") if isinstance(item, dict) else None
    if not isinstance(variables, dict) or variables.get("run_id") != run_id:
        return None
    interaction = item.get("interaction_id")
    if not isinstance(interaction, str) or not INTERACTION_ID.fullmatch(interaction):
        return None
    return f"{base}/recordings/{quote(interaction, safe='')}"
