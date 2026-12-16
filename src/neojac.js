// @ts-check
import { execFile, spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

export const ARCHWIRE = "archwire.jac";
// What neojac prints for a wiring error is a few lines per error; this keeps a broken project readable.
const DIAGNOSTICS_MAX_LENGTH = 4_000;
const OUTPUT_MAX_BYTES = 4 * 1024 * 1024;
const ECOSYSTEM_PREFIX = "ecosystem:";
const MODULE_PREFIX = "module:";
const APP_PREFIX = "app:";
// neojac compares with where the branch left the main branch. A project with no main branch has
// to name a revision, and one with no commit has nothing to compare with at all.
const COMPARISONS = [["--diff"], ["--diff", "--base", "HEAD"], []];
// A response is shown for reading, not kept; this keeps a large one from flooding the panel.
const CALL_RESPONSE_MAX_BYTES = 256 * 1024;
const CALL_TIMEOUT_MS = 30_000;
const LOG_MAX_LINES = 200;

/** @param {string} path */
export const exists = (path, mode = constants.F_OK) =>
  access(path, mode).then(
    () => true,
    () => false,
  );

/** The `neojac` executable on PATH, or undefined when neojac is not installed. */
export async function findNeojac() {
  const names = process.platform === "win32" ? ["neojac.exe", "neojac.cmd"] : ["neojac"];
  // Apps that start the server without a login shell may leave the installer's ~/.local/bin off PATH.
  const dirs = [...(process.env.PATH ?? "").split(delimiter), join(homedir(), ".local", "bin")];
  for (const dir of dirs) {
    for (const name of names) {
      const path = join(dir, name);
      if (dir && (await exists(path, constants.X_OK))) return path;
    }
  }
  return undefined;
}

/**
 * Runs a program to completion. A non-zero exit is a result, not an error.
 * @param {string} file
 * @param {readonly string[]} args
 * @param {string} [cwd]
 * @returns {Promise<{ code: number, stdout: string, stderr: string }>}
 */
export function run(file, args, cwd) {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { cwd, timeout: 20_000, maxBuffer: OUTPUT_MAX_BYTES },
      (error, stdout, stderr) => {
        if (error && typeof error.code !== "number") return reject(error);
        resolve({ code: error ? Number(error.code) : 0, stdout, stderr });
      },
    );
  });
}

/** @param {string} json */
const parse = (json) => {
  try {
    return JSON.parse(json);
  } catch {
    return undefined;
  }
};

/** @param {string | undefined} change */
const changeOf = (change) => {
  if (change === "added" || change === "changed") return change;
  return change === "removed" || change === "gone" ? "removed" : "none";
};

// neojac writes a module's line counts only inside its mark, as in "~ +12 −3" (a real minus sign).
/** @param {string | undefined} mark */
const linesOf = (mark) => {
  const counts = /\+(\d+) [−-](\d+)/.exec(mark ?? "");
  return {
    linesAdded: counts === null ? 0 : Number(counts[1]),
    linesRemoved: counts === null ? 0 : Number(counts[2]),
  };
};

/** @param {string} id @param {string} name */
const untouchedPart = (id, name) => ({
  id,
  name,
  doc: "",
  file: "",
  change: "none",
  linesAdded: 0,
  linesRemoved: 0,
});

/**
 * Joins neojac's overview, which knows the groups and the connections, with its picture of each
 * group, which is the only place a part's file and its changes are written.
 * @param {any} overview
 * @param {Map<string, any>} groupPictures
 */
