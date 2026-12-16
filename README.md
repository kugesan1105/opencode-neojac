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

The plugin writes nothing into your project. Skills are installed once per neojac version under
`~/.cache/opencode-neojac`. An MCP server you named `neojac` yourself is left as it is.

## Install

Requires OpenCode 2.5 or later and [neojac](https://neojac.dev) on your `PATH`.

```sh
opencode plugin add github:kugesan1105/opencode-neojac
```

Or add it to `opencode.json`, in a project or in `~/.config/opencode/`:

```json
{ "plugins": ["github:kugesan1105/opencode-neojac"] }
```

Turn it off in Settings → Extensions → Plugins, or remove it with `opencode plugin remove opencode-neojac`.

## Developing

```sh
npm install
npm run check   # type-check src/index.js against @opencode/plugin
```

To try a local checkout, list its folder in a project's `opencode.json`:
`{ "plugins": ["/path/to/opencode-neojac"] }`.
