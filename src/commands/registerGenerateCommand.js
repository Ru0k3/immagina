export const registerGenerateCommand = ({ program, deps }) => {
  program
    .command("generate")
    .description("Generate one image from prompt, model preset, and size preset")
    .requiredOption("-p, --prompt <text>", "Prompt text")
    .option(
      "--model-preset <name>",
      "Model preset name from immagina.presets.yaml (defaults to defaults.modelPreset)",
    )
    .option(
      "--size-preset <name>",
      "Size preset name from immagina.presets.yaml (defaults to defaults.sizePreset)",
    )
    .requiredOption("-o, --output <file-path>", "Output image file path")
    .option("--no-provenance", "Do not write prompt/provider/model/size metadata to ~/.immagina/provenance.json")
    .option("--dry-run", "Resolve and validate configuration without calling provider")
    .option("--json", "Print machine-readable JSON output")
    .addHelpText(
      "after",
      `
Examples:
  $ immagina generate --prompt "A neon alley at night" --model-preset replicate-flux-schnell --size-preset square --output ./out/alley.png
  $ immagina generate --prompt "A neon alley at night" --output ./out/alley.png
  $ immagina generate --prompt "Minimal poster design" --model-preset replicate-flux-dev --size-preset portrait --output ./out/poster.png --json
  $ immagina generate --prompt "A rainy city" --model-preset replicate-flux-schnell --size-preset landscape --output ./out/city.png --dry-run
`,
    )
    .action(async (options) => {
      const result = await deps.services.generateImage.generate({
        prompt: options.prompt,
        modelPresetName: options.modelPreset,
        sizePresetName: options.sizePreset,
        outputPath: options.output,
        writeProvenance: options.provenance,
        dryRun: Boolean(options.dryRun),
      });

      if (options.json) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }

      if (result.dryRun) {
        console.log("Dry run ok");
        console.log(`Model preset: ${result.resolved.modelPresetName}`);
        console.log(`Size preset: ${result.resolved.sizePresetName}`);
        console.log(`Provider: ${result.resolved.provider}`);
        console.log(`Model: ${result.resolved.model}`);
        console.log(`Output: ${result.output.path}`);
        return;
      }

      console.log(`Saved image: ${result.output.path}`);
      console.log(`Provider response ID: ${result.prediction.id ?? "-"}`);
      if (result.prediction.webUrl) {
        console.log(`Provider URL: ${result.prediction.webUrl}`);
      }
      console.log(`Run DB: ${result.run.dbPath}`);
    });
};
