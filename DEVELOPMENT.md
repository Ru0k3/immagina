# Development Guide

Project: `imagine`

Status: implemented for phase 1 command scope.

## Design goals

- One unified CLI interface across providers
- Replicate is the first and only provider in phase 1
- Future providers must fit the same `generate` interface

## Non-negotiable implementation constraints (for later build phase)

- Runtime: Bun/Node.js
- Language: JavaScript only (no TypeScript)
- No classes
- Use pure functions and factory functions
- CLI framework: Commander.js
- Split responsibilities across `src/cli.js` and `src/commands/*` for controller wiring, and `src/deps/clients/*` plus `src/deps/services/*` for integrations and business logic

## CLI contract (phase 1)

Primary commands:

```bash
imagine generate [options]
```

```bash
imagine generate-many [options]
```

Required options:

- `--prompt <text>`
- `--preset <name>`
- `generate`: `--output <file-path>`
- `generate-many`: `--count <number>`

Preset requirement:

- `--preset` is mandatory.
- No default preset fallback in CLI behavior.

Optional common options:

- `--dry-run` validate/resolve config without calling provider
- `--json` print machine-readable output
- `--out-dir <folder-path>` base output folder (default `out`, `generate-many` only)
- `--name <text>` optional run name for folder/file slug (`generate-many` only)

Generation overrides:

- No generation parameter overrides via CLI in phase 1.
- All generation config comes from resolved presets/defaults.

Provider/model selection:

- CLI does not accept provider/model flags in phase 1.
- Provider and model come from resolved preset config.

## Preset contract

Presets are the abstraction layer for provider-specific config.

Recommended source file:

- `imagine.presets.yaml`

Preset schema (design):

```yaml
version: 1

defaults:
  provider: replicate
  model: black-forest-labs/flux-schnell
  imageSize: 1024x1024
  format: png
  timeoutSeconds: 120

presets:
  # Property name is the preset name.
  default:
    description: Balanced default for website and social assets; approx $0.30 / 100 images.
    input:
      aspect_ratio: "1:1"
      output_quality: 90

  photo-fast:
    imageSize: 1152x896
    description: Fast photoreal iteration for social/web; approx $0.30 / 100 images.
    input:
      aspect_ratio: "3:2"
```

Preset naming rule:

- Under `presets`, each property key is the preset name (`default`, `photo-fast`, `poster-hq`, etc.).
- Keep `provider` and `model` as separate properties (do not combine into a single field in presets).
- Keep `format` in `defaults` unless a preset truly needs an override.
- Include `imageSize` in defaults and allow per-preset override.
- Include cost context directly in `description` using explicit unit: `$X.XX / 100 images`.

## Resolution rules

For each generation request:

1. Resolve config from defaults + preset
2. Validate unified contract
3. Map to provider payload
4. Apply runtime command inputs (`prompt`, `output`)

Precedence: `preset > defaults`.

Provider/model resolution:

- Presets store `provider` and `model` separately.
- `provider` and `model` are resolved from `preset` over `defaults`.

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

- File: `out/imagine.runs.json`.
- `generate`: append one record per non-dry-run execution.
- `generate-many`: append one record per completed image so partial progress is persisted.
- Each record includes original prompt, request params, resolved preset, provider payload, prediction metadata, and output paths.

## Future-provider compatibility rule

- Keep `generate` command stable.
- Do not add provider-specific top-level flags unless they can be generalized.
- Provider-specific tuning stays inside preset `input` blocks.
- Provider routing comes from resolved `provider` and `model` values.
