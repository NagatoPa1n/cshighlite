import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import zlib from "node:zlib";
import { config } from "./config.js";
import { log } from "./log.js";

/**
 * Downloads a match demo once and keeps it (several highlights usually share a demo).
 * FACEIT demos come as .dem.zst / .dem.gz; CS2 needs the plain .dem.
 */
export async function getDemo(matchId, url) {
  const dir = path.join(config.workDir, "demos");
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, `match-${matchId}.dem`);
  if (fs.existsSync(target)) return target;

  log(`downloading demo for match ${matchId}`);
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Demo download failed: HTTP ${res.status}`);
  const raw = `${target}.download`;
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(raw));

  const magic = Buffer.alloc(4);
  const fd = fs.openSync(raw, "r");
  fs.readSync(fd, magic, 0, 4, 0);
  fs.closeSync(fd);

  let decompress = null;
  if (magic[0] === 0x1f && magic[1] === 0x8b) decompress = zlib.createGunzip();
  else if (magic.equals(Buffer.from([0x28, 0xb5, 0x2f, 0xfd]))) decompress = zlib.createZstdDecompress();

  if (decompress) {
    const tmp = `${target}.part`;
    await pipeline(fs.createReadStream(raw), decompress, fs.createWriteStream(tmp));
    fs.rmSync(raw);
    fs.renameSync(tmp, target);
  } else {
    fs.renameSync(raw, target);
  }
  log(`demo ready: ${target} (${(fs.statSync(target).size / 1e6).toFixed(0)} MB)`);
  return target;
}
