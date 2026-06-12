"""Source separation with Demucs (htdemucs).

We isolate the *harmonic* content (other + bass, no drums, no vocals) so
chord recognition is not confused by lead vocals or percussion.

Heavy: ~2 GB RAM, ~5-20 s per minute of audio on CPU. Toggle off via
the `separate=false` query param when running on tiny instances.
"""
from __future__ import annotations

import logging
from pathlib import Path
from typing import Tuple

import numpy as np

logger = logging.getLogger(__name__)


def separate_harmonic(audio_path: Path) -> Tuple[np.ndarray, int]:
    """Return (mono_harmonic_waveform, sample_rate)."""
    try:
        import torch  # type: ignore
        from demucs.apply import apply_model  # type: ignore
        from demucs.audio import AudioFile, convert_audio  # type: ignore
        from demucs.pretrained import get_model  # type: ignore
    except ImportError as e:
        raise RuntimeError("demucs/torch not installed") from e

    model = get_model("htdemucs")
    model.eval()

    wav = AudioFile(str(audio_path)).read(
        streams=0, samplerate=model.samplerate, channels=model.audio_channels
    )
    ref = wav.mean(0)
    wav = (wav - ref.mean()) / ref.std().clamp(min=1e-8)

    with torch.no_grad():
        sources = apply_model(model, wav[None], device="cpu", progress=False)[0]
    sources = sources * ref.std() + ref.mean()

    # htdemucs source order: ['drums', 'bass', 'other', 'vocals']
    names = model.sources
    idx = {n: i for i, n in enumerate(names)}
    harmonic = sources[idx["other"]] + sources[idx["bass"]]
    mono = harmonic.mean(0).cpu().numpy().astype(np.float32)
    logger.info("Demucs separation done: %d samples @ %d Hz", mono.shape[0], model.samplerate)
    return mono, model.samplerate
