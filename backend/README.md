# Lux Chord Studio — Backend

Backend de análisis musical para Lux Chord Studio.
Hecho con **FastAPI** + **madmom** + **Chordino (Vamp)** + **Demucs** + **yt-dlp** + **Spotify**.

## Endpoints

| Método | Ruta | Para qué |
|---|---|---|
| GET | `/` | Saludo |
| GET | `/health` | Liveness check (rápido) |
| GET | `/info` | Reporta qué engines están disponibles |
| POST | `/analyze/full` | Pipeline completo (recomendado) |
| POST | `/analyze/structure` | Solo beats / downbeats / key |
| POST | `/analyze/chords` | Solo acordes |
| POST | `/youtube/fetch` | Baja audio de YouTube |

### `POST /analyze/full`

Form-data:
- `file`: MP3/WAV (opcional)
- `youtube_url`: URL de YouTube (opcional, si no mandas `file`)

Query params:
- `separate=true|false` — correr Demucs primero (default `true`)
- `validate_with_spotify=true|false` (default `true`)
- `spotify_query` — título/artista o URL de Spotify
- `max_chords_per_bar=1..4` (default `3`)

Respuesta:
```json
{
  "key": "G major",
  "bpm": 120.0,
  "timeSignature": 4,
  "beats": [0.0, 0.5, 1.0, ...],
  "downbeats": [0.0, 2.0, 4.0, ...],
  "bars": [
    { "index": 0, "start": 0.0, "end": 2.0,
      "chords": [
        { "chord": "G",  "start": 0.0, "duration": 1.0, "beatStart": 0.0 },
        { "chord": "D/F#","start": 1.0, "duration": 1.0, "beatStart": 2.0 }
      ]
    }
  ],
  "chords": [...],
  "duration": 184.2,
  "source": "spotify-validated",
  "spotify": { "key": "G", "mode": "major", "tempo": 120.0, ... }
}
```

## Variables de entorno

| Variable | Requerido | Descripción |
|---|---|---|
| `PORT` | sí (lo da Railway) | Puerto HTTP |
| `SPOTIFY_CLIENT_ID` | opcional | Para validar key/BPM con datos oficiales |
| `SPOTIFY_CLIENT_SECRET` | opcional | Idem |
| `YOUTUBE_COOKIES` | opcional | Ruta a un cookies.txt si YouTube te bloquea |

## Requisitos de hosting

- **RAM mínima: 2 GB** (Demucs + madmom + TF). En Railway → **plan Hobby**.
- **Storage**: ~3 GB (modelos pre-cacheados en imagen).
- **Build timeout**: 600 s (la imagen tarda; los modelos se descargan en build).
- **Healthcheck timeout**: 300 s (cold start de TF + Torch).

## Desarrollo local

```bash
cd backend
docker build -t lux-backend .
docker run -p 8000:8000 \
  -e SPOTIFY_CLIENT_ID=... \
  -e SPOTIFY_CLIENT_SECRET=... \
  lux-backend
curl http://localhost:8000/health
```

## Despliegue en Railway

1. Push a GitHub.
2. Railway → New Project → Deploy from Repo.
3. **Settings → Root Directory: `backend`**
4. **Settings → Plan: Hobby ($5/mes)**, RAM 2GB.
5. Variables → agrega `SPOTIFY_CLIENT_ID` y `SPOTIFY_CLIENT_SECRET`.
6. Deploy. El primer build tarda ~10 min.
7. Verifica: `curl https://tu-app.up.railway.app/info`

# Deploy marker: Lux Chord Studio 2.0.0 — 2026-06-10T02:17:43Z
