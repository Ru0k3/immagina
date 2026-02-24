---
name: immagina
description: Use this skill when users want AI image generation with the immagina CLI, including single-image creation, batch moodboard exploration, preset selection, cost-aware model choice, and prompt provenance tracing from output files.
---

# Immagina

Use this skill for image-generation requests that should run through the `immagina` CLI.

## Preflight

1. Ensure CLI is installed:
   - `command -v immagina`
   - If missing: `bun add -g immagina` (or `npm install -g immagina`)
2. Ensure the provider env var exists for the selected model preset:
   - `IMMAGINA_REPLICATE_API_TOKEN` for `replicate-*` presets
   - `IMMAGINA_VERTEX_API_KEY` for `google-vertex-*` presets
   - `IMMAGINA_GEMINI_API_KEY` for `google-gemini-*` presets
3. Always require explicit output targets:
   - single image: `--output <file>`
   - multi image: `--out-dir <dir>`

## Core Commands

List available presets:

```bash
immagina presets list
```

Show one preset:

```bash
immagina presets show --kind model --name <preset-id>
```

Generate one image:

```bash
immagina generate \
  --prompt "<prompt>" \
  --model-preset <preset-id> \
  --size-preset <size-id> \
  --output <file>
```

Generate many variants:

```bash
immagina generate-many \
  --prompt "<prompt>" \
  --model-preset <preset-id> \
  --size-preset <size-id> \
  --count <n> \
  --out-dir <dir>
```

Trace provenance for an output file:

```bash
immagina trace <file>
```

## Operational Defaults

- Use `replicate-sdxl-lightning-4step` for lowest-cost rapid ideation unless the user asks for a specific model.
- Use `square` for Instagram feed assets unless the user explicitly asks portrait or landscape.
- For moodboard exploration, prefer `generate-many` and vary prompt families in small batches.
- If a provider returns transient failures (for example 503), retry or switch model preset/provider.

## Metadata Notes

- Run metadata store: `~/.immagina/immagina.runs.json`
- Provenance store: `~/.immagina/provenance.json`
- Provenance includes: file md5, provider, model, image size, prompt
