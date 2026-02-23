export const registerGenerateManyCommand = ({ program, deps }) => {
  program
    .command("generate-many")
    .description("Generate multiple images from one prompt and preset")
    .requiredOption("-p, --prompt <text>", "Prompt text")
    .requiredOption("--preset <name>", "Preset name from imagine.presets.yaml")
    .requiredOption("-n, --count <number>", "Number of images to generate")
    .option("--out-dir <folder-path>", "Base output folder (default: ./out)", "out")
    .option("--name <text>", "Optional run name used in auto-generated folder/file names")
    .option("--dry-run", "Resolve and validate configuration without calling provider")
    .option("--json", "Print machine-readable JSON output")
    .addHelpText(
      "after",
      `
Examples:
  $ imagine generate-many --prompt "Classic novel reading app cover art" --preset draft-ultra-cheap --count 10
  $ imagine generate-many --prompt "Instagram quote cards for Austen" --preset photo-fast --count 6 --out-dir ./out/social
  $ imagine generate-many --prompt "Retro collage for launch" --preset poster-hq --count 4 --name launch-set --dry-run
`,
    )
    .action(async (options) => {
      const result = await deps.services.generateImage.generateMany({
        prompt: options.prompt,
        presetName: options.preset,
        count: options.count,
        baseOutputDir: options.outDir,
        name: options.name,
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
        console.log(`Output run folder: ${result.runPlan.runFolderPath}`);
        console.log(`Planned files: ${result.runPlan.outputs.length}`);
        return;
      }

      console.log(`Generated ${result.outputs.length} images`);
      console.log(`Run folder: ${result.run.runFolderPath}`);
      console.log(`Run DB: ${result.run.dbPath}`);
    });
};
