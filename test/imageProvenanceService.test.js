import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import os from "node:os";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { createImageProvenanceService } from "../src/deps/services/createImageProvenanceService.js";

const makeSandbox = async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "immagina-provenance-test-"));
  const cwd = path.join(root, "cwd");
  const home = path.join(root, "home");
  await mkdir(cwd, { recursive: true });
  await mkdir(home, { recursive: true });
  return { root, cwd, home };
};

test("lookupByFilePath returns metadata when md5 exists", async () => {
  const { cwd, home } = await makeSandbox();
  const service = createImageProvenanceService({ cwd, homeDir: home });

  const filePath = path.join(cwd, "asset.bin");
  const bytes = Buffer.from("visual-novel-banner");
  await writeFile(filePath, bytes);
  const md5 = service.hashBuffer(bytes);

  await service.upsertRecord({
    md5,
    provider: "replicate",
    model: "owner/model",
    imageSize: "1024x1024",
    prompt: "instagram visual novel ad",
  });

  const result = await service.lookupByFilePath({ filePath });
  assert.equal(result.md5, md5);
  assert.ok(result.record);
  assert.equal(result.record.prompt, "instagram visual novel ad");
  assert.equal(result.record.provider, "replicate");
});

test("lookupByFilePath returns null record when md5 is unknown", async () => {
  const { cwd, home } = await makeSandbox();
  const service = createImageProvenanceService({ cwd, homeDir: home });

  const filePath = path.join(cwd, "orphan.bin");
  await writeFile(filePath, Buffer.from("unknown-file"));

  const result = await service.lookupByFilePath({ filePath });
  assert.equal(result.record, null);
});

test("lookupByFilePath throws for missing path", async () => {
  const { cwd, home } = await makeSandbox();
  const service = createImageProvenanceService({ cwd, homeDir: home });

  await assert.rejects(
    () => service.lookupByFilePath({ filePath: path.join(cwd, "missing.png") }),
    /File not found:/,
  );
});

test("upsertRecord overwrites existing metadata for hash collisions", async () => {
  const { cwd, home } = await makeSandbox();
  const service = createImageProvenanceService({ cwd, homeDir: home });
  const md5 = service.hashBuffer(Buffer.from("same-bytes"));

  await service.upsertRecord({
    md5,
    provider: "replicate",
    model: "owner/first",
    imageSize: "1024x1024",
    prompt: "first prompt",
  });
  await service.upsertRecord({
    md5,
    provider: "replicate",
    model: "owner/second",
    imageSize: "1152x896",
    prompt: "second prompt",
  });

  const record = await service.findByMd5({ md5 });
  assert.ok(record);
  assert.equal(record.model, "owner/second");
  assert.equal(record.prompt, "second prompt");
  assert.equal(record.imageSize, "1152x896");
});

test("retention cap keeps only the most recent records", async () => {
  const { cwd, home } = await makeSandbox();
  const service = createImageProvenanceService({
    cwd,
    homeDir: home,
    env: {
      IMMAGINA_PROVENANCE_MAX_RECORDS: "3",
    },
  });

  for (const value of ["a", "b", "c", "d"]) {
    const md5 = service.hashBuffer(Buffer.from(value));
    await service.upsertRecord({
      md5,
      provider: "replicate",
      model: `owner/${value}`,
      imageSize: "1024x1024",
      prompt: `prompt-${value}`,
    });
  }

  const storeContent = JSON.parse(await readFile(service.getStorePath(), "utf8"));
  assert.equal(storeContent.records.length, 3);
  assert.deepEqual(
    storeContent.records.map((entry) => entry.model),
    ["owner/b", "owner/c", "owner/d"],
  );
});

test("concurrent writes keep store JSON valid", async () => {
  const { cwd, home } = await makeSandbox();
  const service = createImageProvenanceService({ cwd, homeDir: home });

  await Promise.all(
    Array.from({ length: 20 }).map(async (_, index) => {
      const md5 = service.hashBuffer(Buffer.from(`concurrent-${index}`));
      await service.upsertRecord({
        md5,
        provider: "replicate",
        model: `owner/concurrent-${index}`,
        imageSize: "1024x1024",
        prompt: `prompt-${index}`,
      });
    }),
  );

  const storeContent = JSON.parse(await readFile(service.getStorePath(), "utf8"));
  assert.equal(storeContent.version, 1);
  assert.equal(storeContent.records.length, 20);
});
