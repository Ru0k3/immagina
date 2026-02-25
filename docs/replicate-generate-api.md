# Replicate API Notes for `immagina generate`

Last verified: February 23, 2026.

This document captures the Replicate HTTP API surface needed for the `immagina generate` command.

Base API URL:

- `https://api.replicate.com/v1`

Command contract (already decided):

- `immagina generate --prompt <text> --model-preset <name> --size-preset <name> --output <file-path>`
- Single image output only.
- Provider/model are resolved from model preset config.
- `--model-preset` and `--size-preset` can be omitted when `defaults.modelPreset` and `defaults.sizePreset` exist in `immagina.presets.yaml`.

## 1. Authentication

Required header for all Replicate API calls:

- `Authorization: Bearer <IMMAGINA_REPLICATE_API_TOKEN>`

Token notes:

- Tokens are secret credentials and start with `r8_`.
- For this CLI, use env var `IMMAGINA_REPLICATE_API_TOKEN`.

## 2. Endpoints we need

## 2.1 Create prediction (primary)

Two relevant create endpoints:

1. Official-model endpoint:
- `POST /v1/models/{model_owner}/{model_name}/predictions`
- Body: `{ "input": { ... } }`

2. Generic endpoint:
- `POST /v1/predictions`
- Body: `{ "version": "<model-or-version-ref>", "input": { ... } }`

Headers used for create:

- `Content-Type: application/json`
- `Prefer: wait` or `Prefer: wait=<1..60>` (sync mode wait window)
- Optional `Cancel-After: <duration>` (prediction deadline, e.g. `2m`)

For `immagina generate`:

- Start with sync mode (`Prefer: wait=60`) to reduce polling for fast models.
- If response is not complete, continue with polling (`GET /v1/predictions/{id}`).

## 2.2 Get prediction (polling/final state)

- `GET /v1/predictions/{prediction_id}`

Fields we must read:

- `id`
- `status`
- `output`
- `error`
- `data_removed`
- `urls.get`
- `urls.web`

Status values to handle:

- in-progress: `starting`, `processing`
- success: `succeeded`
- terminal failures: `failed`, `canceled`, `aborted`

Note:

- The HTTP reference page lists the common statuses.
- Replicate OpenAPI currently also includes `aborted` as a terminal status.

## 2.3 Download output file

Image outputs are served from `replicate.delivery` domains.

Important behavior:

- Output files for API-created predictions are automatically removed after 1 hour.
- CLI must download the output immediately to the local `--output` file path.
- Requests to output URLs require the same Authorization bearer header.

## 2.4 Optional but useful metadata endpoints

- `GET /v1/models/{model_owner}/{model_name}`
- `GET /v1/models/{model_owner}/{model_name}/versions/{version_id}`

Why relevant:

- Returns `latest_version.openapi_schema`, including model input schema.
- Version endpoint returns `openapi_schema` for a specific pinned version.
- Useful for validating presets or generating better CLI validation/errors.

Not required for first implementation if presets are trusted.

## 2.5 Optional cancel endpoint

- `POST /v1/predictions/{prediction_id}/cancel`

Useful when user interrupts (`Ctrl+C`) and prediction is still running.

## 3. Provider/model mapping rules for Replicate

Inputs from preset resolution:

- `provider`
- `model`

For phase 1:

- `provider` must be `replicate`.

`model` should support:

1. `owner/model` (official-model style)
2. `owner/model:version_id` (pinned version)
3. `version_id` (64-char version id)

Recommended request routing:

- If `model` is `owner/model`, call official-model endpoint:
  `POST /v1/models/{owner}/{name}/predictions`
- Otherwise call generic endpoint:
  `POST /v1/predictions` with `version = model`

This keeps behavior explicit and aligned with Replicate docs.

## 4. Output normalization for single-image CLI

Replicate `output` is model-dependent (can be string, array, or object).

For phase 1 (`immagina generate` single image):

1. Accept output if it resolves to exactly one image URL (or one file-like output).
2. If multiple images are returned, fail with a clear error.
3. If output shape is unsupported for image extraction, fail with guidance to adjust model preset/model.

Preset ownership:

- Model/size presets are responsible for picking models/inputs that produce exactly one image.

## 5. Suggested request flow for `immagina generate`

1. Resolve model preset + size preset (CLI flags or defaults) and validate `provider=replicate` in phase 1.
2. Build provider payload from resolved preset config + prompt.
3. `POST` create prediction with `Prefer: wait=60`.
4. If status is in-progress, poll `GET /predictions/{id}` until terminal (or timeout).
5. On success, extract single image URL from `output`.
6. Download file and write to `--output`.
7. Return JSON/console metadata including `prediction.id` and `urls.web`.

## 6. Rate limits and operational constraints

Replicate HTTP API currently documents:

- create prediction: 600 requests/minute
- other endpoints: 3000 requests/minute

CLI implications:

- Poll with sensible interval/backoff.
- Handle `429` with retry/backoff strategy.

## 7. Minimal payload examples

Official model create:

```http
POST /v1/models/black-forest-labs/flux-schnell/predictions
Authorization: Bearer <token>
Content-Type: application/json
Prefer: wait=60

{
  "input": {
    "prompt": "A film still of a neon-lit rainy alley"
  }
}
```

Generic create (version/pinned model):

```http
POST /v1/predictions
Authorization: Bearer <token>
Content-Type: application/json
Prefer: wait=60

{
  "version": "owner/model:64charversionid",
  "input": {
    "prompt": "A film still of a neon-lit rainy alley"
  }
}
```

## 8. Sources

- Replicate Create Prediction docs: https://replicate.com/docs/topics/predictions/create-a-prediction
- Replicate HTTP API reference: https://replicate.com/docs/reference/http
- Replicate OpenAPI docs: https://replicate.com/docs/reference/openapi
- OpenAPI schema JSON: https://api.replicate.com/openapi.json
- Replicate API tokens: https://replicate.com/docs/topics/security/api-tokens
- Replicate Output files: https://replicate.com/docs/topics/predictions/output-files
- Replicate Official models docs: https://replicate.com/docs/topics/models/official-models
