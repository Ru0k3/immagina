export const registerGenerateManyCommand = ({ program, deps }) => {
  program
    .command("generate-many")
    .description("Generate multiple images from prompt, model preset, and size preset")
    .requiredOption("-p, --prompt <text>", "Prompt text")
    .option(
      "--model-preset <name>",
      "Model preset name from immagina.presets.yaml (defaults to defaults.modelPreset)",
    )
    .option(
      "--size-preset <name>",
      "Size preset name from immagina.presets.yaml (defaults to defaults.sizePreset)",
    )
    .requiredOption("-n, --count <number>", "Number of images to generate")
    .requiredOption("--out-dir <folder-path>", "Base output folder")
    .option("--name <text>", "Optional run name used in auto-generated folder/file names")
    .option("--no-provenance", "Do not write prompt/provider/model/size metadata to ~/.immagina/provenance.json")
    .option("--dry-run", "Resolve and validate configuration without calling provider")
    .option("--json", "Print machine-readable JSON output")
    .addHelpText(
      "after",
      `
Examples:
  $ immagina generate-many --prompt "Classic novel reading app cover art" --model-preset replicate-sdxl-lightning-4step --size-preset square --count 10 --out-dir ./out/social
  $ immagina generate-many --prompt "Classic novel reading app cover art" --count 10 --out-dir ./out/social
  $ immagina generate-many --prompt "Instagram quote cards for Austen" --model-preset replicate-flux-schnell --size-preset landscape --count 6 --out-dir ./out/social
  $ immagina generate-many --prompt "Retro collage for launch" --model-preset replicate-flux-dev --size-preset portrait --count 4 --out-dir ./out/launch --name launch-set --dry-run
`,
    )
    .action(async (options) => {
      const result = await deps.services.generateImage.generateMany({
        prompt: options.prompt,
        modelPresetName: options.modelPreset,
        sizePresetName: options.sizePreset,
        count: options.count,
        baseOutputDir: options.outDir,
        name: options.name,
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
        console.log(`Output run folder: ${result.runPlan.runFolderPath}`);
        console.log(`Planned files: ${result.runPlan.outputs.length}`);
        return;
      }

      console.log(`Generated ${result.outputs.length} images`);
      console.log(`Run folder: ${result.run.runFolderPath}`);
      console.log(`Run DB: ${result.run.dbPath}`);
    });
};
