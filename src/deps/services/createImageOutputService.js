import { existsSync } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const hasFileExtension = (filePath) => path.extname(filePath) !== "";

const ensureOutputFilePath = async ({ outputPath }) => {
  if (typeof outputPath !== "string" || outputPath.trim() === "") {
    throw new Error("output is required");
  }
  if (outputPath.endsWith("/") || outputPath.endsWith("\\")) {
    throw new Error("output must be a file path, not a folder path");
  }

  if (existsSync(outputPath)) {
    const info = await stat(outputPath);
    if (info.isDirectory()) {
      throw new Error("output must be a file path, not a directory");
    }
  }
};

const resolveTargetPath = ({ cwd, outputPath, format }) => {
  const fullPath = path.resolve(cwd, outputPath);
  if (hasFileExtension(fullPath)) {
    return fullPath;
  }
  return `${fullPath}.${format}`;
};

export const createImageOutputService = ({ cwd }) => {
  const writeImageBuffer = async ({ outputPath, bytes, format }) => {
    await ensureOutputFilePath({ outputPath });
    const filePath = resolveTargetPath({ cwd, outputPath, format });
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, bytes);
    return filePath;
  };

  return Object.freeze({
    writeImageBuffer,
  });
};
