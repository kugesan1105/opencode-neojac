// @ts-check
import { Plugin } from "@opencode/plugin";
import { readFile, readdir, rename, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { initialStatus, installNeojac } from "./install.js";
import { ARCHWIRE, AppRunner, exists, findNeojac, readApps, readArchitecture, run } from "./neojac.js";
import { Neojac } from "./rpc.js";

const SERVER = "neojac";

const PROJECT_GUIDANCE = `## neojac project

This folder is a neojac project: Jac code laid out in layers that \`archwire.jac\` declares, built and checked by the \`neojac\` toolchain. Jac and neojac are newer than your training, so do not rely on memory or the web for them. The \`neojac\` MCP tools answer about this project: \`docs\` (the language and toolchain documentation), \`architecture\`, \`find\`, \`changes\`, \`check\` and \`symbols\`. The neojac skills hold step-by-step playbooks; \`writing-jac\` is the one to start from.
1. Before writing or explaining Jac or neojac, look it up with \`docs\`.
2. Before adding or moving code, read \`architecture\` or \`find\` to see which layer and module it belongs in, and keep to the wiring \`archwire.jac\` allows.
3. Before you finish a change, run \`check\` and fix what it reports.`;

const INSTALLED_GUIDANCE = `## neojac

neojac, the toolchain for the Jac programming language, is installed on this machine. Jac and neojac are newer than your training, so when the user asks about either or wants something built with them, look it up with the \`neojac\` MCP tool \`docs\` instead of memory or the web. A new Jac project starts with \`neojac create\`; the \`starting-a-project\` skill gives the steps.`;

const MISSING_GUIDANCE = `## neojac

The opencode-neojac plugin is on, but neojac, the toolchain for the Jac programming language, is not installed on this machine. If the user asks about Jac or neojac or wants something built with them, tell them neojac is not installed yet and offer to install it. With their yes, run \`curl -fsSL https://github.com/jaseci-labs/neojac/releases/latest/download/install.sh | bash\` (Linux, macOS or WSL), or point Windows users to https://neojac.dev. The Install button in the Architecture tab of the OpenCode desktop app does the same.`;

// One install per server, whichever project's panel asked for it.
/** @type {import("./install.js").InstallStatus} */
let install = initialStatus();
/** @type {Promise<{ path: string, version: string }> | undefined} */
let installing;
/** @type {Set<(path: string) => void>} */
const onInstalled = new Set();
/** @type {Set<() => void>} */
const onInstallChange = new Set();
const setInstall = (/** @type {import("./install.js").InstallStatus} */ next) => {
  install = next;
  for (const listener of onInstallChange) listener();
};

function startInstall() {
  installing ??= installNeojac((received, total) => setInstall({ state: "installing", received, total })).then(
    (installed) => {
      setInstall({ state: "installed", version: installed.version });
      for (const listener of onInstalled) listener(installed.path);
      return installed;
    },
    (error) => {
      installing = undefined;
      setInstall({ state: "failed", message: error instanceof Error ? error.message : String(error) });
      throw error;
    },
  );
  if (install.state === "idle" || install.state === "failed") setInstall({ state: "installing", received: 0, total: 0 });
  installing.catch(() => {});
}

/** @param {string} neojac */
async function neojacVersion(neojac) {
  const { stdout } = await run(neojac, ["--version"]);
  return stdout.trim().split(/\s+/)[1] ?? "unknown";
}

/**
 * neojac's skills, installed once per neojac version into a cache folder, so the
 * user's project gets no files and a neojac upgrade brings its new playbooks.
 * @param {string} neojac
 */
async function installedSkills(neojac) {
  const cache = process.env.XDG_CACHE_HOME || join(homedir(), ".cache");
  const dir = join(cache, "opencode-neojac", await neojacVersion(neojac), "skills");
  if (!(await exists(dir))) {
    const staging = `${dir}.${process.pid}`;
    await rm(staging, { recursive: true, force: true });
    const installed = await run(neojac, ["skills", "install", "--to", staging]);
    if (installed.code !== 0) throw new Error(installed.stderr);
    await rename(staging, dir).catch(() => rm(staging, { recursive: true, force: true }));
  }
  const skills = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const path = join(dir, entry.name, "SKILL.md");
    const content = await readFile(path, "utf8").catch(() => undefined);
    if (content === undefined) continue;
    const front = /^---\n([\s\S]*?)\n---/.exec(content)?.[1] ?? "";
    const field = (/** @type {string} */ key) =>
      new RegExp(`^${key}:\\s*(.+)$`, "m").exec(front)?.[1]?.trim();
    const name = field("name") ?? entry.name;
    skills.push({ id: name, name, description: field("description"), path, content });
  }
  return skills;
}

export default Plugin.define({
  id: "neojac",
  async setup(ctx) {
    let neojac = await findNeojac();
    /** @type {any[]} */
    let skills = neojac ? await installedSkills(neojac).catch(() => []) : [];
    const directory = ctx.location.directory;

    // The panels ask through here even where neojac is missing, so they can offer to install it.
    /** @type {{ events: { emit: (...args: any[]) => Promise<void> } } | undefined} */
    let rpc;
    const runner = new AppRunner(neojac, directory, (runs) => {
      void rpc?.events.emit("runs", { directory, runs }).catch(() => {});
    });
    rpc = await ctx.rpc.register(Neojac, /** @type {any} */ ({
      neojac: async () => (neojac ? { state: "installed" } : install),
      install: async () => (neojac ? { state: "installed" } : (startInstall(), install)),
      architecture: () => readArchitecture(neojac, directory),
      apps: () => readApps(neojac, directory),
      runs: async () => ({ runs: runner.list() }),
      start: async (/** @type {{ app: string }} */ input) => runner.start(input.app),
      stop: async (/** @type {{ app: string }} */ input) => (runner.stop(input.app), {}),
      call: (/** @type {{ app: string, path: string, body: string, token?: string }} */ input) =>
        runner.call(input.app, input.path, input.body, input.token),
    }));

    const emitInstall = () => void rpc?.events.emit("install", install).catch(() => {});
    // Once neojac is in place the agent gets its tools and skills without a restart.
    const installed = async (/** @type {string} */ path) => {
      neojac = path;
      runner.neojac = path;
      skills = await installedSkills(path).catch(() => []);
      await ctx.mcp.reload().catch(() => {});
      await ctx.skill.reload().catch(() => {});
    };
    onInstallChange.add(emitInstall);
    if (!neojac) onInstalled.add(installed);

    // A server the user configured under the same name wins.
    await ctx.mcp.transform((mcp) => {
      if (!neojac || mcp.get(SERVER)) return;
      mcp.set(
        SERVER,
        /** @type {any} */ ({ type: "local", command: [neojac, "mcp", "--project", directory] }),
      );
    });
    await ctx.skill.transform((editor) => {
      for (const skill of skills) if (!editor.get(skill.id)) editor.add(skill);
    });

    // Checked per request, so a project created mid-session gets the project guidance.
    await ctx.session.hook("context", async (input) => {
      const isProject = neojac !== undefined && (await exists(join(directory, ARCHWIRE)));
      const text = !neojac ? MISSING_GUIDANCE : isProject ? PROJECT_GUIDANCE : INSTALLED_GUIDANCE;
      input.system.push({ type: "text", text });
    });
    return () => {
      runner.dispose();
      onInstallChange.delete(emitInstall);
      onInstalled.delete(installed);
    };
  },
});
