import { createHash } from "node:crypto";
import { homedir } from "node:os";
import path from "node:path";
import { mkdir, open, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";

const STORE_DIR_NAME = ".immagina";
const STORE_FILE_NAME = "provenance.json";
const STORE_VERSION = 1;
const MD5_PATTERN = /^[a-f0-9]{32}$/i;
const DEFAULT_MAX_RECORDS = 10000;
const LOCK_FILE_NAME = "provenance.lock";
const LOCK_WAIT_MS = 5000;
const LOCK_POLL_MS = 50;

const asObject = (value) =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {};

const asArray = (value) => (Array.isArray(value) ? value : []);

const requireString = (value, fieldName) => {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${fieldName} is required`);
  }
  return value.trim();
};

const normalizeMd5 = (value) => {
  const normalized = requireString(value, "md5").toLowerCase();
  if (!MD5_PATTERN.test(normalized)) {
    throw new Error(`Invalid md5 "${value}".`);
  }
  return normalized;
};

const normalizeRecord = (record) => ({
  md5: normalizeMd5(record.md5),
  provider: requireString(record.provider, "provider"),
  model: requireString(record.model, "model"),
  imageSize: requireString(record.imageSize, "imageSize"),
  prompt: requireString(record.prompt, "prompt"),
});

const toPositiveIntegerOrFallback = (value, fallback) => {
  const numeric = Number(value);
  if (!Number.isInteger(numeric) || numeric <= 0) {
    return fallback;
  }
  return numeric;
};

const trimToMaxRecords = (records, maxRecords) => {
  if (records.length <= maxRecords) {
    return records;
  }
  return records.slice(records.length - maxRecords);
};

const migrateStoreData = (data) => {
  if (Array.isArray(data)) {
    return {
      version: STORE_VERSION,
      records: data,
    };
  }

  const objectData = asObject(data);
  const version = Number(objectData.version) || STORE_VERSION;

  if (Array.isArray(objectData.records)) {
    return {
      version,
      records: objectData.records,
    };
  }

  if (Array.isArray(objectData.entries)) {
    return {
      version: STORE_VERSION,
      records: objectData.entries,
    };
  }

  return {
    version,
    records: [],
  };
};

const readStore = ({ filePath }) => {
  if (!existsSync(filePath)) {
    return {
      version: STORE_VERSION,
      records: [],
    };
  }

  const content = readFileSync(filePath, "utf8").trim();
  if (content === "") {
    return {
      version: STORE_VERSION,
      records: [],
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error(`Invalid JSON in provenance store: ${filePath}`);
  }

  const data = migrateStoreData(parsed);
  const normalizedRecords = [];
  for (const entry of asArray(data.records)) {
    try {
      normalizedRecords.push(normalizeRecord(entry));
    } catch {
      // Skip invalid legacy entries and preserve valid ones.
    }
  }

  return {
    version: Number(data.version) || STORE_VERSION,
    records: normalizedRecords,
  };
};

const hashBuffer = (value) => createHash("md5").update(value).digest("hex");

const acquireLock = async ({ lockPath }) => {
  const startedAt = Date.now();

  while (Date.now() - startedAt < LOCK_WAIT_MS) {
    try {
      return await open(lockPath, "wx");
    } catch (error) {
      const code = error && typeof error === "object" ? error.code : null;
      if (code !== "EEXIST") {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, LOCK_POLL_MS));
    }
  }

  throw new Error(`Timed out waiting for provenance lock: ${lockPath}`);
};

const writeJsonAtomically = async ({ filePath, payload }) => {
  const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(tempPath, payload, "utf8");
  await rename(tempPath, filePath);
};

export const createImageProvenanceService = ({ cwd, env = process.env, homeDir = homedir() }) => {
  const maxRecords = toPositiveIntegerOrFallback(
    env.IMMAGINA_PROVENANCE_MAX_RECORDS,
    DEFAULT_MAX_RECORDS,
  );
  const storeFilePath = path.join(homeDir, STORE_DIR_NAME, STORE_FILE_NAME);
  const lockFilePath = path.join(homeDir, STORE_DIR_NAME, LOCK_FILE_NAME);

  const upsertRecord = async ({ md5, provider, model, imageSize, prompt }) => {
    const normalizedRecord = normalizeRecord({
      md5,
      provider,
      model,
      imageSize,
      prompt,
    });

    await mkdir(path.dirname(storeFilePath), { recursive: true });
    const lockHandle = await acquireLock({ lockPath: lockFilePath });
    try {
      const current = readStore({ filePath: storeFilePath });
      const upsertedRecords = [
        ...current.records.filter((entry) => entry.md5 !== normalizedRecord.md5),
        normalizedRecord,
      ];
      const nextRecords = trimToMaxRecords(upsertedRecords, maxRecords);
      await writeJsonAtomically({
        filePath: storeFilePath,
        payload: `${JSON.stringify(
          {
            version: STORE_VERSION,
            records: nextRecords,
          },
          null,
          2,
        )}\n`,
      });
    } finally {
      await lockHandle.close();
      await unlink(lockFilePath).catch(() => {});
    }

    return normalizedRecord;
  };

  const findByMd5 = async ({ md5 }) => {
    const normalizedMd5 = normalizeMd5(md5);
    const current = readStore({ filePath: storeFilePath });
    for (let index = current.records.length - 1; index >= 0; index -= 1) {
      if (current.records[index].md5 === normalizedMd5) {
        return current.records[index];
      }
    }
    return null;
  };

  const lookupByFilePath = async ({ filePath }) => {
    const inputPath = requireString(filePath, "filePath");
    const resolvedFilePath = path.resolve(cwd, inputPath);
    let info;
    try {
      info = await stat(resolvedFilePath);
    } catch {
      throw new Error(`File not found: ${resolvedFilePath}`);
    }

    if (info.isDirectory()) {
      throw new Error(`Expected a file path, got directory: ${resolvedFilePath}`);
    }

    const bytes = await readFile(resolvedFilePath);
    const md5 = hashBuffer(bytes);
    const record = await findByMd5({ md5 });
    return {
      filePath: resolvedFilePath,
      md5,
      record,
      storePath: storeFilePath,
    };
  };

  return Object.freeze({
    hashBuffer,
    upsertRecord,
    findByMd5,
    lookupByFilePath,
    getStorePath: () => storeFilePath,
    getMaxRecords: () => maxRecords,
  });
};
