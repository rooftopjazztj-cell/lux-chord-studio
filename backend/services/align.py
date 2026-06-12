"""Align continuous chord events to musical bars.

Given:
  - chord events: [{ time, duration, chord }]
  - downbeats:    [t0, t1, t2, ...]    (one per bar start)
  - beats:        [...]                (used to subdivide bars)
  - beats_per_bar (3, 4, ...)

We produce, for each bar, the dominant chord per quarter-beat group,
collapsing identical neighbors. The result is a list of bars where each
bar carries 1, 2 or 3 chord slots — enough to express "Cmaj7 | Cmaj7
F | G7" without flooding the renderer with micro-changes.
"""
from __future__ import annotations

from typing import List, TypedDict

from .chords import ChordEvent


class BarSlot(TypedDict):
    chord: str
    start: float
    duration: float
    beatStart: float  # bar-relative beat index (0.0 = downbeat)


class Bar(TypedDict):
    index: int
    start: float
    end: float
    chords: List[BarSlot]


def _chord_at(events: List[ChordEvent], t: float) -> str:
    """Find the chord active at time t. Linear scan (events are short)."""
    for e in events:
        if e["time"] <= t < e["time"] + e["duration"]:
            return e["chord"]
    # If past the last event, return the last chord (helps the tail bars).
    return events[-1]["chord"] if events else ""


def align_to_bars(
    chord_events: List[ChordEvent],
    beats: List[float],
    downbeats: List[float],
    beats_per_bar: int,
    audio_duration: float,
    max_chords_per_bar: int = 3,
) -> List[Bar]:
    if not downbeats or not chord_events:
        return []

    # Ensure we have an "end" boundary after the last downbeat.
    bar_boundaries = list(downbeats) + [audio_duration]
    bars: List[Bar] = []

    for i in range(len(bar_boundaries) - 1):
        bar_start = bar_boundaries[i]
        bar_end = bar_boundaries[i + 1]
        bar_len = max(bar_end - bar_start, 1e-3)

        # Sample max_chords_per_bar evenly-spaced positions inside the bar
        # (e.g. for max=3 → t=1/6, 3/6, 5/6 of the bar).
        slots: List[BarSlot] = []
        for k in range(max_chords_per_bar):
            frac = (2 * k + 1) / (2 * max_chords_per_bar)
            t = bar_start + frac * bar_len
            chord = _chord_at(chord_events, t)
            beat_start = frac * beats_per_bar
            if not chord:
                continue
            if slots and slots[-1]["chord"] == chord:
                # Extend the previous slot rather than adding a duplicate.
                slots[-1]["duration"] = (bar_start + (k + 1) * bar_len / max_chords_per_bar) - slots[-1]["start"]
                continue
            slots.append(
                {
                    "chord": chord,
                    "start": bar_start + k * bar_len / max_chords_per_bar,
                    "duration": bar_len / max_chords_per_bar,
                    "beatStart": beat_start,
                }
            )

        bars.append({"index": i, "start": bar_start, "end": bar_end, "chords": slots})

    return bars
