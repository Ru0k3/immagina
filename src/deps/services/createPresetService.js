import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { load as loadYaml } from "js-yaml";

const PRESET_FILE_NAME = "immagina.presets.yaml";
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

const optionalString = (value) =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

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

const resolvePresetConfig = ({
  parsedConfig,
  modelPresetName,
  sizePresetName,
}) => {
  const defaults = asObject(parsedConfig.defaults);
  const modelPresets = asObject(parsedConfig.modelPresets);
  const sizePresets = asObject(parsedConfig.sizePresets);

  const modelPreset = asObject(modelPresets[modelPresetName]);
  if (!modelPresets[modelPresetName]) {
    throw new Error(`Model preset "${modelPresetName}" not found in immagina.presets.yaml`);
  }

  const sizePreset = asObject(sizePresets[sizePresetName]);
  if (!sizePresets[sizePresetName]) {
    throw new Error(`Size preset "${sizePresetName}" not found in immagina.presets.yaml`);
  }

  const mergedInput = {
    ...asObject(defaults.input),
    ...asObject(modelPreset.input),
    ...asObject(sizePreset.input),
  };

  return {
    modelPresetName,
    sizePresetName,
    provider: requireString(modelPreset.provider ?? defaults.provider, "provider"),
    model: requireString(modelPreset.model ?? defaults.model, "model"),
    imageSize: requireImageSize(sizePreset.imageSize ?? defaults.imageSize),
    format: requireString(
      modelPreset.format ?? sizePreset.format ?? defaults.format,
      "format",
    ).toLowerCase(),
    timeoutSeconds: requirePositiveNumber(
      modelPreset.timeoutSeconds ?? sizePreset.timeoutSeconds ?? defaults.timeoutSeconds ?? 120,
      "timeoutSeconds",
    ),
    modelDescription: optionalString(modelPreset.description),
    sizeDescription: optionalString(sizePreset.description),
    input: mergedInput,
  };
};

const listPresetConfig = ({ parsedConfig }) => {
  const modelPresets = asObject(parsedConfig.modelPresets);
  const sizePresets = asObject(parsedConfig.sizePresets);

  const modelItems = Object.entries(modelPresets).map(([name, value]) => {
    const item = asObject(value);
    return Object.freeze({
      name,
      provider: optionalString(item.provider),
      model: optionalString(item.model),
      description: optionalString(item.description),
    });
  });

  const sizeItems = Object.entries(sizePresets).map(([name, value]) => {
    const item = asObject(value);
    return Object.freeze({
      name,
      imageSize: optionalString(item.imageSize),
      description: optionalString(item.description),
    });
  });

  return Object.freeze({
    modelPresets: Object.freeze(modelItems),
    sizePresets: Object.freeze(sizeItems),
  });
};

const getPresetByName = ({ parsedConfig, kind, name }) => {
  const normalizedKind = requireString(kind, "kind").toLowerCase();
  const normalizedName = requireString(name, "name");
  if (normalizedKind !== "model" && normalizedKind !== "size") {
    throw new Error(`Unsupported preset kind "${kind}". Expected "model" or "size".`);
  }

  const bucket =
    normalizedKind === "model"
      ? asObject(parsedConfig.modelPresets)
      : asObject(parsedConfig.sizePresets);
  const item = asObject(bucket[normalizedName]);
  if (!bucket[normalizedName]) {
    throw new Error(
      `${normalizedKind === "model" ? "Model" : "Size"} preset "${normalizedName}" not found in ${PRESET_FILE_NAME}`,
    );
  }

  return Object.freeze({
    kind: normalizedKind,
    name: normalizedName,
    value: item,
  });
};

export const createPresetService = ({ cwd }) => {
  const getPreset = ({ modelPresetName, sizePresetName }) => {
    const normalizedModelPresetName = requireString(modelPresetName, "modelPreset");
    const normalizedSizePresetName = requireString(sizePresetName, "sizePreset");
    const { filePath, content } = readPresetFile({ cwd });
    const resolved = resolvePresetConfig({
      parsedConfig: content,
      modelPresetName: normalizedModelPresetName,
      sizePresetName: normalizedSizePresetName,
    });

    return Object.freeze({
      ...resolved,
      sourceFilePath: filePath,
    });
  };

  const listPresets = () => {
    const { filePath, content } = readPresetFile({ cwd });
    const listed = listPresetConfig({ parsedConfig: content });
    return Object.freeze({
      sourceFilePath: filePath,
      modelPresets: listed.modelPresets,
      sizePresets: listed.sizePresets,
    });
  };

  const getPresetByKindAndName = ({ kind, name }) => {
    const { filePath, content } = readPresetFile({ cwd });
    const found = getPresetByName({
      parsedConfig: content,
      kind,
      name,
    });
    return Object.freeze({
      sourceFilePath: filePath,
      kind: found.kind,
      name: found.name,
      value: found.value,
    });
  };

  return Object.freeze({
    getPreset,
    listPresets,
    getPresetByKindAndName,
  });
};
