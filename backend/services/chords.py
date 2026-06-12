"""Chord recognition via Chordino (NNLS-Chroma Vamp plugin).

Falls back to a librosa-chroma template matcher if the plugin is not
available in the container (e.g. plugin download failed at build time).
"""
from __future__ import annotations

import logging
from pathlib import Path
from typing import List, Optional, TypedDict

import numpy as np

logger = logging.getLogger(__name__)


class ChordEvent(TypedDict):
    time: float
    duration: float
    chord: str


def detect_chords(audio_path: Path) -> List[ChordEvent]:
    """Return a sorted list of chord events covering the whole track."""
    chords = _chordino(audio_path)
    if chords:
        return chords
    logger.warning("Chordino unavailable, falling back to librosa template matcher.")
    return _librosa_chords(audio_path)


def _chordino(audio_path: Path) -> Optional[List[ChordEvent]]:
    try:
        import librosa  # type: ignore
        import vamp  # type: ignore

        y, sr = librosa.load(str(audio_path), sr=44100, mono=True)
        result = vamp.collect(y, sr, "nnls-chroma:chordino")
        events: List[ChordEvent] = []
        last_time = None
        last_chord = None
        items = result.get("list", [])
        for it in items:
            t = float(it["timestamp"])
            label = str(it["label"])
            if label in ("N", "X"):
                label = ""
            if last_chord is not None and last_time is not None:
                events.append({"time": last_time, "duration": max(0.0, t - last_time), "chord": last_chord})
            last_time = t
            last_chord = label
        if last_chord is not None and last_time is not None:
            duration = max(0.0, len(y) / sr - last_time)
            events.append({"time": last_time, "duration": duration, "chord": last_chord})
        return [e for e in events if e["chord"]]
    except Exception as e:  # noqa: BLE001
        logger.info("Chordino path failed: %s", e)
        return None


_PITCH = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]


def _librosa_chords(audio_path: Path) -> List[ChordEvent]:
    """Lightweight fallback: per-frame template matching against 24 triads."""
    import librosa  # type: ignore

    y, sr = librosa.load(str(audio_path), sr=22050, mono=True)
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr, hop_length=2048)
    times = librosa.frames_to_time(np.arange(chroma.shape[1]), sr=sr, hop_length=2048)

    templates = []
    labels = []
    maj = np.array([1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0], dtype=float)
    minor = np.array([1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0], dtype=float)
    for r in range(12):
        templates.append(np.roll(maj, r))
        labels.append(_PITCH[r])
        templates.append(np.roll(minor, r))
        labels.append(_PITCH[r] + "m")
    T = np.stack(templates, axis=0)
    T = T / np.linalg.norm(T, axis=1, keepdims=True)

    chroma_n = chroma / (np.linalg.norm(chroma, axis=0, keepdims=True) + 1e-9)
    scores = T @ chroma_n  # (24, frames)
    idx = scores.argmax(axis=0)

    # Collapse consecutive identical labels into events.
    events: List[ChordEvent] = []
    cur = idx[0]
    start = float(times[0])
    for i in range(1, len(idx)):
        if idx[i] != cur:
            events.append({"time": start, "duration": float(times[i] - start), "chord": labels[cur]})
            cur = idx[i]
            start = float(times[i])
    events.append({"time": start, "duration": float(times[-1] - start), "chord": labels[cur]})
    return events
