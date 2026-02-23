# immagina

Unified CLI for AI image generation.

Status: implemented for phase 1 (Replicate provider).

## Scope

- First provider: Replicate only
- Future providers: add more direct providers behind the same CLI interface

## Commands

```bash
immagina generate --prompt "<text>" --model-preset <name> --size-preset <name> --output <file-path>
```

```bash
immagina generate-many --prompt "<text>" --model-preset <name> --size-preset <name> --count <number> --out-dir <folder-path>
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

Required generation inputs:

- `--prompt`
- model preset (`--model-preset <name>`) resolves provider/model and model-side input config
- size preset (`--size-preset <name>`) resolves image size and size-side input config
- single image: output target (`--output <file-path>`)
- multi image: output count (`--count <number>`)
- multi image: output folder (`--out-dir <folder-path>`)
- provenance opt-out: `--no-provenance`

Preset requirements:

- `--model-preset` is required.
- `--size-preset` is required.
- No implicit fallback preset is used by CLI.

Preset file:

- Use `immagina.presets.yaml`.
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

- `generate`: `<output-folder>/immagina.runs.json` (same folder as `--output`)
- `generate-many`: `<out-dir>/immagina.runs.json`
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
  --model-preset default \
  --size-preset square \
  --output ./out/alley.png
```

```bash
immagina generate-many \
  --prompt "Instagram assets for a classic book reading app" \
  --model-preset draft-ultra-cheap \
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
node src/cli.js generate --prompt "test prompt" --model-preset default --size-preset square --output ./out/test.png --dry-run
```

Batch dry run (no API call):

```bash
node src/cli.js generate-many --prompt "test prompt" --model-preset default --size-preset square --count 3 --out-dir ./out/test-run --dry-run
```

Generate image:

```bash
export REPLICATE_API_TOKEN="r8_..."
node src/cli.js generate --prompt "A neon alley at night" --model-preset default --size-preset square --output ./out/alley.png
```

Disable provenance for one run:

```bash
node src/cli.js generate --prompt "A neon alley at night" --model-preset default --size-preset square --output ./out/alley.png --no-provenance
```
