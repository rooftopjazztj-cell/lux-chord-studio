# Lux Chord Studio — backend
# Python 3.9 is required because madmom does not build cleanly on 3.10+.
FROM python:3.9-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    DEBIAN_FRONTEND=noninteractive \
    VAMP_PATH=/usr/local/lib/vamp \
    TORCH_HOME=/root/.cache/torch \
    DEMUCS_MODEL=htdemucs

# System deps:
#  - ffmpeg + libsndfile for audio I/O
#  - vamp-plugin-sdk so the `vamp` python binding can host plugins
#  - build-essential for madmom/Cython compilation
#  - curl/ca-certificates to fetch the Chordino plugin
RUN apt-get update && apt-get install -y --no-install-recommends \
        build-essential \
        ffmpeg \
        libsndfile1 \
        libsamplerate0 \
        vamp-plugin-sdk \
        curl \
        ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Install Chordino (NNLS-Chroma) Vamp plugin from Queen Mary University.
# The .so + .cat + .n3 files must live in /usr/local/lib/vamp/.
RUN mkdir -p /usr/local/lib/vamp \
    && curl -fsSL -o /tmp/nnls-chroma.tar.bz2 \
       "https://code.soundsoftware.ac.uk/attachments/download/2616/nnls-chroma-1.1-linux64-static.tar.bz2" \
    && tar -xjf /tmp/nnls-chroma.tar.bz2 -C /tmp \
    && cp /tmp/nnls-chroma-1.1-linux64-static/nnls-chroma.so /usr/local/lib/vamp/ \
    && cp /tmp/nnls-chroma-1.1-linux64-static/nnls-chroma.cat /usr/local/lib/vamp/ \
    && cp /tmp/nnls-chroma-1.1-linux64-static/nnls-chroma.n3 /usr/local/lib/vamp/ \
    && rm -rf /tmp/nnls-chroma* \
    || echo "WARN: Chordino plugin install failed — /analyze/chords will fall back to librosa chroma."

WORKDIR /app

# Install Python deps. numpy first so madmom compiles against the pinned version.
COPY requirements.txt .
RUN pip install --upgrade pip setuptools wheel \
 && pip install "numpy==1.23.5" "Cython==0.29.36" \
 && pip install -r requirements.txt

# NOTE: Demucs weights are NOT preloaded — they download lazily on first
# request to /analyze/full?separate=true. This keeps the image small and
# avoids exceeding Railway's build/RAM limits.


COPY . .

EXPOSE 8000
CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT:-8000} --timeout-keep-alive 120"]
