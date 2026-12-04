// `npm run replay -- <jobId> [--no-upload]`: runs a job the worker saved earlier (work/jobs/<jobId>/job.json)
// without RabbitMQ. Progress is printed instead of sent to the backend.
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import { render } from "./job.js";
import { log } from "./log.js";

const [jobId, ...flags] = process.argv.slice(2);
if (!jobId) {
  console.log("usage: npm run replay -- <jobId> [--no-upload]");
  process.exit(1);
}
const job = JSON.parse(fs.readFileSync(path.join(config.workDir, "jobs", jobId, "job.json"), "utf8"));
if (flags.includes("--no-upload")) {
  job.videoUploadUrl = null;
  job.thumbnailUploadUrl = null;
}
try {
  await render(job, (status, progress) => log(`progress: ${status} ${progress}%`));
  log("replay finished");
} catch (e) {
  log(`replay failed: ${e.message}`);
  process.exit(1);
}
