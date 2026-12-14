// `npm run check`: shows whether this PC has everything the worker needs.
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { config } from "./config.js";
import { isCs2Running } from "./cs2.js";

const ok = (label, good, hint = "") => console.log(`${good ? "OK  " : "MISSING"}  ${label}${!good && hint ? `  → ${hint}` : ""}`);

ok(`CS2: ${config.cs2Exe || "not found"}`, !!config.cs2Exe && fs.existsSync(config.cs2Exe), "install CS2 or set CS2_EXE in .env");
ok(`HLAE: ${config.hlaeDir}`, fs.existsSync(path.join(config.hlaeDir, "HLAE.exe")), "unzip HLAE into tools/hlae");
ok("HLAE's FFmpeg (tools/hlae/ffmpeg/bin/ffmpeg.exe)", fs.existsSync(path.join(config.hlaeDir, "ffmpeg", "bin", "ffmpeg.exe")),
  "copy tools/ffmpeg/bin into tools/hlae/ffmpeg/bin");
ok(`FFmpeg: ${config.ffmpeg}`, fs.existsSync(config.ffmpeg), "unzip FFmpeg into tools/ffmpeg");
ok(`FFprobe: ${config.ffprobe}`, fs.existsSync(config.ffprobe), "unzip FFmpeg into tools/ffmpeg");
ok("CS2 is closed (the worker starts its own)", !(await isCs2Running()), "close CS2");

const rabbit = new URL(config.amqpUrl);
const reachable = await new Promise((resolve) => {
  const s = net.createConnection({ host: rabbit.hostname, port: Number(rabbit.port || 5672) });
  s.once("connect", () => { s.destroy(); resolve(true); });
  s.once("error", () => resolve(false));
});
ok(`RabbitMQ at ${rabbit.hostname}:${rabbit.port || 5672}`, reachable, "docker compose up -d rabbitmq");

ok(`Whisper (voice chat subtitles): ${config.whisperExe}`, fs.existsSync(config.whisperExe),
  "optional: unzip whisper.cpp into tools/whisper (see README: Subtitles)");
ok(`Whisper model: ${config.whisperModel}`, fs.existsSync(config.whisperModel),
  "optional: put ggml-large-v3-turbo.bin in tools/whisper");
ok(`Demo parser (clean voice for subtitles): ${config.parserExe}`, fs.existsSync(config.parserExe),
  "optional: run update-2d-replay.bat to build it; without it subtitles use the game sound");
console.log(`Russian subtitles: ${config.anthropicKey ? "Claude (ANTHROPIC_API_KEY set), free Google Translate if it fails" : "free Google Translate (set ANTHROPIC_API_KEY to use Claude)"}`);

const music = fs.existsSync(config.musicDir)
  ? fs.readdirSync(config.musicDir).filter((f) => /\.(mp3|m4a|ogg|wav)$/i.test(f))
  : [];
console.log(`Music tracks in music/: ${music.length ? music.join(", ") : "none (Highlite Reels render without music)"}`);
