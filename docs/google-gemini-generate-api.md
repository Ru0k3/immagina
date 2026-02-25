# Google Gemini API Notes for `immagina generate`

Last verified: February 23, 2026.

This document captures the Gemini API surface (AI Studio API key path) needed for `immagina generate` image output.

Base API URL:

- `https://generativelanguage.googleapis.com`

Command contract (already decided):

- `immagina generate --prompt <text> --model-preset <name> --size-preset <name> --output <file-path>`
- Single image output only.
- Provider/model are resolved from model preset config.
- `--model-preset` and `--size-preset` can be omitted when `defaults.modelPreset` and `defaults.sizePreset` exist in `immagina.presets.yaml`.

## 1. Authentication

Use AI Studio API key auth.

For this CLI:

- Env var: `IMMAGINA_GEMINI_API_KEY`
- Request header: `x-goog-api-key: <IMMAGINA_GEMINI_API_KEY>`

## 2. Endpoint we need

Primary non-streaming endpoint:

- `POST /v1beta/models/{model}:generateContent`

Full URL shape:

- `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`

## 3. Request payload shape for image generation

Minimum useful shape:

1. `contents[]` with prompt text.
2. `generationConfig.responseModalities` including image output.
3. Optional `generationConfig.imageConfig` (for example `aspectRatio`, `imageSize`).

For this CLI:

- Build `contents` as one user text part from `--prompt`.
- Merge preset input into `generationConfig`.
- Ensure image modality is requested.

## 4. Response shape and image extraction

Image output is returned in candidate parts as inline base64 bytes:

- `candidates[].content.parts[].inlineData.mimeType`
- `candidates[].content.parts[].inlineData.data`

For phase 1 (`immagina generate` single image):

1. Gather image `inlineData` parts.
2. Require exactly one image.
3. Base64 decode and write bytes to `--output`.

## 5. Provider/model mapping rules for Google Gemini

Inputs from preset resolution:

- `provider`
- `model`

For phase 1:

- `provider` must be `google-gemini`.

Model normalization recommendation:

1. If preset model is plain id (example `gemini-2.5-flash-image`), use it directly.
2. If preset model includes `models/` prefix, strip the prefix for URL path building.

## 6. Suggested request flow for `immagina generate`

1. Resolve model preset + size preset (CLI flags or defaults) and validate `provider=google-gemini`.
2. Build request body with prompt + image config.
3. `POST /v1beta/models/{model}:generateContent` with `x-goog-api-key`.
4. Extract one inline image and save to output file.
5. Persist run metadata + provenance (md5, provider, model, imageSize, prompt).

## 7. Model notes (Nano Banana)

The Gemini model list and image-generation docs show Nano Banana image models, including:

- `gemini-2.5-flash-image`
- `gemini-3-pro-image-preview`

These can be called through the Gemini API with AI Studio API key auth.

## 8. Minimal payload example (REST)

```http
POST https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent
Content-Type: application/json
x-goog-api-key: <API_KEY>

{
  "contents": [
    {
      "parts": [
        {
          "text": "A cinematic visual novel cover, rainy neon city, dramatic backlight"
        }
      ]
    }
  ],
  "generationConfig": {
    "responseModalities": ["IMAGE"],
    "imageConfig": {
      "aspectRatio": "1:1",
      "imageSize": "1K"
    }
  }
}
```

## 9. Sources

- Gemini image generation docs:
  https://ai.google.dev/gemini-api/docs/image-generation
- Gemini API key docs:
  https://ai.google.dev/gemini-api/docs/api-key
- Gemini API reference:
  https://ai.google.dev/api
- Gemini model list:
  https://ai.google.dev/gemini-api/docs/models
