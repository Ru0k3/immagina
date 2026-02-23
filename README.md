# imagine

Unified CLI for AI image generation.

Status: implemented for phase 1 (Replicate provider).

## Scope

- First provider: Replicate only
- Future providers: add more direct providers behind the same CLI interface

## Commands

```bash
imagine generate --prompt "<text>" --model-preset <name> --size-preset <name> --output <file-path>
```

```bash
imagine generate-many --prompt "<text>" --model-preset <name> --size-preset <name> --count <number>
```

Required generation inputs:

- `--prompt`
- model preset (`--model-preset <name>`) resolves provider/model and model-side input config
- size preset (`--size-preset <name>`) resolves image size and size-side input config
- single image: output target (`--output <file-path>`)
- multi image: output count (`--count <number>`)

Preset requirements:

- `--model-preset` is required.
- `--size-preset` is required.
- No implicit fallback preset is used by CLI.

Preset file:

- Use `imagine.presets.yaml`.
- Model presets live under `modelPresets:`.
- Size presets live under `sizePresets:`.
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

- File: `out/imagine.runs.json`
- `generate`: appends one record per non-dry-run execution
- `generate-many`: appends one record per successfully generated image (updated incrementally during the batch)

Rate limits:

- `generate-many` automatically waits and retries on provider rate-limit responses (HTTP 429).

Examples:

```bash
imagine generate \
  --prompt "A film still of a neon-lit rainy alley" \
  --model-preset default \
  --size-preset square \
  --output ./out/alley.png
```

```bash
imagine generate-many \
  --prompt "Instagram assets for a classic book reading app" \
  --model-preset draft-ultra-cheap \
  --size-preset square \
  --count 10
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

Run help:

```bash
node src/cli.js --help
```

Dry run (no API call):

```bash
node src/cli.js generate --prompt "test prompt" --model-preset default --size-preset square --output ./out/test.png --dry-run
```

Batch dry run (no API call):

```bash
node src/cli.js generate-many --prompt "test prompt" --model-preset default --size-preset square --count 3 --dry-run
```

Generate image:

```bash
export REPLICATE_API_TOKEN="r8_..."
node src/cli.js generate --prompt "A neon alley at night" --model-preset default --size-preset square --output ./out/alley.png
```
