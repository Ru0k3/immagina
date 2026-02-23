import { randomUUID } from "node:crypto";

const MODEL_OWNER_NAME_PATTERN = /^[^/\s:]+\/[^/\s:]+$/;
const VERSION_ID_PATTERN = /^[a-f0-9]{64}$/i;
const URL_PATTERN = /^https?:\/\//i;

const isInProgressStatus = (status) => status === "starting" || status === "processing";

const isTerminalStatus = (status) =>
  status === "succeeded" ||
  status === "failed" ||
  status === "canceled" ||
  status === "aborted";

const ensureNonEmptyString = (value, fieldName) => {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${fieldName} is required`);
  }
  return value;
};

const ensurePositiveInteger = (value, fieldName) => {
  const numeric = Number(value);
  if (!Number.isInteger(numeric) || numeric <= 0) {
    throw new Error(`${fieldName} must be a positive integer`);
  }
  return numeric;
};

const parseModelIdentifier = (model) => {
  if (MODEL_OWNER_NAME_PATTERN.test(model)) {
    const [owner, name] = model.split("/");
    return Object.freeze({
      mode: "ownerName",
      owner,
      name,
      version: null,
    });
  }

  if (VERSION_ID_PATTERN.test(model) || model.includes(":")) {
    return Object.freeze({
      mode: "version",
      owner: null,
      name: null,
      version: model,
    });
  }

  throw new Error(
    `Invalid model identifier "${model}". Expected owner/model, owner/model:version, or 64-char version id.`,
  );
};

const parseImageSize = (imageSize) => {
  const [widthText, heightText] = imageSize.split("x");
  return {
    width: Number(widthText),
    height: Number(heightText),
  };
};

const toReplicateInput = ({ resolvedPreset, prompt }) => {
  const input = {
    ...resolvedPreset.input,
    prompt,
  };

  if (!input.output_format && resolvedPreset.format) {
    input.output_format = resolvedPreset.format;
  }

  const { width, height } = parseImageSize(resolvedPreset.imageSize);
  if (Object.prototype.hasOwnProperty.call(input, "width")) {
    input.width = width;
  }
  if (Object.prototype.hasOwnProperty.call(input, "height")) {
    input.height = height;
  }
  if (Object.prototype.hasOwnProperty.call(input, "size")) {
    input.size = `${width}x${height}`;
  }
  if (Object.prototype.hasOwnProperty.call(input, "image_size")) {
    input.image_size = `${width}x${height}`;
  }

  return input;
};

const collectUrls = (value, collector = []) => {
  if (typeof value === "string") {
    if (URL_PATTERN.test(value)) {
      collector.push(value);
    }
    return collector;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      collectUrls(item, collector);
    }
    return collector;
  }

  if (value && typeof value === "object") {
    for (const entry of Object.values(value)) {
      collectUrls(entry, collector);
    }
  }

  return collector;
};

const unique = (items) => [...new Set(items)];

const requireSingleOutputUrl = (output) => {
  const urls = unique(collectUrls(output, []));
  if (urls.length !== 1) {
    throw new Error(`Expected exactly one output image URL, got ${urls.length}.`);
  }
  return urls[0];
};

const toPredictionError = (prediction) => {
  const message =
    typeof prediction?.error === "string" && prediction.error.length > 0
      ? prediction.error
      : "Prediction did not succeed.";
  return new Error(`Replicate prediction ${prediction?.status || "unknown"}: ${message}`);
};

const createPrediction = async ({
  replicateClient,
  modelIdentifier,
  input,
}) => {
  if (modelIdentifier.mode === "ownerName") {
    return replicateClient.createPredictionByModel({
      owner: modelIdentifier.owner,
      name: modelIdentifier.name,
      input,
      waitSeconds: 60,
    });
  }

  return replicateClient.createPredictionByVersion({
    version: modelIdentifier.version,
    input,
    waitSeconds: 60,
  });
};

const waitForCompletion = async ({
  replicateClient,
  firstPrediction,
  timeoutSeconds,
  sleep,
}) => {
  let current = firstPrediction;
  const startedAt = Date.now();
  const timeoutMs = Number(timeoutSeconds) * 1000;

  while (isInProgressStatus(current.status)) {
    if (Date.now() - startedAt >= timeoutMs) {
      throw new Error(`Prediction timed out after ${timeoutSeconds}s.`);
    }

    await sleep(1000);
    current = await replicateClient.getPrediction({
      predictionId: current.id,
    });
  }

  if (!isTerminalStatus(current.status)) {
    throw new Error(`Unexpected prediction status: ${String(current.status)}`);
  }

  return current;
};

const toResolvedSummary = (resolvedPreset) =>
  Object.freeze({
    presetName: resolvedPreset.presetName,
    provider: resolvedPreset.provider,
    model: resolvedPreset.model,
    imageSize: resolvedPreset.imageSize,
    format: resolvedPreset.format,
    timeoutSeconds: resolvedPreset.timeoutSeconds,
    sourceFilePath: resolvedPreset.sourceFilePath,
  });

const buildRunRecord = ({
  command,
  prompt,
  request,
  resolvedPreset,
  providerRequest,
  outputs,
  predictions,
}) => ({
  id: randomUUID(),
  createdAt: new Date().toISOString(),
  command,
  prompt,
  request,
  resolved: {
    presetName: resolvedPreset.presetName,
    provider: resolvedPreset.provider,
    model: resolvedPreset.model,
    imageSize: resolvedPreset.imageSize,
    format: resolvedPreset.format,
    timeoutSeconds: resolvedPreset.timeoutSeconds,
    input: resolvedPreset.input,
    sourceFilePath: resolvedPreset.sourceFilePath,
  },
  providerRequest,
  outputs,
  predictions,
});

const normalizeProvider = (resolvedPreset) => {
  if (resolvedPreset.provider !== "replicate") {
    throw new Error(`Unsupported provider "${resolvedPreset.provider}". Phase 1 supports only "replicate".`);
  }
};

const generateOneOutput = async ({
  replicateClient,
  modelIdentifier,
  input,
  timeoutSeconds,
  outputPath,
  format,
  imageOutput,
  sleep,
}) => {
  const createdPrediction = await createPrediction({
    replicateClient,
    modelIdentifier,
    input,
  });

  const finalPrediction = await waitForCompletion({
    replicateClient,
    firstPrediction: createdPrediction,
    timeoutSeconds,
    sleep,
  });

  if (finalPrediction.status !== "succeeded") {
    throw toPredictionError(finalPrediction);
  }
  if (finalPrediction.data_removed === true || finalPrediction.output == null) {
    throw new Error("Prediction succeeded but output data is not available.");
  }

  const outputUrl = requireSingleOutputUrl(finalPrediction.output);
  const imageBytes = await replicateClient.downloadFile({ url: outputUrl });
  const savedPath = await imageOutput.writeImageBuffer({
    outputPath,
    bytes: imageBytes,
    format,
  });

  return Object.freeze({
    prediction: Object.freeze({
      id: finalPrediction.id,
      status: finalPrediction.status,
      webUrl: finalPrediction?.urls?.web || null,
      getUrl: finalPrediction?.urls?.get || null,
    }),
    output: Object.freeze({
      path: savedPath,
      url: outputUrl,
    }),
  });
};

export const createGenerateImageService = ({
  presetService,
  replicateClient,
  imageOutput,
  outputLayout,
  runStore,
  sleep,
}) => {
  const generate = async ({
    prompt,
    presetName,
    outputPath,
    dryRun = false,
  }) => {
    ensureNonEmptyString(prompt, "prompt");
    ensureNonEmptyString(outputPath, "output");

    const resolvedPreset = presetService.getPreset({ presetName });
    normalizeProvider(resolvedPreset);

    const modelIdentifier = parseModelIdentifier(resolvedPreset.model);
    const input = toReplicateInput({
      resolvedPreset,
      prompt,
    });

    if (dryRun) {
      return Object.freeze({
        dryRun: true,
        resolved: toResolvedSummary(resolvedPreset),
        requestPreview: Object.freeze({
          modelMode: modelIdentifier.mode,
          model: resolvedPreset.model,
          input,
        }),
        output: Object.freeze({
          path: outputPath,
        }),
      });
    }

    const singleResult = await generateOneOutput({
      replicateClient,
      modelIdentifier,
      input,
      timeoutSeconds: resolvedPreset.timeoutSeconds,
      outputPath,
      format: resolvedPreset.format,
      imageOutput,
      sleep,
    });

    const runRecord = buildRunRecord({
      command: "generate",
      prompt,
      request: {
        preset: resolvedPreset.presetName,
        outputPath,
      },
      resolvedPreset,
      providerRequest: {
        modelMode: modelIdentifier.mode,
        model: resolvedPreset.model,
        input,
      },
      outputs: [singleResult.output],
      predictions: [singleResult.prediction],
    });

    const savedRecord = await runStore.appendRun({ record: runRecord });

    return Object.freeze({
      dryRun: false,
      run: Object.freeze({
        id: savedRecord.id,
        dbPath: runStore.getFilePath(),
      }),
      resolved: toResolvedSummary(resolvedPreset),
      prediction: singleResult.prediction,
      output: singleResult.output,
    });
  };

  const generateMany = async ({
    prompt,
    presetName,
    count,
    baseOutputDir = "out",
    name,
    dryRun = false,
  }) => {
    ensureNonEmptyString(prompt, "prompt");
    const total = ensurePositiveInteger(count, "count");

    const resolvedPreset = presetService.getPreset({ presetName });
    normalizeProvider(resolvedPreset);

    const modelIdentifier = parseModelIdentifier(resolvedPreset.model);
    const input = toReplicateInput({
      resolvedPreset,
      prompt,
    });

    const runPlan = await outputLayout.createRunPlan({
      baseOutputDir,
      nameHint: name,
      prompt,
      count: total,
      format: resolvedPreset.format,
    });

    if (dryRun) {
      return Object.freeze({
        dryRun: true,
        resolved: toResolvedSummary(resolvedPreset),
        requestPreview: Object.freeze({
          modelMode: modelIdentifier.mode,
          model: resolvedPreset.model,
          input,
        }),
        runPlan,
      });
    }

    const items = [];
    for (const plannedOutput of runPlan.outputs) {
      const one = await generateOneOutput({
        replicateClient,
        modelIdentifier,
        input,
        timeoutSeconds: resolvedPreset.timeoutSeconds,
        outputPath: plannedOutput.path,
        format: resolvedPreset.format,
        imageOutput,
        sleep,
      });

      items.push(
        Object.freeze({
          sequence: plannedOutput.sequence,
          output: one.output,
          prediction: one.prediction,
        }),
      );
    }

    const runRecord = buildRunRecord({
      command: "generate-many",
      prompt,
      request: {
        preset: resolvedPreset.presetName,
        count: total,
        baseOutputDir: runPlan.baseOutputDir,
        runFolderPath: runPlan.runFolderPath,
        name: typeof name === "string" && name.trim() !== "" ? name.trim() : null,
      },
      resolvedPreset,
      providerRequest: {
        modelMode: modelIdentifier.mode,
        model: resolvedPreset.model,
        input,
      },
      outputs: items.map((item) => ({
        sequence: item.sequence,
        path: item.output.path,
        url: item.output.url,
      })),
      predictions: items.map((item) => item.prediction),
    });

    const savedRecord = await runStore.appendRun({ record: runRecord });

    return Object.freeze({
      dryRun: false,
      run: Object.freeze({
        id: savedRecord.id,
        dbPath: runStore.getFilePath(),
        dateSegment: runPlan.dateSegment,
        runFolderName: runPlan.runFolderName,
        runFolderPath: runPlan.runFolderPath,
      }),
      resolved: toResolvedSummary(resolvedPreset),
      outputs: Object.freeze(items.map((item) => item.output)),
      predictions: Object.freeze(items.map((item) => item.prediction)),
    });
  };

  return Object.freeze({
    generate,
    generateMany,
  });
};
