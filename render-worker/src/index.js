import { randomUUID } from "node:crypto";
import amqp from "amqplib";
import { config, QUEUES } from "./config.js";
import { sendUnsent } from "./deliver.js";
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

  // New storage links from the backend: a question with its answer coming back on this channel.
  const waiting = new Map();
  await channel.consume("amq.rabbitmq.reply-to", (msg) => {
    if (!msg) return;
    const answer = waiting.get(msg.properties.correlationId);
    try {
      answer?.(JSON.parse(msg.content.toString()));
    } catch {
      answer?.(null);
    }
  }, { noAck: true });
  const askLinks = (jobId) => new Promise((resolve) => {
    const correlationId = randomUUID();
    const done = (links) => {
      clearTimeout(timer);
      waiting.delete(correlationId);
      resolve(links);
    };
    const timer = setTimeout(done, 15_000, null);
    waiting.set(correlationId, done);
    channel.sendToQueue(QUEUES.links, Buffer.from(JSON.stringify({ jobId })), {
      contentType: "application/json", correlationId, replyTo: "amq.rabbitmq.reply-to", expiration: "15000",
    });
  });
  const send = (jobId, status, progress, error = null) => {
    channel.sendToQueue(QUEUES.events, Buffer.from(JSON.stringify({ jobId, status, progress, error })), {
      contentType: "application/json",
      persistent: true,
    });
  };
  // Finished videos that couldn't be uploaded: now, after each job and every 10 minutes; never during a job.
  let busy = false;
  const sendWaiting = async () => {
    if (busy) return;
    busy = true;
    try {
      await sendUnsent(askLinks, send);
    } catch (e) {
      log(`sending waiting videos: ${e.message}`);
    } finally {
      busy = false;
    }
  };

  const closed = new Promise((_, reject) => {
    conn.on("close", () => reject(new Error("connection closed")));
    conn.on("error", reject);
  });

  await sendWaiting();
  const again = setInterval(sendWaiting, 10 * 60_000);
  closed.catch(() => clearInterval(again));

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
    const report = (status, progress, error = null) => send(job.jobId, status, progress, error);
    while (busy) await sleep(500);
    busy = true;
    try {
      await render(job, report, askLinks);
      report("DONE", 100);
      log(`job ${job.jobId} done`);
    } catch (e) {
      log(`job ${job.jobId} failed: ${e.message}`);
      report("FAILED", 0, e.message.slice(0, 500));
    } finally {
      busy = false;
    }
    // Failed jobs aren't retried automatically: a broken demo would fail forever.
    channel.ack(msg);
  });
  await closed;
}

// Last line of defence: a stray error must fail one job at most, never stop the worker.
process.on("unhandledRejection", (e) => log(`unhandled error (worker keeps running): ${e?.stack ?? e}`));

main();
