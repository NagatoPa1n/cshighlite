# cshighlite render worker

Runs on a Windows PC with CS2. Takes jobs from RabbitMQ (`render.jobs`), records each highlight
in CS2 with HLAE, edits the clip or fragmovie with FFmpeg, uploads the MP4 and thumbnail, and
reports progress on `render.events`.

## Setup

1. Node.js 22.15+ and Steam with CS2 installed. Steam must be running and signed in.
2. Download into `tools/` (not committed):
   - HLAE from https://github.com/advancedfx/advancedfx/releases → unzip to `tools/hlae`
     (use the newest release: HLAE has to match the current CS2 version)
   - FFmpeg for Windows (e.g. https://www.gyan.dev/ffmpeg/builds/) → unzip so that
     `tools/ffmpeg/bin/ffmpeg.exe` exists
   - Copy `tools/ffmpeg/bin` to `tools/hlae/ffmpeg/bin` (HLAE records through its own FFmpeg)
3. `npm install`
4. `npm run check`: every line should say OK
5. Optional: music for fragmovies in `music/` (`track-1.mp3`, …)

## Run

```
npm start
```

Leave the PC alone while it records: the worker starts CS2 itself (windowed), plays the demo,
records, and closes CS2 again. CS2 must be closed when a job starts.

CS2 is started with `-insecure`, so VAC is off and it can't join secured servers. Never remove
that flag: HLAE must not be used on VAC-secured servers.

## How a job is recorded

1. Download the demo (`.dem.zst` / `.dem.gz` are unpacked) into `work/demos`.
2. Start CS2 through HLAE with the network console on `NETCON_PORT`; send commands over it.
3. `playdemo`, then per highlight: `mirv_cmd addAtTick` schedules `mirv_streams record start/end`
   at the highlight's ticks, `demo_gototick` jumps just before it, `spec_lock_to_accountid`
   follows the player, `demo_resume` plays it.
4. FFmpeg scales/crops to 16:9 or 9:16, slows down the last kill, joins fragmovie parts with
   the chosen transition, mixes in music, and writes `final.mp4` plus a thumbnail.

Each job keeps `work/jobs/<jobId>/cs2-console.log` (everything CS2 printed) and the final video.

Settings: see `.env.example`.

## End screen

Every video ends with a short end screen: the player's FACEIT level ring, nickname,
"FACEIT Level N · ELO", the clip name, then "Clipped with CSHighlite" and the website address.

- The backend sends the data in `job.outro` (null when a Pro user hid it). Length: `OUTRO_SECONDS` in the backend `.env`.
- The layout is `endscreen/endscreen.html` (same as EndCardWide / EndCardTall on the design canvas).
  Preview it in a browser: `endscreen.html#{"nickname":"k1ller_uz","level":10,"elo":2450,"vertical":false}`
- The worker draws it with headless Microsoft Edge (or Chrome; set `BROWSER_EXE` if it is somewhere else),
  turns it into a clip with FFmpeg and joins it after the last highlight, so music and transitions cover it.
- If no browser is found or drawing fails, the video is still made, just without the end screen.

## Subtitles (voice chat)

Videos can have subtitles of what players say on voice chat, with the speaker's name in their team color.
The player picks Off, Original, English or Русский on the render form.

1. Download the Windows build of whisper.cpp from https://github.com/ggml-org/whisper.cpp/releases
   (`whisper-cublas-...-bin-x64.zip` for an NVIDIA GPU, otherwise `whisper-bin-x64.zip`) and unzip it into
   `tools/whisper`, so `tools/whisper/whisper-cli.exe` exists.
2. Download the model `ggml-large-v3-turbo.bin` (about 1.6 GB, multilingual) from
   https://huggingface.co/ggerganov/whisper.cpp/tree/main into `tools/whisper`.
3. Russian lines are translated for free with Google Translate (no key). Optional: put an Anthropic API key
   in `.env` as `ANTHROPIC_API_KEY` to translate with Claude instead, which knows gaming slang better
   (a clip costs a fraction of a cent; if it fails, the free one is used). English: Whisper translates by itself.
4. The demo parser built for Windows, `tools/parser/cshl-parser.exe`: `update-2d-replay.bat` builds it
   (with Docker). It takes each player's own voice out of the demo (`cshl-parser -voice match.dem -out dir`),
   once per demo, kept in `work/voice/`.
5. `npm run check` shows whether everything is found.

With the parser in place, Whisper hears each player's clean voice, one clip at a time, without the
gunfire around it, and the name on each line is the player who said it. Without it, the voice is cut out
of the recording's game sound and the name is whoever's mic was on (from the 2D replay's voice data;
matches parsed before that was added get lines without names until they are re-scanned).
Your FFmpeg needs libass (the gyan.dev builds have it).
