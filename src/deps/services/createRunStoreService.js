import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const DB_FILE_NAME = "imagine.runs.json";
const DB_FOLDER_NAME = "out";
const DB_VERSION = 1;

const asObject = (value) =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {};

const asArray = (value) => (Array.isArray(value) ? value : []);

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

  const data = asObject(parsed);
  return {
    version: Number(data.version) || DB_VERSION,
    runs: asArray(data.runs),
  };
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

export const createRunStoreService = ({ cwd }) => {
  const filePath = path.resolve(cwd, DB_FOLDER_NAME, DB_FILE_NAME);

  const appendRun = async ({ record }) => {
    const normalizedRecord = normalizeRecord({ record });
    const current = readDatabase({ filePath });
    const next = {
      version: current.version || DB_VERSION,
      runs: [...current.runs, normalizedRecord],
    };

    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
    return normalizedRecord;
  };

  const getFilePath = () => filePath;

  return Object.freeze({
    appendRun,
    getFilePath,
  });
};
