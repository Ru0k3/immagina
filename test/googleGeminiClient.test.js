import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleGeminiClient } from "../src/deps/clients/createGoogleGeminiClient.js";

const createHeaders = (values = {}) => ({
  get: (name) => {
    const key = String(name || "").toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(values, key)) {
      return null;
    }
    return values[key];
  },
});

test("generateContent normalizes model path and attaches AI Studio API key", async () => {
  const calls = [];
  const client = createGoogleGeminiClient({
    apiKey: "gemini-key-123",
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return {
        ok: true,
        status: 200,
        headers: createHeaders(),
        json: async () => ({ candidates: [] }),
      };
    },
  });

  const body = { contents: [{ parts: [{ text: "hello" }] }] };
  await client.generateContent({
    model: "models/gemini-2.5-flash-image",
    body,
  });

  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].url,
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent",
  );
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers["x-goog-api-key"], "gemini-key-123");
  assert.deepEqual(JSON.parse(calls[0].init.body), body);
});

test("generateContent returns structured provider errors", async () => {
  const client = createGoogleGeminiClient({
    apiKey: "gemini-key-123",
    fetchImpl: async () => ({
      ok: false,
      status: 429,
      headers: createHeaders({ "retry-after": "4" }),
      json: async () => ({
        error: {
          message: "Rate limit exceeded",
          status: "RESOURCE_EXHAUSTED",
        },
      }),
    }),
  });

  await assert.rejects(
    () =>
      client.generateContent({
        model: "gemini-2.5-flash-image",
        body: { contents: [] },
      }),
    (error) => {
      assert.equal(error.name, "GeminiRequestError");
      assert.equal(error.status, 429);
      assert.equal(error.isRateLimit, true);
      assert.equal(error.retryAfterSeconds, 4);
      assert.match(error.message, /Rate limit exceeded/);
      return true;
    },
  );
});

test("generateContent requires IMMAGINA_GEMINI_API_KEY", async () => {
  const client = createGoogleGeminiClient({
    apiKey: "",
    fetchImpl: async () => {
      throw new Error("fetch should not be called");
    },
  });

  await assert.rejects(
    () =>
      client.generateContent({
        model: "gemini-2.5-flash-image",
        body: { contents: [] },
      }),
    /IMMAGINA_GEMINI_API_KEY is required/,
  );
});
