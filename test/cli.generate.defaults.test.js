import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdtemp, mkdir, symlink, writeFile } from "node:fs/promises";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "..");
const CLI_PATH = path.resolve(PROJECT_ROOT, "src/cli.js");

const runCli = ({ scriptPath = CLI_PATH, args, cwd, env }) =>
  new Promise((resolve) => {
    const child = spawn("node", [scriptPath, ...args], {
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
  const root = await mkdtemp(path.join(os.tmpdir(), "immagina-defaults-cli-test-"));
  const cwd = path.join(root, "cwd");
  const home = path.join(root, "home");
  await mkdir(cwd, { recursive: true });
  await mkdir(home, { recursive: true });
  return { cwd, home };
};

const writePresetFile = async ({ cwd, content }) => {
  await writeFile(path.join(cwd, "immagina.presets.yaml"), `${content.trim()}\n`, "utf8");
};

test("cli executes when invoked through a symlink path", async () => {
  const { cwd } = await createSandbox();
  const symlinkPath = path.join(cwd, "immagina-cli-link.js");
  await symlink(CLI_PATH, symlinkPath);

  const result = await runCli({
    scriptPath: symlinkPath,
    args: ["--help"],
    cwd,
    env: process.env,
  });

  assert.equal(result.code, 0);
  assert.match(result.stdout, /Usage: immagina/);
});

test("generate dry-run uses defaults.modelPreset and defaults.sizePreset when flags are omitted", async () => {
  const { cwd, home } = await createSandbox();
  await writePresetFile({
    cwd,
    content: `
version: 1
defaults:
  modelPreset: test-model
  sizePreset: square
  format: png
  timeoutSeconds: 120
modelPresets:
  test-model:
    provider: replicate
    model: black-forest-labs/flux-schnell
sizePresets:
  square:
    imageSize: 1024x1024
`,
  });

  const result = await runCli({
    args: [
      "generate",
      "--prompt",
      "dry run defaults",
      "--output",
      "./out/defaults.png",
      "--dry-run",
      "--json",
    ],
    cwd,
    env: {
      ...process.env,
      HOME: home,
    },
  });

  assert.equal(result.code, 0);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.dryRun, true);
  assert.equal(payload.resolved.modelPresetName, "test-model");
  assert.equal(payload.resolved.sizePresetName, "square");
});

test("generate dry-run returns a clear error when preset flags are omitted and defaults are missing", async () => {
  const { cwd, home } = await createSandbox();
  await writePresetFile({
    cwd,
    content: `
version: 1
defaults:
  format: png
  timeoutSeconds: 120
modelPresets:
  test-model:
    provider: replicate
    model: black-forest-labs/flux-schnell
sizePresets:
  square:
    imageSize: 1024x1024
`,
  });

  const result = await runCli({
    args: [
      "generate",
      "--prompt",
      "dry run defaults missing",
      "--output",
      "./out/defaults-missing.png",
      "--dry-run",
      "--json",
    ],
    cwd,
    env: {
      ...process.env,
      HOME: home,
    },
  });

  assert.equal(result.code, 1);
  const payload = JSON.parse(result.stderr);
  assert.equal(payload.ok, false);
  assert.match(
    payload.error.message,
    /modelPreset is required\. Pass --model-preset or set defaults\.modelPreset in immagina\.presets\.yaml/,
  );
});
