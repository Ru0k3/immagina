const DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com";
const GEMINI_MODEL_PREFIX = "models/";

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

const normalizeBaseUrl = (value) => value.replace(/\/+$/, "");

const ensureApiKey = (apiKey) => {
  if (!apiKey) {
    throw new Error("IMMAGINA_GEMINI_API_KEY is required.");
  }
};

const normalizeModelName = (model) => {
  if (typeof model !== "string" || model.trim() === "") {
    throw new Error("model is required");
  }

  const normalized = model.trim().replace(/^\/+/, "");
  if (normalized.startsWith(GEMINI_MODEL_PREFIX)) {
    return normalized.slice(GEMINI_MODEL_PREFIX.length);
  }
  return normalized;
};

const toRequestError = ({
  method,
  path,
  status,
  jsonBody,
  textBody,
  retryAfterSeconds,
}) => {
  const providerError = jsonBody?.error;
  const providerMessage =
    typeof providerError?.message === "string"
      ? providerError.message
      : typeof providerError?.status === "string"
      ? providerError.status
      : null;

  const suffix = providerMessage || textBody || "Unknown provider error";
  const error = new Error(`Gemini request failed: ${method} ${path} (${status}) - ${suffix}`);
  error.name = "GeminiRequestError";
  error.status = status;
  error.method = method;
  error.path = path;
  error.retryAfterSeconds = retryAfterSeconds;
  error.isRateLimit = status === 429;
  return error;
};

export const createGoogleGeminiClient = ({
  apiKey,
  fetchImpl,
  baseUrl = DEFAULT_BASE_URL,
}) => {
  if (typeof fetchImpl !== "function") {
    throw new Error("createGoogleGeminiClient: fetchImpl is required");
  }

  const rootUrl = normalizeBaseUrl(baseUrl);

  const generateContent = async ({
    model,
    body,
    apiVersion = "v1beta",
  }) => {
    ensureApiKey(apiKey);

    const normalizedModel = normalizeModelName(model);
    const path = `/${apiVersion}/models/${normalizedModel}:generateContent`;
    const response = await fetchImpl(`${rootUrl}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(body),
    });

    const jsonBody = await parseJsonSafely(response);
    if (!response.ok) {
      const textBody = jsonBody ? "" : await parseTextSafely(response);
      const retryAfterSeconds = parseRetryAfterSeconds(
        response.headers.get("retry-after"),
      );
      throw toRequestError({
        method: "POST",
        path,
        status: response.status,
        jsonBody,
        textBody,
        retryAfterSeconds,
      });
    }

    return jsonBody;
  };

  return Object.freeze({
    generateContent,
  });
};
