// Claude Code hook: before Claude Code runs `git commit` or `git push`, run lint and the tests.
// If either fails, the commit is blocked and Claude Code sees why, so it fixes the problem first.
// It only checks commits Claude Code makes. Commits you type in your own terminal aren't affected.
import { execSync } from "node:child_process";

let input = "";
for await (const chunk of process.stdin) input += chunk;

let command = "";
try {
  command = JSON.parse(input)?.tool_input?.command ?? "";
} catch {
  process.exit(0);
}

if (!/\bgit\s+(commit|push)\b/.test(command)) process.exit(0);

const checks = [
  ["npm run lint --silent", "Lint"],
  ["npm run test:names --silent", "No-article test"],
  ["npm run test:dates --silent", "Date test"],
];

for (const [cmd, name] of checks) {
  try {
    execSync(cmd, { stdio: "pipe", cwd: process.env.CLAUDE_PROJECT_DIR || process.cwd() });
  } catch (err) {
    const out = `${err.stdout ?? ""}${err.stderr ?? ""}`
      .split("\n")
      .filter((l) => l.trim() && !/node:internal|^\s+at |\(node:/.test(l))
      .slice(-30)
      .join("\n");
    console.error(`${name} failed, so this commit is blocked. Fix it, then commit again.\n\n${out}`);
    process.exit(2);
  }
}
process.exit(0);
