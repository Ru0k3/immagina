const formatField = (label, value) => `${label}: ${value == null ? "-" : value}`;

export const registerPresetsCommand = ({ program, deps }) => {
  const presets = program
    .command("presets")
    .description("List and inspect available presets from immagina.presets.yaml");

  presets
    .command("list")
    .description("List available model and size presets")
    .option("--json", "Print machine-readable JSON output")
    .addHelpText(
      "after",
      `
Examples:
  $ immagina presets list
  $ immagina presets list --json
`,
    )
    .action((options) => {
      const result = deps.services.preset.listPresets();

      if (options.json) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }

      console.log(`Preset file: ${result.sourceFilePath}`);
      console.log(`Default model preset: ${result.defaultModelPresetName ?? "-"}`);
      console.log(`Default size preset: ${result.defaultSizePresetName ?? "-"}`);
      console.log("");
      console.log("Model presets:");
      for (const item of result.modelPresets) {
        console.log(`- ${item.name}`);
        console.log(`  ${formatField("provider", item.provider)}`);
        console.log(`  ${formatField("model", item.model)}`);
        console.log(`  ${formatField("description", item.description)}`);
      }
      console.log("");
      console.log("Size presets:");
      for (const item of result.sizePresets) {
        console.log(`- ${item.name}`);
        console.log(`  ${formatField("imageSize", item.imageSize)}`);
        console.log(`  ${formatField("description", item.description)}`);
      }
    });

  presets
    .command("show")
    .description("Show one preset in detail")
    .requiredOption("--kind <model|size>", "Preset kind")
    .requiredOption("--name <preset-id>", "Preset name")
    .option("--json", "Print machine-readable JSON output")
    .addHelpText(
      "after",
      `
Examples:
  $ immagina presets show --kind model --name replicate-flux-schnell
  $ immagina presets show --kind size --name square --json
`,
    )
    .action((options) => {
      const result = deps.services.preset.getPresetByKindAndName({
        kind: options.kind,
        name: options.name,
      });

      if (options.json) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }

      console.log(`Preset file: ${result.sourceFilePath}`);
      console.log(`kind: ${result.kind}`);
      console.log(`name: ${result.name}`);
      console.log("value:");
      console.log(JSON.stringify(result.value, null, 2));
    });
};