export function toArchitecture(overview, groupPictures) {
  /** @param {any} box */
  const partOf = (box) => ({
    id: box.id,
    name: box.name,
    doc: box.doc ?? "",
    file: box.file ?? "",
    change: changeOf(box.change),
    ...linesOf(box.mark),
  });
  const groups = overview.boxes.flatMap((/** @type {any} */ box) => {
    if (box.outside) {
      // neojac also lists a layer the change removed; it is no package, and it holds nothing.
      if (!box.id.startsWith(ECOSYSTEM_PREFIX)) return [];
      const ecosystem = box.id.slice(ECOSYSTEM_PREFIX.length);
      return {
        name: box.name,
        doc: "",
        outside: true,
        parts: box.members.map((/** @type {string} */ member) =>
          untouchedPart(`package:${ecosystem}:${member}`, member),
        ),
      };
    }
    // A module that stands outside every layer is a box of its own, holding only itself.
    if (box.id.startsWith(MODULE_PREFIX)) {
      return { name: box.name, doc: box.doc ?? "", outside: false, parts: [partOf(box)] };
    }
    const inside = groupPictures.get(box.id)?.boxes.filter((/** @type {any} */ part) => !part.outside);
    return {
      name: box.name,
      doc: box.doc ?? "",
      outside: false,
      parts:
        inside === undefined
          ? box.members.map((/** @type {string} */ member) =>
              untouchedPart(`${MODULE_PREFIX}${member}`, member),
            )
          : inside.flatMap((/** @type {any} */ part) =>
              part.id.startsWith(MODULE_PREFIX)
                ? [partOf(part)]
                : // A layer inside the layer: its modules are still the group's, drawn flat.
                  part.members.map((/** @type {string} */ member) =>
                    untouchedPart(`${MODULE_PREFIX}${member}`, member),
                  ),
            ),
    };
  });

  /** @type {Map<string, { from: string, to: string, names: Set<string> }>} */
  const namesByLink = new Map();
  for (const arrow of overview.arrows) {
    for (const flow of arrow.flows) {
      const key = `${flow.from}\u0000${flow.to}`;
      const link = namesByLink.get(key) ?? { from: flow.from, to: flow.to, names: new Set() };
      for (const name of flow.names) link.names.add(name);
      namesByLink.set(key, link);
    }
  }

  return {
    title: overview.title,
    comparedWith: overview.since ?? null,
    groups,
    links: [...namesByLink.values()].map((link) => ({ ...link, names: [...link.names] })),
  };
}

/**
 * A neojac project's architecture and what changed in it.
 * @param {string | undefined} neojac
 * @param {string} directory
 */
export async function readArchitecture(neojac, directory) {
  if (neojac === undefined) return { state: "neojac_not_found" };
  if (!(await exists(join(directory, ARCHWIRE)))) return { state: "no_archwire" };
  /** @param {readonly string[]} args */
  const draw = async (args) => {
    const output = await run(neojac, ["arch", ...args, "--json"], directory);
    const picture = output.code === 0 ? parse(output.stdout) : undefined;
    return picture === undefined ? { drawn: false, diagnostics: output.stderr } : { drawn: true, picture };
  };
  let diagnostics = "";
  for (const comparison of COMPARISONS) {
    const overview = await draw(comparison);
    if (!overview.drawn) {
      diagnostics = overview.diagnostics ?? "";
      continue;
    }
    const ownGroups = overview.picture.boxes.filter(
      (/** @type {any} */ box) => !box.outside && !box.id.startsWith(MODULE_PREFIX),
    );
    const pictures = await Promise.all(
      ownGroups.map(async (/** @type {any} */ group) => {
        const drawn = await draw([group.name, ...comparison]);
        return drawn.drawn ? /** @type {const} */ ([group.id, drawn.picture]) : undefined;
      }),
    );
    return {
      state: "ready",
      architecture: toArchitecture(
        overview.picture,
        new Map(pictures.filter((entry) => entry !== undefined)),
      ),
    };
  }
  // neojac draws nothing for a project whose wiring has errors: it prints them and exits 1.
  return { state: "wiring_errors", diagnostics: diagnostics.trim().slice(0, DIAGNOSTICS_MAX_LENGTH) };
}

/** @param {string} path */
const readBuildFile = async (path) => {
  const info = await stat(path).catch(() => undefined);
  if (info === undefined || info.size > OUTPUT_MAX_BYTES) return undefined;
  return parse(await readFile(path, "utf8"));
};

/**
 * The project's apps, with the calls their last build wrote.
 * @param {string | undefined} neojac
 * @param {string} directory
 */
export async function readApps(neojac, directory) {
  if (neojac === undefined) return { state: "neojac_not_found" };
  if (!(await exists(join(directory, ARCHWIRE)))) return { state: "no_archwire" };
  const output = await run(neojac, ["arch", "--view", "spaces", "--json"], directory);
  if (output.code !== 0) {
    return {
      state: "wiring_errors",
      diagnostics: output.stderr.trim().slice(0, DIAGNOSTICS_MAX_LENGTH),
    };
  }
  const spaces = parse(output.stdout);
  const boxes = Array.isArray(spaces?.boxes) ? spaces.boxes : [];
  const apps = await Promise.all(
    boxes
      .filter((/** @type {any} */ box) => box.kind === "app" && box.id.startsWith(APP_PREFIX))
      .map(async (/** @type {any} */ box) => {
        const name = box.id.slice(APP_PREFIX.length);
        const built = await readBuildFile(join(directory, ".jac", "build", name, "calls.json"));
        return {
          name,
          spaces: box.members,
          calls: Array.isArray(built?.calls) ? built.calls.map(callOf) : null,
        };
      }),
  );
  return { state: "ready", apps };
}

