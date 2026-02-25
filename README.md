# immagina

Unified CLI for AI image generation.

Status: implemented for Replicate, Google Vertex, and Google Gemini providers.

## Scope

- Implemented providers: `replicate`, `google-vertex`, `google-gemini`
- Future providers: add more direct providers behind the same CLI interface

## Commands

Generate one image:

```bash
immagina generate \
  --prompt "<text>" \
  --output <file-path>
```

Generate multiple images:

```bash
immagina generate-many \
  --prompt "<text>" \
  --count <number> \
  --out-dir <folder-path>
```

Preset discovery:

```bash
immagina presets list
```

```bash
immagina presets show \
  --kind <model|size> \
  --name <preset-id>
```

Image provenance lookup:

```bash
immagina trace <file-path>
```

Environment diagnostics:

```bash
immagina doctor [--json]
```

Shell completion:

```bash
immagina completion <bash|zsh|fish>
```

Required generation inputs:

- `--prompt`
- single image: output target (`--output <file-path>`)
- multi image: output count (`--count <number>`)
- multi image: output folder (`--out-dir <folder-path>`)
- provenance opt-out: `--no-provenance`

Preset requirements:

- `--model-preset` is optional if `defaults.modelPreset` exists in `immagina.presets.yaml`.
- `--size-preset` is optional if `defaults.sizePreset` exists in `immagina.presets.yaml`.
- CLI value wins over file default when both are provided.

Preset discovery:

- List all presets: `immagina presets list`
- Show one preset in detail: `immagina presets show --kind model --name replicate-flux-schnell`

Preset file:

- Use `immagina.presets.yaml`.
- Model presets live under `modelPresets:`.
- Size presets live under `sizePresets:`.
- Optional command defaults can be defined as `defaults.modelPreset` and `defaults.sizePreset`.
- Keep provider/model in model presets.
- Keep image size in size presets.
- Keep `format: png` in `defaults` unless a model needs override.
- Include model cost context in model preset descriptions with unit `$X.XX / 100 images`.

Multi-image output is auto-organized as:

```txt
<out-dir>/YYYYMMDD/NNNN-<slug>/<slug>-001.png
```

Where:

- `YYYYMMDD` is generation date
- `NNNN` is incremental run index for that date (`0001`, `0002`, ...)
- `<slug>` comes from `--name` or prompt text (fallback to random id)

Run metadata database:

- File: `~/.immagina/immagina.runs.json`
- Global store shared by both `generate` and `generate-many`
- `generate`: appends one record per non-dry-run execution
- `generate-many`: appends one record per successfully generated image (updated incrementally during the batch)

Image provenance database:

- File: `~/.immagina/provenance.json`
- Stored fields per image: `md5`, `provider`, `model`, `imageSize`, `prompt`
- `immagina trace <file-path>` resolves file MD5 and returns matching metadata
- Writes are atomic and lock-protected for concurrent CLI runs
- Retention is capped by `IMMAGINA_PROVENANCE_MAX_RECORDS` (default: `10000`)
- Set `IMMAGINA_DISABLE_PROVENANCE=1` to disable writes globally

Rate limits:

- `generate-many` automatically waits and retries on provider rate-limit responses (HTTP 429).

Examples:

```bash
immagina generate \
  --prompt "A film still of a neon-lit rainy alley" \
  --model-preset replicate-flux-schnell \
  --size-preset square \
  --output ./out/alley.png
```

```bash
immagina generate-many \
  --prompt "Instagram assets for a classic book reading app" \
  --model-preset replicate-sdxl-lightning-4step \
  --size-preset square \
  --count 10 \
  --out-dir ./out/social
```

```bash
immagina trace ./out/social/20260223/0001-launch/launch-001.png
```

```bash
immagina doctor --json
```

```bash
immagina presets list
```

## Interface stability rule

- Command surface stays provider-agnostic.
- Provider-specific fields map through presets/config, not top-level command changes.

See `DEVELOPMENT.md` for the full CLI contract.

## Run

Install dependencies:

```bash
bun install
```

Global install:

```bash
npm install -g immagina
```

```bash
bun add -g immagina
```

Shell completion:

```bash
immagina completion zsh > ~/.zsh/completions/_immagina
```

```bash
immagina completion bash > ~/.local/share/bash-completion/completions/immagina
```

```bash
immagina completion fish > ~/.config/fish/completions/immagina.fish
```

Run help:

```bash
node src/cli.js --help
```

Dry run (no API call):

```bash
node src/cli.js generate --prompt "test prompt" --model-preset replicate-flux-schnell --size-preset square --output ./out/test.png --dry-run
```

```bash
node src/cli.js generate --prompt "test prompt" --output ./out/test.png --dry-run
```

Batch dry run (no API call):

```bash
node src/cli.js generate-many --prompt "test prompt" --model-preset replicate-flux-schnell --size-preset square --count 3 --out-dir ./out/test-run --dry-run
```

```bash
node src/cli.js generate-many --prompt "test prompt" --count 3 --out-dir ./out/test-run --dry-run
```

Generate image:

```bash
export IMMAGINA_REPLICATE_API_TOKEN="r8_..."
node src/cli.js generate --prompt "A neon alley at night" --model-preset replicate-flux-schnell --size-preset square --output ./out/alley.png
```

Generate image with Google Vertex:

```bash
export IMMAGINA_VERTEX_API_KEY="your-google-api-key"
node src/cli.js generate --prompt "A neon alley at night" --model-preset google-vertex-gemini-2-5-flash-image --size-preset square --output ./out/alley.png
```

Generate image with Gemini API (AI Studio key):

```bash
export IMMAGINA_GEMINI_API_KEY="your-ai-studio-api-key"
node src/cli.js generate --prompt "A neon alley at night" --model-preset google-gemini-gemini-2-5-flash-image --size-preset square --output ./out/alley.png
```

Disable provenance for one run:

```bash
node src/cli.js generate --prompt "A neon alley at night" --model-preset replicate-flux-schnell --size-preset square --output ./out/alley.png --no-provenance
```
