const DEFAULT_BASE_URL = "https://api.replicate.com/v1";

const clampWaitSeconds = (value) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return 60;
  }
  return Math.min(60, Math.max(1, Math.floor(numeric)));
};

const parseJsonSafely = async (response) => {
  try {
    return await response.json();
  } catch {
    return null;
  }
};

const parseTextSafely = async (response) => {
  try {
    return await response.text();
  } catch {
    return "";
  }
};

const parseRetryAfterSeconds = (headerValue) => {
  if (typeof headerValue !== "string" || headerValue.trim() === "") {
    return null;
  }

  const numeric = Number(headerValue);
  if (Number.isFinite(numeric) && numeric >= 0) {
    return Math.ceil(numeric);
  }

  const dateMs = Date.parse(headerValue);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, Math.ceil((dateMs - Date.now()) / 1000));
  }

  return null;
};

const toRequestError = ({
  method,
  path,
  status,
  jsonBody,
  textBody,
  retryAfterSeconds,
}) => {
  const providerMessage =
    typeof jsonBody?.detail === "string"
      ? jsonBody.detail
      : typeof jsonBody?.error === "string"
      ? jsonBody.error
      : typeof jsonBody?.title === "string"
      ? jsonBody.title
      : null;

  const suffix = providerMessage || textBody || "Unknown provider error";
  const error = new Error(`Replicate request failed: ${method} ${path} (${status}) - ${suffix}`);
  error.name = "ReplicateRequestError";
  error.status = status;
  error.method = method;
  error.path = path;
  error.retryAfterSeconds = retryAfterSeconds;
  error.isRateLimit = status === 429;
  return error;
};

const ensureToken = (apiToken) => {
  if (!apiToken) {
    throw new Error("IMMAGINA_REPLICATE_API_TOKEN is required.");
  }
};

const normalizeBaseUrl = (value) => value.replace(/\/+$/, "");

export const createReplicateClient = ({
  apiToken,
  fetchImpl,
  baseUrl = DEFAULT_BASE_URL,
}) => {
  if (typeof fetchImpl !== "function") {
    throw new Error("createReplicateClient: fetchImpl is required");
  }

  const rootUrl = normalizeBaseUrl(baseUrl);

  const requestJson = async ({ method, path, body, headers = {} }) => {
    ensureToken(apiToken);
    const response = await fetchImpl(`${rootUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    const jsonBody = await parseJsonSafely(response);
    if (!response.ok) {
      const textBody = jsonBody ? "" : await parseTextSafely(response);
      const retryAfterSeconds = parseRetryAfterSeconds(
        response.headers.get("retry-after"),
      );
      throw toRequestError({
        method,
        path,
        status: response.status,
        jsonBody,
        textBody,
        retryAfterSeconds,
      });
    }

    return jsonBody;
  };

  const createPredictionByModel = async ({
    owner,
    name,
    input,
    waitSeconds = 60,
    cancelAfter,
  }) =>
    requestJson({
      method: "POST",
      path: `/models/${owner}/${name}/predictions`,
      headers: {
        Prefer: `wait=${clampWaitSeconds(waitSeconds)}`,
        ...(cancelAfter ? { "Cancel-After": String(cancelAfter) } : {}),
      },
      body: { input },
    });

  const createPredictionByVersion = async ({
    version,
    input,
    waitSeconds = 60,
    cancelAfter,
  }) =>
    requestJson({
      method: "POST",
      path: "/predictions",
      headers: {
        Prefer: `wait=${clampWaitSeconds(waitSeconds)}`,
        ...(cancelAfter ? { "Cancel-After": String(cancelAfter) } : {}),
      },
      body: { version, input },
    });

  const getPrediction = async ({ predictionId }) =>
    requestJson({
      method: "GET",
      path: `/predictions/${predictionId}`,
      headers: {},
    });

  const downloadFile = async ({ url }) => {
    ensureToken(apiToken);

    const response = await fetchImpl(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiToken}`,
      },
    });

    if (!response.ok) {
      const retryAfterSeconds = parseRetryAfterSeconds(
        response.headers.get("retry-after"),
      );
      const error = new Error(`Failed to download image: ${response.status}`);
      error.name = "ReplicateRequestError";
      error.status = response.status;
      error.method = "GET";
      error.path = url;
      error.retryAfterSeconds = retryAfterSeconds;
      error.isRateLimit = response.status === 429;
      throw error;
    }

    const bytes = await response.arrayBuffer();
    return Buffer.from(bytes);
  };

  return Object.freeze({
    createPredictionByModel,
    createPredictionByVersion,
    getPrediction,
    downloadFile,
  });
};
