import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, open, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

const DB_FILE_NAME = "immagina.runs.json";
const DB_VERSION = 1;
const LOCK_WAIT_MS = 5000;
const LOCK_POLL_MS = 50;

const asObject = (value) =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {};

const asArray = (value) => (Array.isArray(value) ? value : []);

const migrateDatabaseShape = (value) => {
  if (Array.isArray(value)) {
    return {
      version: DB_VERSION,
      runs: value,
    };
  }

  const data = asObject(value);
  if (Array.isArray(data.runs)) {
    return {
      version: Number(data.version) || DB_VERSION,
      runs: data.runs,
    };
  }

  if (Array.isArray(data.items)) {
    return {
      version: DB_VERSION,
      runs: data.items,
    };
  }

  return {
    version: Number(data.version) || DB_VERSION,
    runs: [],
  };
};

const readDatabase = ({ filePath }) => {
  if (!existsSync(filePath)) {
    return {
      version: DB_VERSION,
      runs: [],
    };
  }

  const content = readFileSync(filePath, "utf8").trim();
  if (content === "") {
    return {
      version: DB_VERSION,
      runs: [],
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error(`Invalid JSON in run database: ${filePath}`);
  }

  const data = migrateDatabaseShape(parsed);
  return {
    version: Number(data.version) || DB_VERSION,
    runs: asArray(data.runs),
  };
};

// Same lock pattern as createImageProvenanceService: exclusive-create a
// lock file next to the store, poll until it frees or the wait runs out.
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

  throw new Error(`Timed out waiting for run store lock: ${lockPath}`);
};

const writeJsonAtomically = async ({ filePath, payload }) => {
  const tempPath = `${filePath}.tmp-${process.pid}-${randomUUID()}`;
  await writeFile(tempPath, payload, "utf8");
  await rename(tempPath, filePath);
};

const normalizeRecord = ({ record }) => {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    throw new Error("run record must be an object");
  }

  return {
    ...record,
    id:
      typeof record.id === "string" && record.id.length > 0
        ? record.id
        : `run_${Date.now()}`,
    createdAt:
      typeof record.createdAt === "string" && record.createdAt.length > 0
        ? record.createdAt
        : new Date().toISOString(),
  };
};

export const createRunStoreService = ({ cwd, homeDir }) => {
  const getStorePath = () => {
    const homeRoot =
      typeof homeDir === "string" && homeDir.trim() !== "" ? homeDir : cwd;
    return path.resolve(homeRoot, ".immagina", DB_FILE_NAME);
  };

  const toDbFilePath = ({ dbFilePath }) => {
    if (typeof dbFilePath === "string" && dbFilePath.trim() !== "") {
      return path.resolve(cwd, dbFilePath);
    }
    return getStorePath();
  };

  const appendRun = async ({ record, dbFilePath }) => {
    const filePath = toDbFilePath({ dbFilePath });
    const lockPath = `${filePath}.lock`;
    const normalizedRecord = normalizeRecord({ record });

    await mkdir(path.dirname(filePath), { recursive: true });
    const lockHandle = await acquireLock({ lockPath });
    try {
      const current = readDatabase({ filePath });
      const next = {
        version: DB_VERSION,
        runs: [...current.runs, normalizedRecord],
      };
      await writeJsonAtomically({
        filePath,
        payload: `${JSON.stringify(next, null, 2)}\n`,
      });
    } finally {
      await lockHandle.close();
      await unlink(lockPath).catch(() => {});
    }
    return normalizedRecord;
  };

  const getDefaultDbFileName = () => DB_FILE_NAME;

  return Object.freeze({
    appendRun,
    getDefaultDbFileName,
    getStorePath,
  });
};
