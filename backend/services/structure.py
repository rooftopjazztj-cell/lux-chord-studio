"""Beat, downbeat and key detection via madmom (with librosa fallbacks)."""
from __future__ import annotations

import logging
from pathlib import Path
from typing import List, Optional, Tuple

import numpy as np

logger = logging.getLogger(__name__)

PITCH_CLASSES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]


def detect_beats_and_downbeats(audio_path: Path) -> Tuple[List[float], List[float], int]:
    """Return (beats_s, downbeats_s, beats_per_bar).

    Uses madmom's RNN+DBN downbeat tracker. Falls back to librosa beat
    tracking + a naive 4/4 assumption if madmom is unavailable.
    """
    try:
        from madmom.features.beats import RNNBeatProcessor  # noqa: F401
        from madmom.features.downbeats import (  # type: ignore
            DBNDownBeatTrackingProcessor,
            RNNDownBeatProcessor,
        )

        proc = DBNDownBeatTrackingProcessor(beats_per_bar=[3, 4], fps=100)
        act = RNNDownBeatProcessor()(str(audio_path))
        beats = proc(act)  # rows: [time_s, beat_index_in_bar]
        beat_times = beats[:, 0].astype(float).tolist()
        downbeats = beats[beats[:, 1] == 1][:, 0].astype(float).tolist()
        # Infer beats per bar from the most common spacing of downbeats.
        if len(downbeats) >= 2 and len(beat_times) >= 2:
            avg_beats = round(len(beat_times) / max(len(downbeats), 1))
            bpb = 4 if avg_beats not in (3, 4) else avg_beats
        else:
            bpb = 4
        return beat_times, downbeats, bpb
    except Exception as e:  # noqa: BLE001
        logger.warning("madmom downbeat failed (%s); falling back to librosa.", e)
        import librosa  # type: ignore

        y, sr = librosa.load(str(audio_path), sr=22050, mono=True)
        tempo, frames = librosa.beat.beat_track(y=y, sr=sr)
        beat_times = librosa.frames_to_time(frames, sr=sr).tolist()
        # Assume 4/4, downbeat every 4 beats.
        downbeats = beat_times[::4]
        return beat_times, downbeats, 4


def detect_key(audio_path: Path) -> Optional[str]:
    """Return a key like 'C major' / 'F# minor', or None on failure."""
    try:
        from madmom.features.key import CNNKeyRecognitionProcessor, key_prediction_to_label  # type: ignore

        proc = CNNKeyRecognitionProcessor()
        pred = proc(str(audio_path))
        label = key_prediction_to_label(pred)  # e.g. "A minor"
        return label
    except Exception as e:  # noqa: BLE001
        logger.warning("madmom key recognition failed (%s); using librosa Krumhansl.", e)
        return _librosa_key(audio_path)


def _librosa_key(audio_path: Path) -> Optional[str]:
    try:
        import librosa  # type: ignore

        y, sr = librosa.load(str(audio_path), sr=22050, mono=True)
        chroma = librosa.feature.chroma_cqt(y=y, sr=sr).mean(axis=1)
        # Krumhansl-Schmuckler profiles
        major = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
        minor = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])
        scores = []
        for i in range(12):
            scores.append(("major", i, float(np.corrcoef(np.roll(major, i), chroma)[0, 1])))
            scores.append(("minor", i, float(np.corrcoef(np.roll(minor, i), chroma)[0, 1])))
        mode, root, _ = max(scores, key=lambda s: s[2])
        return f"{PITCH_CLASSES[root]} {mode}"
    except Exception:  # noqa: BLE001
        return None


def detect_tempo(audio_path: Path) -> Optional[float]:
    try:
        import librosa  # type: ignore

        y, sr = librosa.load(str(audio_path), sr=22050, mono=True)
        tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
        return float(tempo)
    except Exception:  # noqa: BLE001
        return None
