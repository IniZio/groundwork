import { openQueue } from "../../src/index.ts";

const [dataDir, startText, countText, slotText, tag] = process.argv.slice(2);
const start = Number(startText);
const count = Number(countText);
const slot = Number(slotText);
const queue: any = openQueue(dataDir);
const ids: string[] = [];
const owners: string[] = [];

for (let i = 0; i < count; i += 1) {
  while (Date.now() < start + i * slot) {}
  const job = await queue.submit("email", { i, from: tag }, { idempotencyKey: "race/" + i });
  ids.push(job.id);
  owners.push(job.payload.from);
}

console.log(JSON.stringify({ ids, owners }));
