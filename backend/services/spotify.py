"""Optional Spotify validation.

If SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET are set, we can look up a
track by name/artist (or by ID extracted from a Spotify URL) and pull
the official key/tempo from Spotify's audio-features endpoint. This is
used to *validate* our local analysis; we never overwrite chord-level
output with it, only the global key/BPM.
"""
from __future__ import annotations

import logging
import os
import re
from typing import Optional, TypedDict

logger = logging.getLogger(__name__)


class SpotifyValidation(TypedDict, total=False):
    track_id: str
    name: str
    artists: str
    key: str
    mode: str
    tempo: float


_PITCH = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]


def _client():
    cid = os.environ.get("SPOTIFY_CLIENT_ID")
    secret = os.environ.get("SPOTIFY_CLIENT_SECRET")
    if not cid or not secret:
        return None
    try:
        import spotipy  # type: ignore
        from spotipy.oauth2 import SpotifyClientCredentials  # type: ignore

        return spotipy.Spotify(auth_manager=SpotifyClientCredentials(client_id=cid, client_secret=secret))
    except Exception as e:  # noqa: BLE001
        logger.warning("Spotify client init failed: %s", e)
        return None


def _extract_track_id(query: str) -> Optional[str]:
    m = re.search(r"track[/:]([A-Za-z0-9]{22})", query)
    return m.group(1) if m else None


def lookup(query: str) -> Optional[SpotifyValidation]:
    """Resolve a Spotify track from a URL/URI or a "title - artist" string."""
    sp = _client()
    if sp is None:
        return None
    try:
        track_id = _extract_track_id(query)
        if track_id is None:
            res = sp.search(q=query, type="track", limit=1)
            items = res.get("tracks", {}).get("items", [])
            if not items:
                return None
            track_id = items[0]["id"]
        track = sp.track(track_id)
        feats = sp.audio_features([track_id])
        if not feats or feats[0] is None:
            return None
        f = feats[0]
        key_index = f.get("key", -1)
        mode = "major" if f.get("mode", 1) == 1 else "minor"
        out: SpotifyValidation = {
            "track_id": track_id,
            "name": track.get("name", ""),
            "artists": ", ".join(a["name"] for a in track.get("artists", [])),
            "key": _PITCH[key_index] if 0 <= key_index < 12 else "",
            "mode": mode,
            "tempo": float(f.get("tempo", 0.0)),
        }
        return out
    except Exception as e:  # noqa: BLE001
        logger.warning("Spotify lookup failed: %s", e)
        return None
