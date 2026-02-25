#!/usr/bin/env node

import { fileURLToPath } from "node:url";
import { readFileSync, realpathSync } from "node:fs";
import { createProgram } from "./commands/createProgram.js";
import { createDeps } from "./deps/createDeps.js";

const readVersion = () => {
  const packageJsonPath = new URL("../package.json", import.meta.url);
  const content = readFileSync(packageJsonPath, "utf8");
  const packageJson = JSON.parse(content);
  return packageJson.version || "0.0.0";
};

const wantsJsonErrorOutput = (argv) =>
  Array.isArray(argv) && argv.some((token) => token === "--json");

export const run = async ({
  argv = process.argv,
  cwd = process.cwd(),
  env = process.env,
  fetchImpl = globalThis.fetch,
  exit = (code) => process.exit(code),
  logError = (message) => console.error(message),
} = {}) => {
  try {
    const version = readVersion();
    const deps = createDeps({ cwd, env, fetchImpl });
    const program = createProgram({ version, deps });
    await program.parseAsync(argv);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (wantsJsonErrorOutput(argv)) {
      const payload = {
        ok: false,
        error: {
          message,
          name: error instanceof Error ? error.name : "Error",
        },
      };
      logError(JSON.stringify(payload, null, 2));
    } else {
      logError(message);
    }
    exit(1);
  }
};

const isDirectExecution = () => {
  const argvPath = process.argv[1];
  if (typeof argvPath !== "string" || argvPath.trim() === "") {
    return false;
  }

  const modulePath = fileURLToPath(import.meta.url);
  try {
    return realpathSync(argvPath) === realpathSync(modulePath);
  } catch {
    return argvPath === modulePath;
  }
};

if (isDirectExecution()) {
  run();
}
