import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { mkdtemp, mkdir, readFile } from "node:fs/promises";
import { createRunStoreService } from "../src/deps/services/createRunStoreService.js";

test("concurrent appendRun calls keep every record", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "immagina-run-store-test-"));
  const cwd = path.join(root, "cwd");
  const home = path.join(root, "home");
  await mkdir(cwd, { recursive: true });
  await mkdir(home, { recursive: true });
  const service = createRunStoreService({ cwd, homeDir: home });

  await Promise.all(
    Array.from({ length: 20 }).map((_, index) =>
      service.appendRun({
        record: {
          id: `concurrent-${index}`,
          createdAt: "2026-01-03T00:00:00.000Z",
          command: "generate",
        },
      }),
    ),
  );

  const content = JSON.parse(await readFile(service.getStorePath(), "utf8"));
  assert.equal(content.version, 1);
  assert.equal(content.runs.length, 20);
  assert.deepEqual(
    content.runs.map((entry) => entry.id).sort(),
    Array.from({ length: 20 }, (_, index) => `concurrent-${index}`).sort(),
  );
});
