import { Command } from "commander";
import { registerGenerateCommand } from "./registerGenerateCommand.js";
import { registerGenerateManyCommand } from "./registerGenerateManyCommand.js";

export const createProgram = ({ version, deps }) => {
  const program = new Command();

  program
    .name("imagine")
    .description("Unified CLI for AI image generation")
    .version(version);

  registerGenerateCommand({ program, deps });
  registerGenerateManyCommand({ program, deps });

  return program;
};
