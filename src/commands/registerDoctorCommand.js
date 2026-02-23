import path from "node:path";
import { existsSync } from "node:fs";
import { mkdir, unlink, writeFile } from "node:fs/promises";

const STATUS = Object.freeze({
  PASS: "pass",
  WARN: "warn",
  FAIL: "fail",
  INFO: "info",
});

const toMajorVersion = () => {
  const [majorText] = process.versions.node.split(".");
  const major = Number(majorText);
  return Number.isInteger(major) ? major : 0;
};

const statusLabel = (status) => {
  if (status === STATUS.PASS) return "[PASS]";
  if (status === STATUS.WARN) return "[WARN]";
  if (status === STATUS.FAIL) return "[FAIL]";
  return "[INFO]";
};

const isTruthy = (value) => /^(1|true|yes|on)$/i.test(String(value || ""));

const runStoreWriteCheck = async (storePath) => {
  const folder = path.dirname(storePath);
  const probePath = path.join(folder, `.write-check-${process.pid}-${Date.now()}`);
  await mkdir(folder, { recursive: true });
  await writeFile(probePath, "ok\n", "utf8");
  await unlink(probePath);
};

export const registerDoctorCommand = ({ program, deps }) => {
  program
    .command("doctor")
    .description("Check runtime, config, and filesystem readiness for global CLI usage")
    .option("--json", "Print machine-readable JSON output")
    .action(async (options) => {
      const checks = [];
      const nodeMajor = toMajorVersion();
      if (nodeMajor >= 18) {
        checks.push({
          id: "node-version",
          status: STATUS.PASS,
          message: `Node.js ${process.versions.node} satisfies >=18`,
        });
      } else {
        checks.push({
          id: "node-version",
          status: STATUS.FAIL,
          message: `Node.js ${process.versions.node} is unsupported (requires >=18)`,
        });
      }

      const replicateToken = process.env.IMMAGINA_REPLICATE_API_TOKEN;
      if (typeof replicateToken === "string" && replicateToken.trim() !== "") {
        checks.push({
          id: "replicate-token",
          status: STATUS.PASS,
          message: "IMMAGINA_REPLICATE_API_TOKEN is set",
        });
      } else {
        checks.push({
          id: "replicate-token",
          status: STATUS.WARN,
          message: "IMMAGINA_REPLICATE_API_TOKEN is not set (replicate generation calls will fail)",
        });
      }

      const vertexApiKey = process.env.IMMAGINA_VERTEX_API_KEY;
      if (typeof vertexApiKey === "string" && vertexApiKey.trim() !== "") {
        checks.push({
          id: "vertex-api-key",
          status: STATUS.PASS,
          message: "IMMAGINA_VERTEX_API_KEY is set",
        });
      } else {
        checks.push({
          id: "vertex-api-key",
          status: STATUS.WARN,
          message: "IMMAGINA_VERTEX_API_KEY is not set (google-vertex generation calls will fail)",
        });
      }

      const geminiApiKey = process.env.IMMAGINA_GEMINI_API_KEY;
      if (typeof geminiApiKey === "string" && geminiApiKey.trim() !== "") {
        checks.push({
          id: "gemini-api-key",
          status: STATUS.PASS,
          message: "IMMAGINA_GEMINI_API_KEY is set",
        });
      } else {
        checks.push({
          id: "gemini-api-key",
          status: STATUS.WARN,
          message: "IMMAGINA_GEMINI_API_KEY is not set (google-gemini generation calls will fail)",
        });
      }

      const presetsPath = path.resolve(process.cwd(), "immagina.presets.yaml");
      checks.push({
        id: "presets-file",
        status: existsSync(presetsPath) ? STATUS.PASS : STATUS.WARN,
        message: existsSync(presetsPath)
          ? `Preset file found at ${presetsPath}`
          : `Preset file not found at ${presetsPath}`,
      });

      const provenancePath = deps.services.imageProvenance.getStorePath();
      try {
        await runStoreWriteCheck(provenancePath);
        checks.push({
          id: "provenance-store",
          status: STATUS.PASS,
          message: `Writable provenance store at ${provenancePath}`,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        checks.push({
          id: "provenance-store",
          status: STATUS.FAIL,
          message: `Cannot write provenance store at ${provenancePath}: ${message}`,
        });
      }

      checks.push({
        id: "provenance-policy",
        status: STATUS.INFO,
        message: isTruthy(process.env.IMMAGINA_DISABLE_PROVENANCE)
          ? "Provenance writes are disabled by IMMAGINA_DISABLE_PROVENANCE"
          : "Provenance writes are enabled by default",
      });

      checks.push({
        id: "provenance-retention",
        status: STATUS.INFO,
        message: `Retention cap: ${deps.services.imageProvenance.getMaxRecords()} records`,
      });

      const hasFailures = checks.some((entry) => entry.status === STATUS.FAIL);
      const result = {
        ok: !hasFailures,
        checks,
      };

      if (options.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(`Doctor result: ${result.ok ? "ok" : "failed"}`);
        for (const entry of checks) {
          console.log(`${statusLabel(entry.status)} ${entry.id}: ${entry.message}`);
        }
      }

      if (hasFailures) {
        process.exitCode = 1;
      }
    });
};
