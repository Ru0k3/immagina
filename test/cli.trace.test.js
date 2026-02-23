import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "..");
const CLI_PATH = path.resolve(PROJECT_ROOT, "src/cli.js");

const runCli = ({ args, cwd, env }) =>
  new Promise((resolve) => {
    const child = spawn("node", [CLI_PATH, ...args], {
      cwd,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("close", (code) => {
      resolve({ code, stdout, stderr });
    });
  });

const createSandbox = async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "immagina-trace-cli-test-"));
  const cwd = path.join(root, "cwd");
  const home = path.join(root, "home");
  await mkdir(cwd, { recursive: true });
  await mkdir(home, { recursive: true });
  return { cwd, home };
};

test("trace returns stored metadata as json", async () => {
  const { cwd, home } = await createSandbox();
  const filePath = path.join(cwd, "asset.png");
  const bytes = Buffer.from("trace-success");
  const md5 = createHash("md5").update(bytes).digest("hex");
  await writeFile(filePath, bytes);

  const storePath = path.join(home, ".immagina", "provenance.json");
  await mkdir(path.dirname(storePath), { recursive: true });
  await writeFile(
    storePath,
    `${JSON.stringify(
      {
        version: 1,
        records: [
          {
            md5,
            provider: "replicate",
            model: "owner/model",
            imageSize: "1024x1024",
            prompt: "trace me",
          },
        ],
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  const result = await runCli({
    args: ["trace", filePath, "--json"],
    cwd,
    env: {
      ...process.env,
      HOME: home,
    },
  });

  assert.equal(result.code, 0);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.md5, md5);
  assert.equal(payload.prompt, "trace me");
  assert.equal(payload.model, "owner/model");
});

test("trace returns json error for unknown metadata hash", async () => {
  const { cwd, home } = await createSandbox();
  const filePath = path.join(cwd, "unknown.png");
  await writeFile(filePath, Buffer.from("unknown-hash"));

  const result = await runCli({
    args: ["trace", filePath, "--json"],
    cwd,
    env: {
      ...process.env,
      HOME: home,
    },
  });

  assert.equal(result.code, 1);
  const payload = JSON.parse(result.stderr);
  assert.equal(payload.ok, false);
  assert.match(payload.error.message, /No generation metadata found/);
});

test("trace returns json error for missing file path", async () => {
  const { cwd, home } = await createSandbox();

  const result = await runCli({
    args: ["trace", path.join(cwd, "does-not-exist.png"), "--json"],
    cwd,
    env: {
      ...process.env,
      HOME: home,
    },
  });

  assert.equal(result.code, 1);
  const payload = JSON.parse(result.stderr);
  assert.equal(payload.ok, false);
  assert.match(payload.error.message, /File not found:/);
});
