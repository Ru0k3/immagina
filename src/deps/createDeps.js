import { createReplicateClient } from "./clients/createReplicateClient.js";
import { createGenerateImageService } from "./services/createGenerateImageService.js";
import { createImageOutputService } from "./services/createImageOutputService.js";
import { createOutputLayoutService } from "./services/createOutputLayoutService.js";
import { createPresetService } from "./services/createPresetService.js";
import { createRunStoreService } from "./services/createRunStoreService.js";

const sleep = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

export const createDeps = ({ cwd, env, fetchImpl }) => {
  if (typeof fetchImpl !== "function") {
    throw new Error("createDeps: fetchImpl is required");
  }

  const presetService = createPresetService({ cwd });
  const replicateClient = createReplicateClient({
    apiToken: env.REPLICATE_API_TOKEN,
    fetchImpl,
  });
  const imageOutput = createImageOutputService({ cwd });
  const outputLayout = createOutputLayoutService({ cwd });
  const runStore = createRunStoreService({ cwd });
  const generateImage = createGenerateImageService({
    presetService,
    replicateClient,
    imageOutput,
    outputLayout,
    runStore,
    sleep,
  });

  return Object.freeze({
    services: Object.freeze({
      preset: presetService,
      imageOutput,
      outputLayout,
      runStore,
      generateImage,
    }),
  });
};
