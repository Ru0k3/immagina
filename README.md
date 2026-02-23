# imagine

Unified CLI design for AI image generation.

Status: implemented for phase 1 (Replicate provider).

## Scope

- First provider: Replicate only
- Future providers: add more direct providers behind the same CLI interface

## Commands

```bash
imagine generate --prompt "<text>" --preset <name> --output <file-path>
```

```bash
imagine generate-many --prompt "<text>" --preset <name> --count <number>
```

Required generation inputs:

- `--prompt`
- preset (`--preset <name>`) resolves provider/model and other config
- single image: output target (`--output <file-path>`)
- multi image: output count (`--count <number>`)

Preset requirement:

- `--preset` is required.
- No implicit fallback preset is used.

Preset file:

- Use `imagine.presets.yaml`.
- Preset names are YAML property names under `presets:`.
- Keep `provider` and `model` as separate fields in presets.
- Include `imageSize` in presets/defaults.
- Keep `format: png` in `defaults` (no need to repeat per preset).
- Include cost in each preset description with explicit unit: `$X.XX / 100 images`.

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
  --preset photo-fast \
  --output ./out/alley.png
```

```bash
imagine generate-many \
  --prompt "Instagram assets for a classic book reading app" \
  --preset draft-ultra-cheap \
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
node src/cli.js generate --prompt "test prompt" --preset default --output ./out/test.png --dry-run
```

Batch dry run (no API call):

```bash
node src/cli.js generate-many --prompt "test prompt" --preset default --count 3 --dry-run
```

Generate image:

```bash
export REPLICATE_API_TOKEN="r8_..."
node src/cli.js generate --prompt "A neon alley at night" --preset default --output ./out/alley.png
```
