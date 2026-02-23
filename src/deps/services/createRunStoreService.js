import { existsSync, readFileSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";

const DB_FILE_NAME = "immagina.runs.json";
const DB_VERSION = 1;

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

const writeJsonAtomically = async ({ filePath, payload }) => {
  const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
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
    const normalizedRecord = normalizeRecord({ record });
    const current = readDatabase({ filePath });
    const next = {
      version: DB_VERSION,
      runs: [...current.runs, normalizedRecord],
    };

    await mkdir(path.dirname(filePath), { recursive: true });
    await writeJsonAtomically({
      filePath,
      payload: `${JSON.stringify(next, null, 2)}\n`,
    });
    return normalizedRecord;
  };

  const getDefaultDbFileName = () => DB_FILE_NAME;

  return Object.freeze({
    appendRun,
    getDefaultDbFileName,
    getStorePath,
  });
};
