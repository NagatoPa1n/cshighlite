import amqp from "amqplib";
import { config, QUEUES } from "./config.js";
import { render } from "./job.js";
import { log } from "./log.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  log(`render worker starting (CS2: ${config.cs2Exe || "not found"})`);
  for (;;) {
    try {
      await consume();
    } catch (e) {
      log(`RabbitMQ connection lost: ${e.message}; retrying in 5s`);
      await sleep(5000);
    }
  }
}

async function consume() {
  const conn = await amqp.connect(config.amqpUrl);
  const channel = await conn.createChannel();
  await channel.assertQueue(QUEUES.jobs, { durable: true });
  await channel.assertQueue(QUEUES.events, { durable: true });
  // One job at a time: this PC has one CS2.
  await channel.prefetch(1);

  const closed = new Promise((_, reject) => {
    conn.on("close", () => reject(new Error("connection closed")));
    conn.on("error", reject);
  });

  log(`waiting for jobs on ${QUEUES.jobs}`);
  await channel.consume(QUEUES.jobs, async (msg) => {
    if (!msg) return;
    let job;
    try {
      job = JSON.parse(msg.content.toString());
    } catch {
      log("dropping a message that is not JSON");
      channel.ack(msg);
      return;
    }
    const report = (status, progress, error = null, extra = {}) => {
      channel.sendToQueue(QUEUES.events, Buffer.from(JSON.stringify({ jobId: job.jobId, status, progress, error, ...extra })), {
        contentType: "application/json",
        persistent: true,
      });
    };
    try {
      const kills = await render(job, report);
      report("DONE", 100, null, { kills });
      log(`job ${job.jobId} done`);
    } catch (e) {
      log(`job ${job.jobId} failed: ${e.message}`);
      report("FAILED", 0, e.message.slice(0, 500));
    }
    // Failed jobs aren't retried automatically: a broken demo would fail forever.
    channel.ack(msg);
  });
  await closed;
}

// Last line of defence: a stray error must fail one job at most, never stop the worker.
process.on("unhandledRejection", (e) => log(`unhandled error (worker keeps running): ${e?.stack ?? e}`));

main();
