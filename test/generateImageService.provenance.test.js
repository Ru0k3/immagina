import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { mkdtemp, mkdir } from "node:fs/promises";
import { createGenerateImageService } from "../src/deps/services/createGenerateImageService.js";
import { createImageOutputService } from "../src/deps/services/createImageOutputService.js";
import { createImageProvenanceService } from "../src/deps/services/createImageProvenanceService.js";
import { createOutputLayoutService } from "../src/deps/services/createOutputLayoutService.js";
import { createRunStoreService } from "../src/deps/services/createRunStoreService.js";

const makeSandbox = async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "immagina-generate-test-"));
  const cwd = path.join(root, "cwd");
  const home = path.join(root, "home");
  await mkdir(cwd, { recursive: true });
  await mkdir(home, { recursive: true });
  return { cwd, home };
};

const createReplicateClientStub = () => {
  let sequence = 0;
  return {
    createPredictionByModel: async () => {
      sequence += 1;
      return {
        id: `pred-${sequence}`,
        status: "succeeded",
        output: `https://example.com/output-${sequence}.png`,
        urls: {
          web: `https://example.com/pred/${sequence}`,
          get: `https://example.com/api/pred/${sequence}`,
        },
      };
    },
    createPredictionByVersion: async () => {
      sequence += 1;
      return {
        id: `pred-${sequence}`,
        status: "succeeded",
        output: `https://example.com/output-${sequence}.png`,
        urls: {
          web: `https://example.com/pred/${sequence}`,
          get: `https://example.com/api/pred/${sequence}`,
        },
      };
    },
    getPrediction: async () => {
      throw new Error("getPrediction should not be called in this stub");
    },
    downloadFile: async ({ url }) => Buffer.from(`image-bytes:${url}`),
  };
};

const createGoogleVertexClientStub = () => ({
  generateContent: async () => ({
    responseId: "vertex-response-1",
    candidates: [
      {
        content: {
          parts: [
            {
              inlineData: {
                mimeType: "image/png",
                data: Buffer.from("vertex-image-bytes").toString("base64"),
              },
            },
          ],
        },
      },
    ],
  }),
});

const createGoogleGeminiClientStub = () => ({
  generateContent: async () => ({
    responseId: "gemini-response-1",
    candidates: [
      {
        content: {
          parts: [
            {
              inlineData: {
                mimeType: "image/png",
                data: Buffer.from("gemini-image-bytes").toString("base64"),
              },
            },
          ],
        },
      },
    ],
  }),
});

const createPresetServiceStub = ({ provider = "replicate" } = {}) => ({
  getPreset: () =>
    provider === "google-vertex"
      ? {
          modelPresetName: "vertex",
          sizePresetName: "square",
          provider: "google-vertex",
          model: "gemini-2.5-flash-image",
          imageSize: "1024x1024",
          format: "png",
          timeoutSeconds: 120,
          input: {
            imageSize: "1K",
          },
          sourceFilePath: "/tmp/presets.yaml",
        }
      : provider === "google-gemini"
      ? {
          modelPresetName: "gemini",
          sizePresetName: "square",
          provider: "google-gemini",
          model: "gemini-2.5-flash-image",
          imageSize: "1024x1024",
          format: "png",
          timeoutSeconds: 120,
          input: {
            imageSize: "1K",
          },
          sourceFilePath: "/tmp/presets.yaml",
        }
      : {
          modelPresetName: "default",
          sizePresetName: "square",
          provider: "replicate",
          model: "owner/model",
          imageSize: "1024x1024",
          format: "png",
          timeoutSeconds: 120,
          input: {},
          sourceFilePath: "/tmp/presets.yaml",
        },
});

test("generate writes provenance by default and supports opt-out", async () => {
  const { cwd, home } = await makeSandbox();
  const imageProvenance = createImageProvenanceService({ cwd, homeDir: home });
  const service = createGenerateImageService({
    presetService: createPresetServiceStub(),
    replicateClient: createReplicateClientStub(),
    googleVertexClient: createGoogleVertexClientStub(),
    googleGeminiClient: createGoogleGeminiClientStub(),
    imageOutput: createImageOutputService({ cwd }),
    imageProvenance,
    outputLayout: createOutputLayoutService({ cwd }),
    runStore: createRunStoreService({ cwd }),
    sleep: async () => {},
    cwd,
    defaultWriteProvenance: true,
  });

  const withProvenance = await service.generate({
    prompt: "visual novel ad with sunset lighting",
    modelPresetName: "default",
    sizePresetName: "square",
    outputPath: "./out/with-provenance.png",
    dryRun: false,
  });
  const found = await imageProvenance.findByMd5({ md5: withProvenance.output.md5 });
  assert.ok(found);
  assert.equal(found.prompt, "visual novel ad with sunset lighting");

  const withoutProvenance = await service.generate({
    prompt: "this should not be written",
    modelPresetName: "default",
    sizePresetName: "square",
    outputPath: "./out/without-provenance.png",
    writeProvenance: false,
    dryRun: false,
  });
  const missing = await imageProvenance.findByMd5({ md5: withoutProvenance.output.md5 });
  assert.equal(missing, null);
});

