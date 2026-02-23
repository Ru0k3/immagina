export const registerGenerateCommand = ({ program, deps }) => {
  program
    .command("generate")
    .description("Generate one image from prompt and preset")
    .requiredOption("-p, --prompt <text>", "Prompt text")
    .requiredOption("--preset <name>", "Preset name from imagine.presets.yaml")
    .requiredOption("-o, --output <file-path>", "Output image file path")
    .option("--dry-run", "Resolve and validate configuration without calling provider")
    .option("--json", "Print machine-readable JSON output")
    .addHelpText(
      "after",
      `
Examples:
  $ imagine generate --prompt "A neon alley at night" --preset default --output ./out/alley.png
  $ imagine generate --prompt "Minimal poster design" --preset poster-hq --output ./out/poster.png --json
  $ imagine generate --prompt "A rainy city" --preset photo-fast --output ./out/city.png --dry-run
`,
    )
    .action(async (options) => {
      const result = await deps.services.generateImage.generate({
        prompt: options.prompt,
        presetName: options.preset,
        outputPath: options.output,
        dryRun: Boolean(options.dryRun),
      });

      if (options.json) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }

      if (result.dryRun) {
        console.log("Dry run ok");
        console.log(`Preset: ${result.resolved.presetName}`);
        console.log(`Provider: ${result.resolved.provider}`);
        console.log(`Model: ${result.resolved.model}`);
        console.log(`Output: ${result.output.path}`);
        return;
      }

      console.log(`Saved image: ${result.output.path}`);
      console.log(`Prediction ID: ${result.prediction.id}`);
      console.log(`Replicate URL: ${result.prediction.webUrl}`);
      console.log(`Run DB: ${result.run.dbPath}`);
    });
};
