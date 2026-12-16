# opencode-neojac

neojac for [OpenCode](https://opencode.ai). Jac and neojac are newer than any model's training, so without help an
agent guesses at them. With this plugin, wherever `neojac` is installed, OpenCode's agents get:

- **neojac's MCP tools**: `docs`, `architecture`, `find`, `changes`, `check` and `symbols`, answering about the
  project OpenCode is open in (`neojac mcp --project <folder>`).
- **neojac's skills**: the playbooks `neojac skills` lists (`writing-jac`, `building-an-app`, `resolving-diagnostics`
  and the rest), loaded by the agent when a task needs one.
- **Guidance**: in a folder with an `archwire.jac`, the agent is told it is in a neojac project and to look things
  up, respect the architecture, and run `check` before it finishes. Elsewhere it is told neojac is installed and
  how to start a project.

In the OpenCode desktop app the plugin also adds two side panel tabs:

- **Architecture**: the project's layers as a diagram, with the files in each and what each layer uses. Files
  changed since the main branch are marked with their line counts; click a file to open it.
- **App**: the apps `archwire.jac` declares. Run one (`neojac run` on a free port), read its log, and call its
  endpoints with a form per call. Calls only go to the app's own address. Add a session token for signed-in calls.

The plugin writes nothing into your project. Skills are installed once per neojac version under
`~/.cache/opencode-neojac`. An MCP server you named `neojac` yourself is left as it is.

## Install

Requires OpenCode 2.5 or later.

```sh
opencode plugin add github:kugesan1105/opencode-neojac
```

Or add it to `opencode.json`, in a project or in `~/.config/opencode/`:

```json
{ "plugins": ["github:kugesan1105/opencode-neojac"] }
```

Without [neojac](https://neojac.dev), the Architecture and App tabs offer to install it: one click downloads the
latest release from GitHub, checks it against its checksum and puts it at `~/.local/bin/neojac`, as neojac's own
installer does. The agent gets neojac's tools as soon as it is in place. This works on Linux, macOS and WSL; on
Windows the tabs link to neojac's setup program. In the terminal, the agent knows neojac is missing and can run the
installer for you.

The panels are drawn by the desktop app, so the app's own server must load the plugin: put it in the global config
on the machine the app runs on. When the app connects to another server (WSL, SSH or a remote one), that server
needs the plugin too, in its project or global config; the panels ask it for the project's data.

Turn it off in Settings → Extensions → Plugins, or remove it with `opencode plugin remove opencode-neojac`.

## Developing

```sh
npm install
npm run check   # type-check against @opencode/plugin
npm run bundle  # build the panels into dist/gui-experimental.cjs (npm run bundle:watch rebuilds on save)
```

`dist/` is committed: OpenCode installs the plugin from git without building it. The script is `bundle`, not
`build`, on purpose: a `build` script makes npm rebuild the package on a git install, which fails inside
OpenCode. The server half is
`src/index.js` with `src/neojac.js`; the panels are `src/gui.tsx` and `src/gui/`, and they reach the server
through the RPC contract in `src/rpc.js`. After a rebuild, restart the app's servers and reload the window
(Ctrl+R) to see the change.

To try a local checkout, list its folder in a project's `opencode.json`:
`{ "plugins": ["/path/to/opencode-neojac"] }`.