test("generate-many writes provenance for each output", async () => {
  const { cwd, home } = await makeSandbox();
  const imageProvenance = createImageProvenanceService({ cwd, homeDir: home });
  const service = createGenerateImageService({
    presetService: createPresetServiceStub(),
    replicateClient: createReplicateClientStub(),
    googleVertexClient: createGoogleVertexClientStub(),
    googleGeminiClient: createGoogleGeminiClientStub(),
    imageOutput: createImageOutputService({ cwd }),
    imageProvenance,
    outputLayout: createOutputLayoutService({ cwd }),
    runStore: createRunStoreService({ cwd }),
    sleep: async () => {},
    cwd,
    defaultWriteProvenance: true,
  });

  const result = await service.generateMany({
    prompt: "batch visual novel ads",
    modelPresetName: "default",
    sizePresetName: "square",
    count: 2,
    baseOutputDir: "./out/batch",
    name: "ads",
    dryRun: false,
  });

  assert.equal(result.outputs.length, 2);
  for (const output of result.outputs) {
    const record = await imageProvenance.findByMd5({ md5: output.md5 });
    assert.ok(record);
    assert.equal(record.prompt, "batch visual novel ads");
  }
});

test("generate supports google-vertex provider with inline image output", async () => {
  const { cwd, home } = await makeSandbox();
  const imageProvenance = createImageProvenanceService({ cwd, homeDir: home });
  const service = createGenerateImageService({
    presetService: createPresetServiceStub({ provider: "google-vertex" }),
    replicateClient: createReplicateClientStub(),
    googleVertexClient: createGoogleVertexClientStub(),
    googleGeminiClient: createGoogleGeminiClientStub(),
    imageOutput: createImageOutputService({ cwd }),
    imageProvenance,
    outputLayout: createOutputLayoutService({ cwd }),
    runStore: createRunStoreService({ cwd }),
    sleep: async () => {},
    cwd,
    defaultWriteProvenance: true,
  });

  const result = await service.generate({
    prompt: "vertex visual novel ad",
    modelPresetName: "vertex",
    sizePresetName: "square",
    outputPath: "./out/vertex-result",
    dryRun: false,
  });

  assert.equal(result.resolved.provider, "google-vertex");
  assert.equal(result.prediction.id, "vertex-response-1");
  assert.equal(result.output.mimeType, "image/png");
  assert.match(result.output.path, /vertex-result\.png$/);

  const record = await imageProvenance.findByMd5({ md5: result.output.md5 });
  assert.ok(record);
  assert.equal(record.provider, "google-vertex");
  assert.equal(record.prompt, "vertex visual novel ad");
});

test("generate supports google-gemini provider with inline image output", async () => {
  const { cwd, home } = await makeSandbox();
  const imageProvenance = createImageProvenanceService({ cwd, homeDir: home });
  const service = createGenerateImageService({
    presetService: createPresetServiceStub({ provider: "google-gemini" }),
    replicateClient: createReplicateClientStub(),
    googleVertexClient: createGoogleVertexClientStub(),
    googleGeminiClient: createGoogleGeminiClientStub(),
    imageOutput: createImageOutputService({ cwd }),
    imageProvenance,
    outputLayout: createOutputLayoutService({ cwd }),
    runStore: createRunStoreService({ cwd }),
    sleep: async () => {},
    cwd,
    defaultWriteProvenance: true,
  });

  const result = await service.generate({
    prompt: "gemini visual novel ad",
    modelPresetName: "gemini",
    sizePresetName: "square",
    outputPath: "./out/gemini-result",
    dryRun: false,
  });

  assert.equal(result.resolved.provider, "google-gemini");
  assert.equal(result.prediction.id, "gemini-response-1");
  assert.equal(result.output.mimeType, "image/png");
  assert.match(result.output.path, /gemini-result\.png$/);

  const record = await imageProvenance.findByMd5({ md5: result.output.md5 });
  assert.ok(record);
  assert.equal(record.provider, "google-gemini");
  assert.equal(record.prompt, "gemini visual novel ad");
});
