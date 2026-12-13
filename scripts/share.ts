/**
 * Opens a public tunnel to the local dev server so friends can use invite links.
 * Needs ngrok (free) with your authtoken set, and PUBLIC_URL in .env.local set
 * to your free static domain. Run it next to `npm run dev`.
 */
import { spawn } from "node:child_process";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());
const url = process.env.PUBLIC_URL?.replace(/\/$/, "");
if (!url) {
  console.error("Set PUBLIC_URL in .env.local to your ngrok static domain (https://....ngrok-free.app).");
  process.exit(1);
}

console.log(`Sharing http://localhost:3000 at ${url}`);
const ngrok = spawn("ngrok", ["http", `--url=${url}`, "3000"], { stdio: "inherit", shell: true });
ngrok.on("exit", (code) => process.exit(code ?? 0));
