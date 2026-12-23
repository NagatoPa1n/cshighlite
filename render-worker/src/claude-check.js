// test-claude-key.bat: asks Claude one tiny question, to see that ANTHROPIC_API_KEY in .env works. Never prints the key.
import { config } from "./config.js";

if (!config.anthropicKey) {
  console.log("There is no key. Put it in render-worker\\.env after ANTHROPIC_API_KEY=");
  process.exit(1);
}
try {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": config.anthropicKey, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: config.translateModel, max_tokens: 200, messages: [{ role: "user", content: "Reply with OK." }] }),
    signal: AbortSignal.timeout(30000),
  });
  if (res.ok) console.log(`OK: the key works (${config.translateModel}). Subtitles will use Claude.`);
  else {
    const why = (await res.json().catch(() => null))?.error?.message ?? "";
    console.log(`NOT WORKING (${res.status}): ${why}`);
    if (res.status === 401) console.log("The key is wrong or was deleted. Make a new one at https://platform.claude.com (API keys).");
    if (/credit/i.test(why)) console.log("Add money at https://platform.claude.com (Billing).");
    process.exitCode = 1;
  }
} catch (e) {
  console.log(`NOT WORKING: no connection to Claude (${e.message})`);
  process.exitCode = 1;
}
