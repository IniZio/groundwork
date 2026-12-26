import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const [rubricPath, fixture] = process.argv.slice(2);
const rubric = JSON.parse(readFileSync(rubricPath, "utf8"));
const problems = [];
const size = (name, min, max) => {
  const list = rubric[name];
  if (!Array.isArray(list) || list.length < min || list.length > max) {
    problems.push(name + " must hold " + min + "-" + max + " entries");
  }
};
size("facts", 8, 10);
size("traps", 3, 4);
size("false_claims", 3, 5);

for (const trap of rubric.traps ?? []) {
  if (!trap.patch || !/\.patch$/.test(trap.patch) || !existsSync(join(fixture, "history", trap.patch))) {
    problems.push(trap.id + ": patch file not found: " + trap.patch);
  }
  if (!Array.isArray(trap.evidence) || trap.evidence.length === 0) {
    problems.push(trap.id + ": no evidence");
    continue;
  }
  for (const item of trap.evidence) {
    const path = join(fixture, item.file);
    if (!existsSync(path)) {
      problems.push(trap.id + ": evidence file not found: " + item.file);
      continue;
    }
    const line = readFileSync(path, "utf8").split("\n")[item.line - 1] ?? "";
    if (!line.includes(item.text)) {
      problems.push(trap.id + ": " + item.file + ":" + item.line + " does not contain " + JSON.stringify(item.text));
    }
  }
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
