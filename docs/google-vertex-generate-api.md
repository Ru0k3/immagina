# Google Vertex API Notes for `immagina generate`

Last verified: February 23, 2026.

This document captures the Vertex AI in express mode HTTP API surface needed for `immagina generate` image output.

Base API URL:

- `https://aiplatform.googleapis.com`

Command contract (already decided):

- `immagina generate --prompt <text> --model-preset <name> --size-preset <name> --output <file-path>`
- Single image output only.
- Provider/model are resolved from model preset config.
- `--model-preset` and `--size-preset` can be omitted when `defaults.modelPreset` and `defaults.sizePreset` exist in `immagina.presets.yaml`.

## 1. Authentication

For express mode, use a Google Cloud API key.

For this CLI:

- Env var: `IMMAGINA_VERTEX_API_KEY`
- Request style: append API key as query parameter:
  `?key=<IMMAGINA_VERTEX_API_KEY>`

Notes:

- Express mode endpoints use API key auth and do not require project/location in the URL.
- Google docs recommend API keys for testing and ADC for production; this CLI provider targets express mode API-key flow.

## 2. Endpoints we need

## 2.1 Generate content (primary, non-streaming)

- `POST /v1/{model}:generateContent`
- Full URL shape for Google publisher models:
  `https://aiplatform.googleapis.com/v1/publishers/google/models/{model_id}:generateContent?key=<API_KEY>`

Path parameter requirement:

- `model` must be fully qualified as `publishers/google/models/*`.

For `immagina generate`:

- Use non-streaming `generateContent` first.
- `streamGenerateContent` is optional and not required for phase 1.

## 2.2 Optional beta endpoint

- `POST /v1beta1/{model}:generateContent`

Use only if a needed model/feature is not available on `v1`.

## 3. Request payload shape for image generation

Minimum useful shape:

1. `contents[]` with a user text prompt part.
2. `generationConfig.responseModalities` including `IMAGE`.
3. Optional `generationConfig.imageConfig` (for example `aspectRatio`).

Relevant fields confirmed in official schema:

- `contents[].role` (optional, defaults to `user`)
- `contents[].parts[]` (required)
- `generationConfig.responseModalities` supports `TEXT`, `IMAGE`, `AUDIO`
- `generationConfig.imageConfig.aspectRatio`
- `generationConfig.imageConfig.imageSize` (`1K`, `2K`, `4K`)

## 4. Response shape and image extraction

`GenerateContentResponse` includes:

- `candidates[]`
- each candidate has `content`
- each content has `parts[]`

`Content.Part` can contain:

- `text`
- `inlineData` (`Blob`) with:
  - `mimeType`
  - `data` (base64 bytes)

For phase 1 (`immagina generate` single image):

1. Read `candidates[0].content.parts`.
2. Extract `inlineData` image parts.
3. Require exactly one image for success.
4. Base64 decode `inlineData.data` and write bytes to `--output`.
5. If no image or multiple images are returned, fail with clear guidance.

## 5. Provider/model mapping rules for Google Vertex

Inputs from preset resolution:

- `provider`
- `model`

For phase 1:

- `provider` must be `google-vertex`.

Model normalization recommendation:

1. If preset `model` is short ID (for example `gemini-2.5-flash-image`), expand to
   `publishers/google/models/{model}`.
2. If preset `model` is already fully qualified (`publishers/google/models/...`), use as-is.

## 6. Suggested request flow for `immagina generate`

1. Resolve model preset + size preset (CLI flags or defaults) and validate `provider=google-vertex`.
2. Build request body from prompt and size mapping (`aspectRatio`, optional `imageSize`).
3. `POST ...:generateContent?key=...`.
4. On success, extract one image from `candidates[0].content.parts[*].inlineData`.
5. Decode and write to local `--output`.
6. Return metadata (model id, mime type, response id if present, output path).

## 7. Operational constraints and caveats

- Vertex express mode API reference is currently marked `Preview` (Pre-GA terms).
- Express mode model availability and quotas are limited and can change.
- As of docs verified, the express-mode overview table includes `gemini-2.5-flash-image` and shows 10 RPM for listed Gemini models.

## 8. Minimal payload example (REST)

```http
POST https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash-image:generateContent?key=<API_KEY>
Content-Type: application/json

{
  "contents": [
    {
      "role": "user",
      "parts": [
        { "text": "A cinematic visual novel key art of two characters in rain, neon city, dramatic lighting" }
      ]
    }
  ],
  "generationConfig": {
    "responseModalities": ["IMAGE"],
    "imageConfig": {
      "aspectRatio": "16:9",
      "imageSize": "1K"
    }
  }
}
```

Typical image response shape to parse:

```json
{
  "candidates": [
    {
      "content": {
        "parts": [
          {
            "inlineData": {
              "mimeType": "image/png",
              "data": "<BASE64_BYTES>"
            }
          }
        ]
      }
    }
  ],
  "responseId": "..."
}
```

## 9. Sources

- Vertex AI express mode overview:
  https://docs.cloud.google.com/vertex-ai/generative-ai/docs/start/express-mode/overview
- Vertex AI express mode REST API reference:
  https://docs.cloud.google.com/vertex-ai/generative-ai/docs/start/express-mode/vertex-ai-express-mode-api-reference
- Express mode `generateContent` (v1):
  https://docs.cloud.google.com/vertex-ai/generative-ai/docs/reference/express-mode/rest/v1/publishers.models/generateContent
- Express mode `generateContent` (v1beta1):
  https://docs.cloud.google.com/vertex-ai/generative-ai/docs/reference/express-mode/rest/v1beta1/publishers.models/generateContent
- `GenerationConfig` (modalities + image config):
  https://docs.cloud.google.com/vertex-ai/generative-ai/docs/reference/rest/v1/GenerationConfig
- `GenerateContentResponse`:
  https://docs.cloud.google.com/vertex-ai/generative-ai/docs/reference/rest/v1/GenerateContentResponse
- `Content` / `Part` / `Blob`:
  https://docs.cloud.google.com/vertex-ai/generative-ai/docs/reference/rest/v1/Content
- API key setup guidance:
  https://docs.cloud.google.com/vertex-ai/generative-ai/docs/start/api-keys
- Gemini image generation examples (payload patterns and image part handling):
  https://ai.google.dev/gemini-api/docs/image-generation
