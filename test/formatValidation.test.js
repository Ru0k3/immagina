import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { mkdtemp, writeFile } from "node:fs/promises";
import { createOutputLayoutService } from "../src/deps/services/createOutputLayoutService.js";
import { createPresetService } from "../src/deps/services/createPresetService.js";

test("createRunPlan rejects a format that escapes the run folder", async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "immagina-format-test-"));
  const service = createOutputLayoutService({ cwd });

  await assert.rejects(
    service.createRunPlan({
      baseOutputDir: "out",
      prompt: "demo",
      count: 1,
      format: "../../../evil",
    }),
    /Invalid format/,
  );
});

test("createRunPlan accepts a plain format", async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "immagina-format-test-"));
  const service = createOutputLayoutService({ cwd });

  const plan = await service.createRunPlan({
    baseOutputDir: "out",
    prompt: "demo",
    count: 1,
    format: "PNG",
  });

  assert.equal(plan.outputs[0].fileName, "demo-001.png");
});

test("preset resolution rejects a format with path separators", async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "immagina-format-test-"));
  await writeFile(
    path.join(cwd, "immagina.presets.yaml"),
    [
      "version: 1",
      "defaults:",
      "  modelPreset: m",
      "  sizePreset: s",
      "  format: ../../../evil",
      "modelPresets:",
      "  m:",
      "    provider: replicate",
      "    model: owner/model",
      "sizePresets:",
      "  s:",
      "    imageSize: 1024x1024",
      "",
    ].join("\n"),
    "utf8",
  );
  const service = createPresetService({ cwd });

  assert.throws(() => service.getPreset({}), /Invalid format/);
});
