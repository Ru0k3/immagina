import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { load as loadYaml } from "js-yaml";

const PRESET_FILE_NAME = "imagine.presets.yaml";
const IMAGE_SIZE_PATTERN = /^\d+x\d+$/i;

const asObject = (value) =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {};

const requireString = (value, fieldName) => {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${fieldName} is required and must be a non-empty string`);
  }
  return value;
};

const requireImageSize = (value) => {
  const imageSize = requireString(value, "imageSize");
  if (!IMAGE_SIZE_PATTERN.test(imageSize)) {
    throw new Error(`Invalid imageSize "${imageSize}". Expected format WIDTHxHEIGHT (e.g. 1024x1024).`);
  }
  return imageSize.toLowerCase();
};

const requirePositiveNumber = (value, fieldName) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    throw new Error(`${fieldName} must be a positive number`);
  }
  return numeric;
};

const readPresetFile = ({ cwd }) => {
  const filePath = path.resolve(cwd, PRESET_FILE_NAME);
  if (!existsSync(filePath)) {
    throw new Error(`Preset file not found: ${PRESET_FILE_NAME}`);
  }

  const content = readFileSync(filePath, "utf8");
  const parsed = loadYaml(content);
  return {
    filePath,
    content: asObject(parsed),
  };
};

const resolvePresetConfig = ({ parsedConfig, presetName }) => {
  const defaults = asObject(parsedConfig.defaults);
  const presets = asObject(parsedConfig.presets);
  const preset = asObject(presets[presetName]);

  if (!presets[presetName]) {
    throw new Error(`Preset "${presetName}" not found in imagine.presets.yaml`);
  }

  const mergedInput = {
    ...asObject(defaults.input),
    ...asObject(preset.input),
  };

  return {
    presetName,
    provider: requireString(preset.provider ?? defaults.provider, "provider"),
    model: requireString(preset.model ?? defaults.model, "model"),
    imageSize: requireImageSize(preset.imageSize ?? defaults.imageSize),
    format: requireString(preset.format ?? defaults.format, "format").toLowerCase(),
    timeoutSeconds: requirePositiveNumber(
      preset.timeoutSeconds ?? defaults.timeoutSeconds ?? 120,
      "timeoutSeconds",
    ),
    description:
      typeof preset.description === "string" && preset.description.length > 0
        ? preset.description
        : null,
    input: mergedInput,
  };
};

export const createPresetService = ({ cwd }) => {
  const getPreset = ({ presetName }) => {
    const normalizedPresetName = requireString(presetName, "preset");
    const { filePath, content } = readPresetFile({ cwd });
    const resolved = resolvePresetConfig({
      parsedConfig: content,
      presetName: normalizedPresetName,
    });

    return Object.freeze({
      ...resolved,
      sourceFilePath: filePath,
    });
  };

  return Object.freeze({
    getPreset,
  });
};
