import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import path from "node:path";

const DATE_SEGMENT_LENGTH = 8;

const ensurePositiveInteger = (value, fieldName) => {
  const numeric = Number(value);
  if (!Number.isInteger(numeric) || numeric <= 0) {
    throw new Error(`${fieldName} must be a positive integer`);
  }
  return numeric;
};

const formatDateSegment = (date) => {
  const year = String(date.getFullYear());
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}${month}${day}`;
};

const toSlug = (value) => {
  if (typeof value !== "string") {
    return "";
  }

  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
};

const pickSlug = ({ nameHint, prompt }) => {
  const fromName = toSlug(nameHint);
  if (fromName) {
    return fromName;
  }

  const fromPrompt = toSlug(prompt);
  if (fromPrompt) {
    return fromPrompt;
  }

  return randomUUID().replace(/-/g, "").slice(0, 8);
};

const parseRunIndex = (dirName) => {
  const match = /^(\d{1,6})(?:-|$)/.exec(dirName);
  if (!match) {
    return null;
  }
  return Number(match[1]);
};

const findNextRunIndex = async ({ dateFolderPath }) => {
  let entries = [];
  try {
    entries = await readdir(dateFolderPath, { withFileTypes: true });
  } catch (error) {
    const code = error && typeof error === "object" ? error.code : null;
    if (code !== "ENOENT") {
      throw error;
    }
  }

  let maxIndex = 0;
  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }

    const parsed = parseRunIndex(entry.name);
    if (parsed && parsed > maxIndex) {
      maxIndex = parsed;
    }
  }

  return maxIndex + 1;
};

const normalizeBaseOutputDir = (value) => {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error("out-dir is required");
  }
  return value.trim();
};

const ensureFormat = (value) => {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error("format is required");
  }
  const format = value.trim().toLowerCase();
  if (!/^[a-z0-9]+$/.test(format)) {
    throw new Error(`Invalid format "${value}". Expected a plain extension like "png".`);
  }
  return format;
};

const createOutputFileName = ({ baseName, format, sequence }) =>
  `${baseName}-${String(sequence).padStart(3, "0")}.${format}`;

export const createOutputLayoutService = ({ cwd }) => {
  const createRunPlan = async ({
    baseOutputDir,
    nameHint,
    prompt,
    count,
    format,
    now = new Date(),
  }) => {
    const normalizedCount = ensurePositiveInteger(count, "count");
    const normalizedFormat = ensureFormat(format);
    const dateSegment = formatDateSegment(now);
    if (dateSegment.length !== DATE_SEGMENT_LENGTH) {
      throw new Error("Failed to build output date segment");
    }

    const normalizedBaseOutputDir = normalizeBaseOutputDir(baseOutputDir);
    const dateFolderPath = path.resolve(cwd, normalizedBaseOutputDir, dateSegment);
    const runIndex = await findNextRunIndex({ dateFolderPath });

    const slug = pickSlug({ nameHint, prompt });
    const runFolderName = `${String(runIndex).padStart(4, "0")}-${slug}`;
    const runFolderPath = path.join(dateFolderPath, runFolderName);
    const fileBaseName = slug || "image";
    const outputs = [];

    for (let sequence = 1; sequence <= normalizedCount; sequence += 1) {
      const fileName = createOutputFileName({
        baseName: fileBaseName,
        format: normalizedFormat,
        sequence,
      });

      outputs.push(
        Object.freeze({
          sequence,
          fileName,
          path: path.join(runFolderPath, fileName),
        }),
      );
    }

    return Object.freeze({
      baseOutputDir: normalizedBaseOutputDir,
      dateSegment,
      runIndex,
      slug,
      runFolderName,
      runFolderPath,
      outputs: Object.freeze(outputs),
    });
  };

  return Object.freeze({
    createRunPlan,
  });
};
