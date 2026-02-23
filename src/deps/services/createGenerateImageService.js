import { randomUUID } from "node:crypto";

const MODEL_OWNER_NAME_PATTERN = /^[^/\s:]+\/[^/\s:]+$/;
const VERSION_ID_PATTERN = /^[a-f0-9]{64}$/i;
const URL_PATTERN = /^https?:\/\//i;
const RATE_LIMIT_DELAY_PATTERN = /resets in ~?(\d+)s/i;
const RATE_LIMIT_MAX_RETRIES = 30;
const RATE_LIMIT_FALLBACK_DELAY_MS = 10000;
const RATE_LIMIT_MAX_DELAY_MS = 60000;
const IMAGE_MIME_TYPE_PATTERN = /^image\//i;
const VERTEX_MODEL_PREFIX = "publishers/google/models/";
const GEMINI_MODEL_PREFIX = "models/";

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

const asObject = (value) =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {};

const optionalString = (value) =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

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

const gcd = (a, b) => {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const remainder = x % y;
    x = y;
    y = remainder;
  }
  return x || 1;
};

const toAspectRatioFromImageSize = (imageSize) => {
  const { width, height } = parseImageSize(imageSize);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  const divisor = gcd(width, height);
  return `${Math.round(width / divisor)}:${Math.round(height / divisor)}`;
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

const normalizeVertexModel = (model) => {
  const normalized = ensureNonEmptyString(model, "model").replace(/^\/+/, "");
  if (normalized.startsWith(VERTEX_MODEL_PREFIX)) {
    return normalized;
  }
  return `${VERTEX_MODEL_PREFIX}${normalized}`;
};

const normalizeGeminiModel = (model) => {
  const normalized = ensureNonEmptyString(model, "model").replace(/^\/+/, "");
  if (normalized.startsWith(GEMINI_MODEL_PREFIX)) {
    return normalized.slice(GEMINI_MODEL_PREFIX.length);
  }
  return normalized;
};

const mergeResponseModalities = (existing) => {
  const next = Array.isArray(existing) ? existing.map((value) => String(value).toUpperCase()) : [];
  if (!next.includes("IMAGE")) {
    next.push("IMAGE");
  }
  return next;
};

const toGoogleImageRequestBody = ({ resolvedPreset, prompt }) => {
  const input = asObject(resolvedPreset.input);
  const providedGenerationConfig = asObject(input.generationConfig);
  const providedImageConfig = asObject(providedGenerationConfig.imageConfig);

  const aspectRatio =
    optionalString(input.aspectRatio) ||
    optionalString(input.aspect_ratio) ||
    optionalString(providedImageConfig.aspectRatio) ||
    toAspectRatioFromImageSize(resolvedPreset.imageSize);
  const imageSize =
    optionalString(input.imageSize) ||
    optionalString(input.image_size) ||
    optionalString(providedImageConfig.imageSize);

  const imageConfig = {
    ...providedImageConfig,
    ...(aspectRatio ? { aspectRatio } : {}),
    ...(imageSize ? { imageSize } : {}),
  };

  const generationConfig = {
    ...providedGenerationConfig,
    responseModalities: mergeResponseModalities(providedGenerationConfig.responseModalities),
    ...(Object.keys(imageConfig).length > 0 ? { imageConfig } : {}),
  };

  const body = {
    contents: [
      {
        role: "user",
        parts: [{ text: prompt }],
      },
    ],
    generationConfig,
  };

  if (Object.prototype.hasOwnProperty.call(input, "safetySettings")) {
    body.safetySettings = input.safetySettings;
  }
  if (Object.prototype.hasOwnProperty.call(input, "systemInstruction")) {
    body.systemInstruction = input.systemInstruction;
  }
  if (Object.prototype.hasOwnProperty.call(input, "tools")) {
    body.tools = input.tools;
  }
  if (Object.prototype.hasOwnProperty.call(input, "toolConfig")) {
    body.toolConfig = input.toolConfig;
  }
  if (Object.prototype.hasOwnProperty.call(input, "cachedContent")) {
    body.cachedContent = input.cachedContent;
  }

  return body;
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

const requireSingleInlineImage = (response) => {
  const matches = [];
  const candidates = Array.isArray(response?.candidates) ? response.candidates : [];
  for (const candidate of candidates) {
    const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
    for (const part of parts) {
      const inlineData = part?.inlineData;
      if (!inlineData || typeof inlineData !== "object") {
        continue;
      }
      const mimeType = optionalString(inlineData.mimeType);
      const data = inlineData.data;
      if (typeof data !== "string" || data.trim() === "") {
        continue;
      }
      if (mimeType && !IMAGE_MIME_TYPE_PATTERN.test(mimeType)) {
        continue;
      }
      matches.push({
        mimeType: mimeType || "application/octet-stream",
        data,
      });
    }
  }

  if (matches.length !== 1) {
    throw new Error(`Expected exactly one inline image output, got ${matches.length}.`);
  }
  return matches[0];
};

const toImageFormatFromMimeType = (mimeType) => {
  const normalized = String(mimeType || "").toLowerCase();
  if (normalized === "image/png") {
    return "png";
  }
  if (normalized === "image/jpeg" || normalized === "image/jpg") {
    return "jpg";
  }
  if (normalized === "image/webp") {
    return "webp";
  }
  if (normalized === "image/gif") {
    return "gif";
  }
  return null;
};

const toPredictionError = (prediction) => {
  const message =
    typeof prediction?.error === "string" && prediction.error.length > 0
      ? prediction.error
      : "Prediction did not succeed.";
  return new Error(`Replicate prediction ${prediction?.status || "unknown"}: ${message}`);
};

const isRateLimitError = (error) => {
  if (!error) {
    return false;
  }

  if (error.isRateLimit === true || Number(error.status) === 429) {
    return true;
  }

  const message = error instanceof Error ? error.message : String(error);
  return /throttled|rate limit|too many requests/i.test(message);
};

const parseRateLimitDelayFromMessage = (error) => {
  const message = error instanceof Error ? error.message : String(error);
  const match = RATE_LIMIT_DELAY_PATTERN.exec(message);
  if (!match) {
    return null;
  }

  const seconds = Number(match[1]);
  if (!Number.isFinite(seconds) || seconds < 0) {
    return null;
  }

  return seconds * 1000;
};

const resolveRateLimitDelayMs = ({ error, attempt }) => {
  const fromHeader = Number(error?.retryAfterSeconds);
  if (Number.isFinite(fromHeader) && fromHeader >= 0) {
    return Math.min(RATE_LIMIT_MAX_DELAY_MS, Math.max(1000, (fromHeader + 1) * 1000));
  }

  const fromMessage = parseRateLimitDelayFromMessage(error);
  if (fromMessage != null) {
    return Math.min(RATE_LIMIT_MAX_DELAY_MS, Math.max(1000, fromMessage + 1000));
  }

  return Math.min(
    RATE_LIMIT_MAX_DELAY_MS,
    RATE_LIMIT_FALLBACK_DELAY_MS + (Number(attempt) - 1) * 2000,
  );
};

const withRateLimitRetry = async ({
  operation,
  sleep,
  maxRetries = RATE_LIMIT_MAX_RETRIES,
}) => {
  let retries = 0;

  while (true) {
    try {
      return await operation();
    } catch (error) {
      if (!isRateLimitError(error) || retries >= maxRetries) {
        throw error;
      }

      retries += 1;
      const waitMs = resolveRateLimitDelayMs({
        error,
        attempt: retries,
      });
      await sleep(waitMs);
    }
  }
};

const createPrediction = async ({
  replicateClient,
  modelIdentifier,
  input,
  sleep,
}) => {
  return withRateLimitRetry({
    sleep,
    operation: async () => {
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
    },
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
    current = await withRateLimitRetry({
      sleep,
      operation: () =>
        replicateClient.getPrediction({
          predictionId: current.id,
        }),
    });
  }

  if (!isTerminalStatus(current.status)) {
    throw new Error(`Unexpected prediction status: ${String(current.status)}`);
  }

  return current;
};

const toResolvedSummary = (resolvedPreset) =>
  Object.freeze({
    modelPresetName: resolvedPreset.modelPresetName,
    sizePresetName: resolvedPreset.sizePresetName,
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
    modelPresetName: resolvedPreset.modelPresetName,
    sizePresetName: resolvedPreset.sizePresetName,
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
  if (
    resolvedPreset.provider !== "replicate" &&
    resolvedPreset.provider !== "google-vertex" &&
    resolvedPreset.provider !== "google-gemini"
  ) {
    throw new Error(
      `Unsupported provider "${resolvedPreset.provider}". Supported providers: "replicate", "google-vertex", "google-gemini".`,
    );
  }
};

const generateOneReplicateOutput = async ({
  replicateClient,
  modelIdentifier,
  input,
  timeoutSeconds,
  outputPath,
  format,
  imageOutput,
  imageProvenance,
  sleep,
}) => {
  const createdPrediction = await createPrediction({
    replicateClient,
    modelIdentifier,
    input,
    sleep,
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
  const imageBytes = await withRateLimitRetry({
    sleep,
    operation: () => replicateClient.downloadFile({ url: outputUrl }),
  });
  const md5 = imageProvenance.hashBuffer(imageBytes);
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
      providerResponseId: null,
    }),
    output: Object.freeze({
      path: savedPath,
      url: outputUrl,
      md5,
      mimeType: null,
    }),
  });
};

const generateOneGoogleVertexOutput = async ({
  googleVertexClient,
  model,
  body,
  outputPath,
  fallbackFormat,
  imageOutput,
  imageProvenance,
  sleep,
}) => {
  const response = await withRateLimitRetry({
    sleep,
    operation: () =>
      googleVertexClient.generateContent({
        model,
        body,
      }),
  });
  const image = requireSingleInlineImage(response);
  const imageBytes = Buffer.from(image.data, "base64");
  if (imageBytes.length === 0) {
    throw new Error("Vertex response contained an empty inline image payload.");
  }

  const formatFromMimeType = toImageFormatFromMimeType(image.mimeType);
  const savedPath = await imageOutput.writeImageBuffer({
    outputPath,
    bytes: imageBytes,
    format: formatFromMimeType || fallbackFormat,
  });
  const md5 = imageProvenance.hashBuffer(imageBytes);

  return Object.freeze({
    prediction: Object.freeze({
      id: optionalString(response?.responseId),
      status: "succeeded",
      webUrl: null,
      getUrl: null,
      providerResponseId: optionalString(response?.responseId),
    }),
    output: Object.freeze({
      path: savedPath,
      url: null,
      md5,
      mimeType: image.mimeType,
    }),
  });
};

const buildReplicatePlan = ({ resolvedPreset, prompt }) => {
  const modelIdentifier = parseModelIdentifier(resolvedPreset.model);
  const input = toReplicateInput({
    resolvedPreset,
    prompt,
  });

  return Object.freeze({
    providerRequest: Object.freeze({
      modelMode: modelIdentifier.mode,
      model: resolvedPreset.model,
      input,
    }),
    executeOne: async ({
      replicateClient,
      outputPath,
      imageOutput,
      imageProvenance,
      sleep,
    }) =>
      generateOneReplicateOutput({
        replicateClient,
        modelIdentifier,
        input,
        timeoutSeconds: resolvedPreset.timeoutSeconds,
        outputPath,
        format: resolvedPreset.format,
        imageOutput,
        imageProvenance,
        sleep,
      }),
  });
};

const buildGoogleVertexPlan = ({ resolvedPreset, prompt }) => {
  const normalizedModel = normalizeVertexModel(resolvedPreset.model);
  const body = toGoogleImageRequestBody({
    resolvedPreset,
    prompt,
  });

  return Object.freeze({
    providerRequest: Object.freeze({
      api: "generateContent",
      apiVersion: "v1",
      model: normalizedModel,
      body,
    }),
    executeOne: async ({
      googleVertexClient,
      outputPath,
      imageOutput,
      imageProvenance,
      sleep,
    }) =>
      generateOneGoogleVertexOutput({
        googleVertexClient,
        model: normalizedModel,
        body,
        outputPath,
        fallbackFormat: resolvedPreset.format,
        imageOutput,
        imageProvenance,
        sleep,
      }),
  });
};

const generateOneGoogleGeminiOutput = async ({
  googleGeminiClient,
  model,
  body,
  outputPath,
  fallbackFormat,
  imageOutput,
  imageProvenance,
  sleep,
}) => {
  const response = await withRateLimitRetry({
    sleep,
    operation: () =>
      googleGeminiClient.generateContent({
        model,
        body,
      }),
  });
  const image = requireSingleInlineImage(response);
  const imageBytes = Buffer.from(image.data, "base64");
  if (imageBytes.length === 0) {
    throw new Error("Gemini response contained an empty inline image payload.");
  }

  const formatFromMimeType = toImageFormatFromMimeType(image.mimeType);
  const savedPath = await imageOutput.writeImageBuffer({
    outputPath,
    bytes: imageBytes,
    format: formatFromMimeType || fallbackFormat,
  });
  const md5 = imageProvenance.hashBuffer(imageBytes);

  return Object.freeze({
    prediction: Object.freeze({
      id: optionalString(response?.responseId),
      status: "succeeded",
      webUrl: null,
      getUrl: null,
      providerResponseId: optionalString(response?.responseId),
    }),
    output: Object.freeze({
      path: savedPath,
      url: null,
      md5,
      mimeType: image.mimeType,
    }),
  });
};

const buildGoogleGeminiPlan = ({ resolvedPreset, prompt }) => {
  const normalizedModel = normalizeGeminiModel(resolvedPreset.model);
  const body = toGoogleImageRequestBody({
    resolvedPreset,
    prompt,
  });

  return Object.freeze({
    providerRequest: Object.freeze({
      api: "generateContent",
      apiVersion: "v1beta",
      model: normalizedModel,
      body,
    }),
    executeOne: async ({
      googleGeminiClient,
      outputPath,
      imageOutput,
      imageProvenance,
      sleep,
    }) =>
      generateOneGoogleGeminiOutput({
        googleGeminiClient,
        model: normalizedModel,
        body,
        outputPath,
        fallbackFormat: resolvedPreset.format,
        imageOutput,
        imageProvenance,
        sleep,
      }),
  });
};

const buildProviderPlan = ({ resolvedPreset, prompt }) => {
  if (resolvedPreset.provider === "replicate") {
    return buildReplicatePlan({ resolvedPreset, prompt });
  }
  if (resolvedPreset.provider === "google-vertex") {
    return buildGoogleVertexPlan({ resolvedPreset, prompt });
  }
  if (resolvedPreset.provider === "google-gemini") {
    return buildGoogleGeminiPlan({ resolvedPreset, prompt });
  }
  throw new Error(`Unsupported provider "${resolvedPreset.provider}"`);
};

export const createGenerateImageService = ({
  presetService,
  replicateClient,
  googleVertexClient,
  googleGeminiClient,
  imageOutput,
  imageProvenance,
  outputLayout,
  runStore,
  sleep,
  defaultWriteProvenance = true,
}) => {
  const shouldWriteProvenance = (value) =>
    Boolean(defaultWriteProvenance) && value !== false;

  const generate = async ({
    prompt,
    modelPresetName,
    sizePresetName,
    outputPath,
    writeProvenance = true,
    dryRun = false,
  }) => {
    ensureNonEmptyString(prompt, "prompt");
    ensureNonEmptyString(outputPath, "output");

    const resolvedPreset = presetService.getPreset({
      modelPresetName,
      sizePresetName,
    });
    normalizeProvider(resolvedPreset);

    const providerPlan = buildProviderPlan({
      resolvedPreset,
      prompt,
    });

    if (dryRun) {
      return Object.freeze({
        dryRun: true,
        resolved: toResolvedSummary(resolvedPreset),
        requestPreview: providerPlan.providerRequest,
        output: Object.freeze({
          path: outputPath,
        }),
      });
    }

    const singleResult = await providerPlan.executeOne({
      replicateClient,
      googleVertexClient,
      googleGeminiClient,
      outputPath,
      imageOutput,
      imageProvenance,
      sleep,
    });
    if (shouldWriteProvenance(writeProvenance)) {
      await imageProvenance.upsertRecord({
        md5: singleResult.output.md5,
        provider: resolvedPreset.provider,
        model: resolvedPreset.model,
        imageSize: resolvedPreset.imageSize,
        prompt,
      });
    }

    const runRecord = buildRunRecord({
      command: "generate",
      prompt,
      request: {
        modelPreset: resolvedPreset.modelPresetName,
        sizePreset: resolvedPreset.sizePresetName,
        outputPath,
      },
      resolvedPreset,
      providerRequest: providerPlan.providerRequest,
      outputs: [singleResult.output],
      predictions: [singleResult.prediction],
    });

    const dbFilePath = runStore.getStorePath();
    const savedRecord = await runStore.appendRun({
      record: runRecord,
      dbFilePath,
    });

    return Object.freeze({
      dryRun: false,
      run: Object.freeze({
        id: savedRecord.id,
        dbPath: dbFilePath,
      }),
      resolved: toResolvedSummary(resolvedPreset),
      prediction: singleResult.prediction,
      output: singleResult.output,
    });
  };

  const generateMany = async ({
    prompt,
    modelPresetName,
    sizePresetName,
    count,
    baseOutputDir,
    name,
    writeProvenance = true,
    dryRun = false,
  }) => {
    ensureNonEmptyString(prompt, "prompt");
    const total = ensurePositiveInteger(count, "count");

    const resolvedPreset = presetService.getPreset({
      modelPresetName,
      sizePresetName,
    });
    normalizeProvider(resolvedPreset);

    const providerPlan = buildProviderPlan({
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
        requestPreview: providerPlan.providerRequest,
        runPlan,
      });
    }

    const dbFilePath = runStore.getStorePath();
    const batchId = randomUUID();
    const items = [];
    const recordIds = [];
    for (const plannedOutput of runPlan.outputs) {
      const one = await providerPlan.executeOne({
        replicateClient,
        googleVertexClient,
        googleGeminiClient,
        outputPath: plannedOutput.path,
        imageOutput,
        imageProvenance,
        sleep,
      });
      if (shouldWriteProvenance(writeProvenance)) {
        await imageProvenance.upsertRecord({
          md5: one.output.md5,
          provider: resolvedPreset.provider,
          model: resolvedPreset.model,
          imageSize: resolvedPreset.imageSize,
          prompt,
        });
      }

      const perImageRecord = buildRunRecord({
        command: "generate-many",
        prompt,
        request: {
          modelPreset: resolvedPreset.modelPresetName,
          sizePreset: resolvedPreset.sizePresetName,
          count: total,
          sequence: plannedOutput.sequence,
          batchId,
          baseOutputDir: runPlan.baseOutputDir,
          runFolderPath: runPlan.runFolderPath,
          name: typeof name === "string" && name.trim() !== "" ? name.trim() : null,
        },
        resolvedPreset,
        providerRequest: providerPlan.providerRequest,
        outputs: [
          {
            sequence: plannedOutput.sequence,
            path: one.output.path,
            url: one.output.url,
            md5: one.output.md5,
            mimeType: one.output.mimeType,
          },
        ],
        predictions: [one.prediction],
      });
      const savedRecord = await runStore.appendRun({
        record: perImageRecord,
        dbFilePath,
      });
      recordIds.push(savedRecord.id);

      items.push(
        Object.freeze({
          sequence: plannedOutput.sequence,
          output: one.output,
          prediction: one.prediction,
          runRecordId: savedRecord.id,
        }),
      );
    }

    return Object.freeze({
      dryRun: false,
      run: Object.freeze({
        batchId,
        recordIds: Object.freeze(recordIds),
        dbPath: dbFilePath,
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
