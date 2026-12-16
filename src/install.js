// @ts-check
// Installs neojac the way its own install.sh does: the release's one file, checked against
// its checksum, at ~/.local/bin/neojac (or NEOJAC_BIN_DIR), following the releases from then on.
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import { run } from "./neojac.js";

const RELEASES = "https://github.com/jaseci-labs/neojac/releases";
export const WINDOWS_SETUP = "https://neojac.dev/download/windows-x86_64";

/**
 * @typedef {{ state: "idle" }
 *   | { state: "installing", received: number, total: number }
 *   | { state: "installed", version: string }
 *   | { state: "failed", message: string }
 *   | { state: "unsupported", message: string, setup?: string }} InstallStatus
 */

/** The release's name for this machine, as install.sh picks it. */
function releasePlatform() {
  const arch = process.arch === "x64" ? "x86_64" : process.arch === "arm64" ? "aarch64" : undefined;
  if (process.platform === "linux" && arch) return `linux-${arch}`;
  if (process.platform === "darwin" && arch === "aarch64") return "macos-aarch64";
  return undefined;
}

/** @returns {InstallStatus} */
export function initialStatus() {
  if (releasePlatform() !== undefined) return { state: "idle" };
  if (process.platform === "win32") {
    return { state: "unsupported", message: "Install neojac for Windows with its setup program.", setup: WINDOWS_SETUP };
  }
  return { state: "unsupported", message: `neojac has no release for ${process.platform} ${process.arch}.` };
}

/** @param {string} url */
async function text(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return (await response.text()).trim();
}

/**
 * Downloads, verifies and puts neojac in place, and returns where it is.
 * @param {(received: number, total: number) => void} onProgress
 */
export async function installNeojac(onProgress) {
  const platform = releasePlatform();
  if (platform === undefined) throw new Error("neojac has no release for this machine.");
  const version = (await text(`${RELEASES}/latest/download/neojac-version.txt`)).replace(/^v/, "");
  const url = `${RELEASES}/download/v${version}/neojac-${version}-${platform}.gz`;
  const expected = (await text(`${url}.sha256`)).split(/\s+/)[0];

  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Downloading neojac ${version} failed: ${response.status}`);
  const total = Number(response.headers.get("content-length") ?? 0);
  const dir = process.env.NEOJAC_BIN_DIR || join(homedir(), ".local", "bin");
  const target = join(dir, "neojac");
  // Written beside where it goes and renamed there only once verified, as install.sh does.
  const fresh = join(dir, `.neojac.${process.pid}`);
  await mkdir(dir, { recursive: true });

  const hash = createHash("sha256");
  let received = 0;
  let reported = 0;
  const count = new Transform({
    transform(chunk, _encoding, done) {
      hash.update(chunk);
      received += chunk.length;
      if (received - reported >= 2 * 1024 * 1024 || received === total) {
        reported = received;
        onProgress(received, total);
      }
      done(null, chunk);
    },
  });
  try {
    await pipeline(
      Readable.fromWeb(/** @type {any} */ (response.body)),
      count,
      createGunzip(),
      createWriteStream(fresh, { mode: 0o755 }),
    );
    if (hash.digest("hex") !== expected) throw new Error("The download did not match its checksum.");
    await rename(fresh, target);
  } catch (error) {
    await rm(fresh, { force: true });
    throw error;
  }

  const check = await run(target, ["--version"]);
  if (check.code !== 0) throw new Error(`neojac was put at ${target} but does not run here: ${check.stderr}`);
  await run(target, ["update", "on"]).catch(() => undefined);
  return { path: target, version };
}
