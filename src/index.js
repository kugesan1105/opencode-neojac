// @ts-check
import { Plugin } from "@opencode/plugin";
import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { access, readFile, readdir, rename, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

const SERVER = "neojac";
const ARCHWIRE = "archwire.jac";

const PROJECT_GUIDANCE = `## neojac project

This folder is a neojac project: Jac code laid out in layers that \`archwire.jac\` declares, built and checked by the \`neojac\` toolchain. Jac and neojac are newer than your training, so do not rely on memory or the web for them. The \`neojac\` MCP tools answer about this project: \`docs\` (the language and toolchain documentation), \`architecture\`, \`find\`, \`changes\`, \`check\` and \`symbols\`. The neojac skills hold step-by-step playbooks; \`writing-jac\` is the one to start from.
1. Before writing or explaining Jac or neojac, look it up with \`docs\`.
2. Before adding or moving code, read \`architecture\` or \`find\` to see which layer and module it belongs in, and keep to the wiring \`archwire.jac\` allows.
3. Before you finish a change, run \`check\` and fix what it reports.`;

const INSTALLED_GUIDANCE = `## neojac

neojac, the toolchain for the Jac programming language, is installed on this machine. Jac and neojac are newer than your training, so when the user asks about either or wants something built with them, look it up with the \`neojac\` MCP tool \`docs\` instead of memory or the web. A new Jac project starts with \`neojac create\`; the \`starting-a-project\` skill gives the steps.`;

/** @param {string} path */
const exists = (path, mode = constants.F_OK) =>
  access(path, mode).then(
    () => true,
    () => false,
  );

/** The `neojac` executable on PATH, or undefined when neojac is not installed. */
async function findNeojac() {
  const names = process.platform === "win32" ? ["neojac.exe", "neojac.cmd"] : ["neojac"];
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    for (const name of names) {
      const path = join(dir, name);
      if (dir && (await exists(path, constants.X_OK))) return path;
    }
  }
  return undefined;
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
    await run(neojac, ["skills", "install", "--to", staging]);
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
    const neojac = await findNeojac();
    if (neojac === undefined) return;
    const directory = ctx.location.directory;

    // A server the user configured under the same name wins.
    await ctx.mcp.transform((mcp) => {
      if (mcp.get(SERVER)) return;
      mcp.set(
        SERVER,
        /** @type {any} */ ({ type: "local", command: [neojac, "mcp", "--project", directory] }),
      );
    });

    const skills = await installedSkills(neojac).catch(() => []);
    if (skills.length > 0) {
      await ctx.skill.transform((editor) => {
        for (const skill of skills) if (!editor.get(skill.id)) editor.add(/** @type {any} */ (skill));
      });
    }

    // Checked per request, so a project created mid-session gets the project guidance.
    await ctx.session.hook("context", async (input) => {
      const isProject = await exists(join(directory, ARCHWIRE));
      input.system.push({ type: "text", text: isProject ? PROJECT_GUIDANCE : INSTALLED_GUIDANCE });
    });
  },
});
