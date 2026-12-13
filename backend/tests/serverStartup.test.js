import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const backendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repositoryRoot = path.resolve(backendDirectory, "..");

for (const [launchDirectory, cwd, entrypoint] of [
  ["backend directory", backendDirectory, "server.js"],
  ["repository root", repositoryRoot, "backend/server.js"],
]) {
  test(`server startup module loads from the ${launchDirectory}`, () => {
    const result = spawnSync(process.execPath, [entrypoint], {
      cwd,
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: "test",
      },
      timeout: 15_000,
    });

    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.equal(result.error, undefined, result.error?.message);
  });
}
