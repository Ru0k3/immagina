import { createReplicateClient } from "./clients/createReplicateClient.js";
import { createGoogleVertexClient } from "./clients/createGoogleVertexClient.js";
import { createGoogleGeminiClient } from "./clients/createGoogleGeminiClient.js";
import { createGenerateImageService } from "./services/createGenerateImageService.js";
import { createImageOutputService } from "./services/createImageOutputService.js";
import { createImageProvenanceService } from "./services/createImageProvenanceService.js";
import { createOutputLayoutService } from "./services/createOutputLayoutService.js";
import { createPresetService } from "./services/createPresetService.js";
import { createRunStoreService } from "./services/createRunStoreService.js";

const sleep = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

const isTruthy = (value) => /^(1|true|yes|on)$/i.test(String(value || ""));

export const createDeps = ({ cwd, env, fetchImpl }) => {
  if (typeof fetchImpl !== "function") {
    throw new Error("createDeps: fetchImpl is required");
  }

  const presetService = createPresetService({ cwd });
  const replicateClient = createReplicateClient({
    apiToken: env.IMMAGINA_REPLICATE_API_TOKEN,
    fetchImpl,
  });
  const googleVertexClient = createGoogleVertexClient({
    apiKey: env.IMMAGINA_VERTEX_API_KEY,
    fetchImpl,
  });
  const googleGeminiClient = createGoogleGeminiClient({
    apiKey: env.IMMAGINA_GEMINI_API_KEY,
    fetchImpl,
  });
  const imageOutput = createImageOutputService({ cwd });
  const imageProvenance = createImageProvenanceService({
    cwd,
    env,
    homeDir: env.HOME,
  });
  const outputLayout = createOutputLayoutService({ cwd });
  const runStore = createRunStoreService({
    cwd,
    homeDir: env.HOME,
  });
  const generateImage = createGenerateImageService({
    presetService,
    replicateClient,
    googleVertexClient,
    googleGeminiClient,
    imageOutput,
    imageProvenance,
    outputLayout,
    runStore,
    sleep,
    defaultWriteProvenance: !isTruthy(env.IMMAGINA_DISABLE_PROVENANCE),
  });

  return Object.freeze({
    services: Object.freeze({
      preset: presetService,
      imageOutput,
      imageProvenance,
      outputLayout,
      runStore,
      generateImage,
    }),
  });
};
