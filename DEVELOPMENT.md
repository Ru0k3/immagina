# Development Guide

Project: `immagina`

Status: implemented for phase 1 command scope.

## Design goals

- One unified CLI interface across providers
- Replicate is the first and only provider in phase 1
- Future providers must fit the same `generate` interface

## Non-negotiable implementation constraints

- Runtime: Bun/Node.js
- Language: JavaScript only (no TypeScript)
- No classes
- Use pure functions and factory functions
- CLI framework: Commander.js
- Split responsibilities across `src/cli.js` and `src/commands/*` for controller wiring, and `src/deps/clients/*` plus `src/deps/services/*` for integrations and business logic
- `src/deps` should expose services only (clients are internal to services)

## CLI contract (phase 1)

Primary commands:

```bash
immagina generate [options]
```

```bash
immagina generate-many [options]
```

```bash
immagina presets list
```

```bash
immagina presets show --kind <model|size> --name <preset-id>
```

```bash
immagina trace <file-path>
```

```bash
immagina doctor [--json]
```

```bash
immagina completion <bash|zsh|fish>
```

Required options:

- `--prompt <text>`
- `generate`: `--output <file-path>`
- `generate-many`: `--count <number>`
- `generate-many`: `--out-dir <folder-path>`

Preset requirements:

- `--model-preset` is optional when `defaults.modelPreset` is set in `immagina.presets.yaml`.
- `--size-preset` is optional when `defaults.sizePreset` is set in `immagina.presets.yaml`.
- Explicit CLI flags override preset-file defaults.

Optional common options:

- `--dry-run` validate/resolve config without calling provider
- `--json` print machine-readable output
- `--no-provenance` skip writing prompt/provider/model/size metadata
- `--name <text>` optional run name for folder/file slug (`generate-many` only)

Generation overrides:

- No generation parameter overrides via CLI in phase 1.
- All generation config comes from resolved model preset + size preset + defaults.

Provider/model selection:

- CLI does not accept provider/model flags directly in phase 1.
- Provider/model come from resolved model preset config.

## Preset contract

Presets are the abstraction layer for provider-specific config.

Source file:

- `immagina.presets.yaml`

Preset schema:

```yaml
version: 1

defaults:
  modelPreset: replicate-sdxl-lightning-4step
  sizePreset: square
  format: png
  timeoutSeconds: 120

modelPresets:
  replicate-flux-schnell:
    provider: replicate
    model: black-forest-labs/flux-schnell
    description: Balanced default for website and social assets; approx $0.30 / 100 images.
    input:
      output_quality: 90

sizePresets:
  square:
    imageSize: 1024x1024
    input:
      aspect_ratio: "1:1"
```

Preset naming rule:

- Under `modelPresets`, each property key is the model preset name.
- Model preset IDs should map provider + model name as much as possible (for example, `replicate-flux-schnell`).
- Under `sizePresets`, each property key is the size preset name.
- Keep provider/model in model presets.
- Keep imageSize in size presets.
- Keep `format` in `defaults` unless a model preset truly needs an override.
- Include cost context in model preset `description` using `$X.XX / 100 images`.

## Resolution rules

For each generation request:

1. Resolve config from defaults + model preset + size preset
2. Validate unified contract
3. Map to provider payload
4. Apply runtime command inputs (`prompt`, `output`)

Precedence: `sizePreset > modelPreset > defaults` for overlapping `input` fields.

Provider/model resolution:

- Presets store `provider` and `model` in model presets.
- `provider` and `model` are resolved from model preset over defaults.

## Output behavior

- `generate` outputs exactly one image.
- `generate` requires `--output` and treats multi-image provider outputs as an error.
- `generate-many` outputs `--count` images (generated sequentially in phase 1).
- `generate-many` auto-builds output folders/files so users do not need to name files.
- `generate-many` automatically waits/retries when provider returns rate-limit errors (HTTP 429).

Opinionated folder layout for `generate-many`:

```txt
<out-dir>/YYYYMMDD/NNNN-<slug>/<slug>-001.png
```

Rules:

- `YYYYMMDD` uses local current date.
- `NNNN` is incremental by existing folders for that day.
- `<slug>` comes from `--name`, otherwise prompt-derived slug, otherwise random id.

Run database:

- File: `~/.immagina/immagina.runs.json` (global store).
- Shared by `generate` and `generate-many`.
- `generate`: append one record per non-dry-run execution.
- `generate-many`: append one record per completed image so partial progress is persisted.
- Each record includes original prompt, request params, resolved presets, provider payload, prediction metadata, and output paths.

Image provenance database:

- File: `~/.immagina/provenance.json`.
- Stored fields per record: `md5`, `provider`, `model`, `imageSize`, `prompt`.
- `trace` computes file MD5 and returns the stored generation inputs.
- Writes are lock-protected and atomic (`rename`-based swap).
- Retention keeps last `IMMAGINA_PROVENANCE_MAX_RECORDS` records (default `10000`).
- Global opt-out: `IMMAGINA_DISABLE_PROVENANCE=1`.

Schema migration strategy:

- Provenance store accepts legacy shapes (`records`, `entries`, or raw array) and rewrites to `version: 1`.
- Run DB accepts legacy shapes (`runs`, `items`, or raw array) and rewrites to `version: 1`.

CLI error contract:

- Normal mode: plain text error and exit code `1`.
- `--json` mode: JSON error object on stderr and exit code `1`.

## Future-provider compatibility rule

- Keep `generate` and `generate-many` command surface stable.
- Do not add provider-specific top-level flags unless they can be generalized.
- Provider-specific tuning stays inside preset `input` blocks.
- Provider routing comes from resolved `provider` and `model` values.
