export const registerTraceCommand = ({ program, deps }) => {
  program
    .command("trace")
    .description("Lookup generation inputs for an image file using its MD5 fingerprint")
    .argument("<file-path>", "Image file path")
    .option("--json", "Print machine-readable JSON output")
    .addHelpText(
      "after",
      `
Examples:
  $ immagina trace ./out/social/ad-001.png
  $ immagina trace ./assets/hero.png --json
`,
    )
    .action(async (filePath, options) => {
      const result = await deps.services.imageProvenance.lookupByFilePath({
        filePath,
      });

      if (!result.record) {
        throw new Error(
          `No generation metadata found for file "${result.filePath}" (md5: ${result.md5}).`,
        );
      }

      const payload = {
        filePath: result.filePath,
        md5: result.md5,
        provider: result.record.provider,
        model: result.record.model,
        imageSize: result.record.imageSize,
        prompt: result.record.prompt,
        storePath: result.storePath,
      };

      if (options.json) {
        console.log(JSON.stringify(payload, null, 2));
        return;
      }

      console.log(`File: ${payload.filePath}`);
      console.log(`MD5: ${payload.md5}`);
      console.log(`Provider: ${payload.provider}`);
      console.log(`Model: ${payload.model}`);
      console.log(`Image size: ${payload.imageSize}`);
      console.log(`Prompt: ${payload.prompt}`);
      console.log(`Provenance store: ${payload.storePath}`);
    });
};
