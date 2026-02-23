import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { createRunStoreService } from "../src/deps/services/createRunStoreService.js";

const makeSandbox = async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "immagina-run-store-test-"));
  const cwd = path.join(root, "cwd");
  const home = path.join(root, "home");
  await mkdir(cwd, { recursive: true });
  await mkdir(home, { recursive: true });
  return { cwd, home };
};

test("appendRun migrates legacy array-shaped run DB", async () => {
  const { cwd } = await makeSandbox();
  const service = createRunStoreService({ cwd });
  const dbPath = path.join(cwd, "out", "immagina.runs.json");

  await mkdir(path.dirname(dbPath), { recursive: true });
  await writeFile(
    dbPath,
    `${JSON.stringify([{ id: "legacy-1", createdAt: "2026-01-01T00:00:00.000Z" }], null, 2)}\n`,
    "utf8",
  );

  await service.appendRun({
    dbFilePath: dbPath,
    record: {
      id: "new-1",
      createdAt: "2026-01-02T00:00:00.000Z",
      command: "generate",
    },
  });

  const content = JSON.parse(await readFile(dbPath, "utf8"));
  assert.equal(content.version, 1);
  assert.equal(content.runs.length, 2);
  assert.equal(content.runs[0].id, "legacy-1");
  assert.equal(content.runs[1].id, "new-1");
});

test("appendRun migrates legacy object.items run DB", async () => {
  const { cwd } = await makeSandbox();
  const service = createRunStoreService({ cwd });
  const dbPath = path.join(cwd, "out", "immagina.runs.json");

  await mkdir(path.dirname(dbPath), { recursive: true });
  await writeFile(
    dbPath,
    `${JSON.stringify(
      {
        version: 0,
        items: [{ id: "legacy-item", createdAt: "2026-01-01T00:00:00.000Z" }],
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  await service.appendRun({
    dbFilePath: dbPath,
    record: {
      id: "new-2",
      createdAt: "2026-01-02T00:00:00.000Z",
      command: "generate-many",
    },
  });

  const content = JSON.parse(await readFile(dbPath, "utf8"));
  assert.equal(content.version, 1);
  assert.equal(content.runs.length, 2);
  assert.equal(content.runs[0].id, "legacy-item");
  assert.equal(content.runs[1].id, "new-2");
});

test("appendRun uses global default path under home directory", async () => {
  const { cwd, home } = await makeSandbox();
  const service = createRunStoreService({
    cwd,
    homeDir: home,
  });

  await service.appendRun({
    record: {
      id: "global-1",
      createdAt: "2026-01-03T00:00:00.000Z",
      command: "generate",
    },
  });

  const dbPath = path.join(home, ".immagina", "immagina.runs.json");
  const content = JSON.parse(await readFile(dbPath, "utf8"));
  assert.equal(content.version, 1);
  assert.equal(content.runs.length, 1);
  assert.equal(content.runs[0].id, "global-1");
});
