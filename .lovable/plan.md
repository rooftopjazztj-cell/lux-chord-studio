## Objetivo

Reescribir `backend/` para que un MP3 (o link de YouTube) produzca un análisis armónico de calidad profesional: tonalidad correcta, beats/downbeats, y acordes alineados al compás (incluso 2–3 acordes por compás).

## Arquitectura final del backend

```text
                     ┌─────────────────────────────┐
   MP3 / YouTube ──► │  /analyze/full              │
                     │                             │
                     │  1. Ingest                  │
                     │     ├─ Upload MP3           │
                     │     └─ yt-dlp → MP3         │
                     │                             │
                     │  2. Demucs (htdemucs)       │
                     │     └─ extrae "other" +     │
                     │        "bass" (sin voz/dr.) │
                     │                             │
                     │  3. madmom                  │
                     │     ├─ Beat tracker         │
                     │     ├─ Downbeat tracker     │
                     │     └─ Key detector (CNN)   │
                     │                             │
                     │  4. Chordino (vamp plugin)  │
                     │     └─ acordes con tiempo   │
                     │                             │
                     │  5. Spotify (opcional)      │
                     │     └─ valida key + tempo   │
                     │                             │
                     │  6. Alignment               │
                     │     └─ acordes → compases   │
                     │        (1, 2 o 3 por bar)   │
                     └──────────────┬──────────────┘
                                    │
                                    ▼
              { key, bpm, timeSignature, beats[],
                downbeats[], bars[{start,end,chords[]}],
                chords[{time,duration,chord,roman}],
                source: "audio"|"spotify-validated" }
```

## Endpoints nuevos

- `GET  /health` — ya existe, se mantiene.
- `POST /analyze/full` — análisis completo (MP3 multipart o `{youtube_url}`).
- `POST /analyze/chords` — solo acordes (más rápido).
- `POST /analyze/structure` — solo beats/downbeats/key.
- `POST /youtube/fetch` — descarga audio de YouTube (interno).

## Stack de dependencias y realidades

| Librería | Para qué | Realidad |
|---|---|---|
| **madmom** | beats, downbeats, key | Requiere Python 3.9 + Cython. Fijamos versión exacta. |
| **Chordino / vamp** | acordes | Requiere instalar plugins Vamp nativos en el Dockerfile (apt). |
| **Demucs (htdemucs)** | separación de fuentes | Pesa ~80MB el modelo, requiere ~2–3GB RAM. **Necesita plan Hobby de Railway ($5/mes).** |
| **yt-dlp** | bajar YouTube | Funciona, pero Railway a veces es bloqueado por YouTube. Solución: cookies opcionales como secret. |
| **spotipy** | validar key/BPM | Necesita `SPOTIFY_CLIENT_ID` + `SPOTIFY_CLIENT_SECRET` (Client Credentials flow). |
| **librosa** | utilidades audio | Ya está. |

## Dockerfile actualizado

- Base: `python:3.9-slim` (madmom no anda en 3.11+).
- `apt install ffmpeg libsndfile1 vamp-plugin-sdk vamp-examples`.
- Descargar plugin Chordino (.so) a `/usr/local/lib/vamp/`.
- Pre-cachear modelo Demucs htdemucs en build para que el primer request no tarde 5min.

## Frontend

- `src/lib/transcription-client.ts`: agregar `analyzeFull(file | youtubeUrl)`.
- `src/lib/audio-analysis.ts`: cuando `isBackendConfigured()`, **saltar** el chroma/Basic Pitch local y consumir directamente `bars[]` del backend.
- Hook `useYoutubeLink.ts`: agregar botón "Analizar con backend" que llame `/analyze/full` con la URL.
- UI: mantener intacta. Solo cambia la fuente de los datos.

## Secrets necesarios

- `SPOTIFY_CLIENT_ID` (tú lo creas en developer.spotify.com → te pido pegarlo)
- `SPOTIFY_CLIENT_SECRET` (igual)
- `YOUTUBE_COOKIES` (opcional, solo si Railway empieza a recibir 403 de YouTube)

## Cambios en Railway (manual del usuario)

1. **Upgrade a plan Hobby** ($5/mes) — necesario para Demucs (~2GB RAM).
2. **Settings → Resources → Memory: 2GB mínimo**.
3. **Settings → Build → Healthcheck timeout: 300s** (Demucs tarda en cargar la 1ra vez).
4. Variables ya configuradas (`PORT` automático).

## Plan de implementación (orden de commits)

1. **Reescribir `backend/Dockerfile`**: Python 3.9, ffmpeg, vamp + Chordino plugin, pre-cache Demucs.
2. **Actualizar `backend/requirements.txt`**: pins exactos (madmom==0.16.1, numpy==1.23.5, scipy==1.10.1, demucs==4.0.1, vamp==1.1.0, yt-dlp, spotipy, etc.).
3. **Refactor `backend/app.py`** en módulos:
   - `backend/services/ingest.py` (upload + yt-dlp)
   - `backend/services/separation.py` (Demucs)
   - `backend/services/structure.py` (madmom beats/downbeats/key)
   - `backend/services/chords.py` (Chordino via vamp)
   - `backend/services/spotify.py` (validación opcional)
   - `backend/services/align.py` (cuantizar acordes a compases)
4. **Endpoint `/analyze/full`** que orquesta todo y devuelve JSON estable.
5. **Frontend**: `transcription-client.ts` con `analyzeFull()`, conectar al pipeline existente.
6. **Pedir secrets de Spotify** y guardarlos.
7. **Validar con un MP3 real** antes de cerrar.

## Lo que NO voy a tocar

- Piano roll, timeline, pentagrama, render de acordes, playback, teclado, sincronización, UI/UX, i18n.
- `src/integrations/supabase/*`.
- `src/routeTree.gen.ts`.

## Riesgos honestos

- **Demucs + madmom en el mismo container** puede pasar de 512MB. Si Railway tira OOM, plan B: hacer Demucs opcional con flag `?separate=false`.
- **Chordino plugin**: si el `apt` de Debian slim no trae el .so del plugin, lo descargo manualmente del sitio de Queen Mary (URL estable conocida).
- **yt-dlp en Railway**: ~70% de las veces funciona. Si falla, agregamos soporte de cookies.
- **Cold start** del backend con todos los modelos: 60–90s la primera petición. Después cachea.

## Para empezar necesito de ti

1. Confirmar que harás upgrade a Railway Hobby ($5/mes) — sin esto, Demucs no entra.
2. Crear app en https://developer.spotify.com/dashboard (gratis, 3 min):
   - "Create app" → nombre cualquiera → Redirect URI: `http://localhost` → Save.
   - Copia **Client ID** y **Client Secret**.
3. Me das el OK y empiezo a escribir código en este mismo turno; cuando llegue al paso 6 te pediré los 2 secrets con la herramienta segura (no los pegues en el chat).
