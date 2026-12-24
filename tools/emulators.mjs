// Runs a command with the local Firebase emulators on (made-up project, never live).
//   node tools/emulators.mjs <auth,firestore|firestore> "<command>"
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";

const jdk = "D:/Claude Code/tools/jdk-21.0.13.1+2";
const env = { ...process.env };
if (existsSync(jdk)) {
  env.JAVA_HOME = jdk;
  const key = Object.keys(env).find((name) => name.toLowerCase() === "path") ?? "PATH";
  env[key] = join(jdk, "bin") + delimiter + env[key];
}
const [only, command] = process.argv.slice(2);
spawn(`firebase emulators:exec --only ${only} --project demo-operionos "${command}"`, {
  shell: true, stdio: "inherit", env, cwd: fileURLToPath(new URL("..", import.meta.url)),
}).on("exit", (code) => process.exit(code ?? 1));
