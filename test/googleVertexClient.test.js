import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleVertexClient } from "../src/deps/clients/createGoogleVertexClient.js";

const createHeaders = (values = {}) => ({
  get: (name) => {
    const key = String(name || "").toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(values, key)) {
      return null;
    }
    return values[key];
  },
});

test("generateContent normalizes model path and attaches API key", async () => {
  const calls = [];
  const client = createGoogleVertexClient({
    apiKey: "vertex-key-123",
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
    model: "gemini-2.5-flash-image",
    body,
  });

  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].url,
    "https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash-image:generateContent?key=vertex-key-123",
  );
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(calls[0].init.body), body);
});

test("generateContent returns structured provider errors", async () => {
  const client = createGoogleVertexClient({
    apiKey: "vertex-key-123",
    fetchImpl: async () => ({
      ok: false,
      status: 429,
      headers: createHeaders({ "retry-after": "3" }),
      json: async () => ({
        error: {
          message: "Quota exceeded",
          status: "RESOURCE_EXHAUSTED",
        },
      }),
    }),
  });

  await assert.rejects(
    () =>
      client.generateContent({
        model: "publishers/google/models/gemini-2.5-flash-image",
        body: { contents: [] },
      }),
    (error) => {
      assert.equal(error.name, "VertexRequestError");
      assert.equal(error.status, 429);
      assert.equal(error.isRateLimit, true);
      assert.equal(error.retryAfterSeconds, 3);
      assert.match(error.message, /Quota exceeded/);
      return true;
    },
  );
});

test("generateContent requires IMMAGINA_VERTEX_API_KEY", async () => {
  const client = createGoogleVertexClient({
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
    /IMMAGINA_VERTEX_API_KEY is required/,
  );
});
