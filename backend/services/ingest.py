"""Audio ingest: accept uploaded files or download from YouTube via yt-dlp."""
from __future__ import annotations

import os
import tempfile
import uuid
import logging
from pathlib import Path
from typing import Optional

logger = logging.getLogger(__name__)

TMP_ROOT = Path(tempfile.gettempdir()) / "lux-chord-studio"
TMP_ROOT.mkdir(parents=True, exist_ok=True)


def save_upload(file_bytes: bytes, suffix: str = ".mp3") -> Path:
    """Write uploaded bytes to a unique temp path and return it."""
    out = TMP_ROOT / f"upload-{uuid.uuid4().hex}{suffix}"
    out.write_bytes(file_bytes)
    return out


def download_youtube(url: str, cookies_path: Optional[str] = None) -> Path:
    """Download bestaudio from a YouTube URL and convert to mp3.

    Requires `ffmpeg` and the `yt-dlp` package. If YouTube blocks the
    request (common on cloud hosts), pass an optional cookies.txt path
    via the YOUTUBE_COOKIES env var pointing at a Netscape-format file.
    """
    try:
        import yt_dlp  # type: ignore
    except ImportError as e:
        raise RuntimeError("yt-dlp is not installed in the backend image") from e

    out_template = str(TMP_ROOT / f"yt-{uuid.uuid4().hex}.%(ext)s")
    ydl_opts = {
        "format": "bestaudio/best",
        "outtmpl": out_template,
        "quiet": True,
        "no_warnings": True,
        "noprogress": True,
        "postprocessors": [
            {"key": "FFmpegExtractAudio", "preferredcodec": "mp3", "preferredquality": "192"}
        ],
    }
    cookies = cookies_path or os.environ.get("YOUTUBE_COOKIES")
    if cookies and Path(cookies).exists():
        ydl_opts["cookiefile"] = cookies

    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url, download=True)
        # yt-dlp rewrites extension to .mp3 after postprocess.
        final = Path(out_template.replace("%(ext)s", "mp3"))
        if not final.exists():
            # Fallback: scan tmp for the matching id.
            base = Path(out_template).stem.replace(".%(ext)s", "")
            matches = list(TMP_ROOT.glob(f"{base}*.mp3"))
            if matches:
                final = matches[0]
        if not final.exists():
            raise RuntimeError("yt-dlp finished but no mp3 was written")
        logger.info("Downloaded YouTube audio: %s (%s)", info.get("title"), final)
        return final


def cleanup(path: Path) -> None:
    try:
        if path.exists():
            path.unlink()
    except Exception:  # noqa: BLE001
        pass
