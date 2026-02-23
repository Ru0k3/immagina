import { Command } from "commander";
import { registerCompletionCommand } from "./registerCompletionCommand.js";
import { registerDoctorCommand } from "./registerDoctorCommand.js";
import { registerGenerateCommand } from "./registerGenerateCommand.js";
import { registerGenerateManyCommand } from "./registerGenerateManyCommand.js";
import { registerPresetsCommand } from "./registerPresetsCommand.js";
import { registerTraceCommand } from "./registerTraceCommand.js";

export const createProgram = ({ version, deps }) => {
  const program = new Command();

  program
    .name("immagina")
    .description("Unified CLI for AI image generation")
    .version(version);

  registerGenerateCommand({ program, deps });
  registerGenerateManyCommand({ program, deps });
  registerPresetsCommand({ program, deps });
  registerTraceCommand({ program, deps });
  registerDoctorCommand({ program, deps });
  registerCompletionCommand({ program, deps });

  return program;
};