/** @param {any} call */
const callOf = (call) => ({
  space: call.space,
  module: call.module,
  name: call.name,
  kind: call.kind ?? "function",
  access: call.access ?? "",
  by: call.by ?? "http",
  path: call.path ?? "",
  takes: (call.takes ?? []).map((/** @type {any} */ take) => ({
    name: take.name,
    type: take.type ?? "",
    required: take.required ?? false,
  })),
  gives: call.gives?.type ?? "",
  file: call.file ?? "",
  line: call.line ?? 0,
});

/**
 * neojac reads where an app listens from JAC_<APP>_LISTEN; port 0 lets it take any free port.
 * @param {string} app
 */
export const listenVariable = (app) => `JAC_${app.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_LISTEN`;

/**
 * @typedef {{ app: string, status: "starting" | "running" | "stopped", url: string | null, log: string[] }} AppRun
 */

/**
 * The apps this server runs for one project. A run outlives the panel that started it, so the
 * user can close the panel and find the app still running.
 */
export class AppRunner {
  /** @type {Map<string, { run: AppRun, child: import("node:child_process").ChildProcess }>} */
  #runs = new Map();

  /**
   * @param {string | undefined} neojac
   * @param {string} directory
   * @param {(runs: AppRun[]) => void} onChange
   */
  constructor(neojac, directory, onChange) {
    this.neojac = neojac;
    this.directory = directory;
    this.onChange = onChange;
  }

  list() {
    return [...this.#runs.values()].map((entry) => entry.run);
  }

  #changed() {
    this.onChange(this.list());
  }

  /** @param {string} app */
  start(app) {
    const current = this.#runs.get(app);
    if (current && current.run.status !== "stopped") return current.run;
    if (this.neojac === undefined) throw new Error("neojac is not installed");
    const child = spawn(this.neojac, ["run", app], {
      cwd: this.directory,
      env: { ...process.env, [listenVariable(app)]: "127.0.0.1:0" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    /** @type {AppRun} */
    const run = { app, status: "starting", url: null, log: [] };
    this.#runs.set(app, { run, child });
    /** @param {Buffer} chunk */
    const read = (chunk) => {
      for (const line of chunk.toString("utf8").split(/\r?\n/)) {
        if (line === "") continue;
        run.log.push(line);
        if (run.log.length > LOG_MAX_LINES) run.log.splice(0, run.log.length - LOG_MAX_LINES);
        const url = /listening on (https?:\/\/\S+)/.exec(line)?.[1];
        if (url !== undefined && run.url === null) {
          run.url = url.replace(/\/$/, "");
          run.status = "running";
        }
      }
      this.#changed();
    };
    child.stdout?.on("data", read);
    child.stderr?.on("data", read);
    child.on("error", (error) => {
      run.log.push(String(error));
      run.status = "stopped";
      this.#changed();
    });
    child.on("exit", (code, signal) => {
      run.log.push(`(neojac run ended: ${signal ?? `status ${code}`})`);
      run.status = "stopped";
      run.url = null;
      this.#changed();
    });
    this.#changed();
    return run;
  }

  /** @param {string} app */
  stop(app) {
    const entry = this.#runs.get(app);
    if (entry && entry.run.status !== "stopped") entry.child.kill();
  }

  dispose() {
    for (const app of this.#runs.keys()) this.stop(app);
  }

  /**
   * Calls one endpoint of an app this runner started. Only those apps' own addresses are reached,
   * so a call cannot be aimed at anything else on the machine.
   * @param {string} app
   * @param {string} path
   * @param {string} body
   * @param {string} [token]
   */
  async call(app, path, body, token) {
    const url = this.#runs.get(app)?.run.url;
    if (!url) throw new Error(`${app} is not running`);
    const target = new URL(path, url);
    if (!path.startsWith("/") || target.origin !== new URL(url).origin) {
      throw new Error("The call's path must stay on the app's address");
    }
    const started = Date.now();
    const response = await fetch(target, {
      method: "POST",
      redirect: "manual",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body,
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    });
    const text = await response.text();
    return {
      status: response.status,
      durationMs: Date.now() - started,
      body: text.slice(0, CALL_RESPONSE_MAX_BYTES),
      truncated: text.length > CALL_RESPONSE_MAX_BYTES,
    };
  }
}
