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
