import { usePlugin, type MountedSession, type PanelProps } from "@opencode/plugin/gui";
import { createMemo, createResource, createSignal, For, Match, Show, Switch } from "solid-js";

import { Neojac } from "../rpc.js";
import {
  DOC_LINE_HEIGHT,
  FILE_ROW_HEIGHT,
  HEADER_HEIGHT,
  layoutArchitectureDiagram,
  type DiagramBox,
  type DiagramFile,
} from "./diagram";
import { buildArchitectureReview, type Architecture, type ArchitectureReview, type Part } from "./model";
import { STYLES } from "./styles";

type ArchitectureResult =
  | { readonly state: "ready"; readonly architecture: Architecture }
  | { readonly state: "no_archwire" | "neojac_not_found" }
  | { readonly state: "wiring_errors"; readonly diagnostics: string };

const CHARACTER_WIDTH = 7.3;
const fit = (text: string, width: number) => {
  const room = Math.max(4, Math.floor(width / CHARACTER_WIDTH));
  return text.length <= room ? text : `${text.slice(0, room - 1)}…`;
};
const labelOf = (part: Part) => (part.file === "" ? part.name : part.file);
const FILE_GLYPH = "M2.5 1h4L9.5 4v7h-7z M6.5 1v3h3";

export const neojacClient = (session: MountedSession) => session.server.client.rpc(Neojac);
export const at = (session: MountedSession) => ({ location: { directory: session.directory } });

/** Why a panel cannot ask the session's server, in words the user can act on. */
export function unreachable(error: unknown): string {
  const type = (error as { type?: string } | undefined)?.type;
  if (type === "rpc.method_not_found" || type === "rpc.unavailable") {
    return "This server does not run the opencode-neojac plugin. Add it to the project's opencode.json.";
  }
  return error instanceof Error ? error.message : String(error);
}

export function ArchitecturePanel(props: PanelProps) {
  const ctx = usePlugin();
  const [result, { refetch }] = createResource(
    () => props.session,
    (session) => neojacClient(session).architecture({}, at(session)) as Promise<ArchitectureResult>,
  );
  const open = (part: Part) => {
    if (part.file !== "") ctx.links.open({ href: part.file, session: props.session, exact: true });
  };

  return (
    <div class="nj">
      <style>{STYLES}</style>
      <Switch>
        <Match when={result.error}>
          <p class="nj-empty">{unreachable(result.error)}</p>
        </Match>
        <Match when={result.loading && result() === undefined}>
          <p class="nj-empty">Reading the architecture…</p>
        </Match>
        <Match when={result()}>
          {(current) => (
            <Switch>
              <Match when={current().state === "no_archwire"}>
                <p class="nj-empty">
                  This folder is not a neojac project: it has no <span class="nj-mono">archwire.jac</span>.
                </p>
              </Match>
              <Match when={current().state === "neojac_not_found"}>
                <p class="nj-empty">neojac is not installed on the machine that runs this session.</p>
              </Match>
              <Match when={current().state === "wiring_errors" && current()}>
                {(broken) => (
                  <>
                    <Header title="The wiring has errors" onRefresh={refetch} />
                    <p class="nj-muted">neojac draws nothing until these are fixed:</p>
                    <div class="nj-card">
                      <pre class="nj-pre">{(broken() as { diagnostics: string }).diagnostics}</pre>
                    </div>
                  </>
                )}
              </Match>
              <Match when={current().state === "ready" && current()}>
                {(ready) => (
                  <Review
                    review={buildArchitectureReview((ready() as { architecture: Architecture }).architecture)}
                    onRefresh={refetch}
                    onOpen={open}
                  />
                )}
              </Match>
            </Switch>
          )}
        </Match>
      </Switch>
    </div>
  );
}

function Header(props: { readonly title: string; readonly onRefresh: () => void; readonly children?: unknown }) {
  const ctx = usePlugin();
  return (
    <div class="nj-head">
      <span class="nj-title">{props.title}</span>
      {props.children as never}
      <ctx.ui.IconButton icon="refresh" label="Refresh" onClick={() => props.onRefresh()} />
    </div>
  );
}

function Review(props: {
  readonly review: ArchitectureReview;
  readonly onRefresh: () => void;
  readonly onOpen: (part: Part) => void;
}) {
  const layout = createMemo(() => layoutArchitectureDiagram(props.review));
  return (
    <>
      <Header title={props.review.title} onRefresh={props.onRefresh}>
        <Show when={props.review.changed.length > 0}>
          <span class="nj-mono">
            <span class="nj-add">+{props.review.linesAdded}</span>{" "}
            <span class="nj-del">−{props.review.linesRemoved}</span>
          </span>
        </Show>
      </Header>
      <Show
        when={props.review.changed.length > 0}
        fallback={
          <p class="nj-muted">
            {props.review.comparedWith === null
              ? "Nothing to compare with yet: the project has no commits."
              : `No changes since ${props.review.comparedWith}.`}
          </p>
        }
      >
        <div class="nj-section">Changed since {props.review.comparedWith ?? "the last commit"}</div>
        <div class="nj-card" style={{ padding: "4px" }}>
          <For each={props.review.changed}>
            {(entry) => (
              <div class="nj-row" onClick={() => props.onOpen(entry.part)} title={entry.part.doc}>
                <span class="nj-mono nj-grow">{labelOf(entry.part)}</span>
                <span class="nj-faint">{entry.groupName}</span>
                <span class="nj-mono">
                  <span class="nj-add">+{entry.part.linesAdded}</span>{" "}
                  <span class="nj-del">−{entry.part.linesRemoved}</span>
                </span>
              </div>
            )}
          </For>
        </div>
      </Show>
      <div class="nj-section">Layers</div>
      <Diagram review={props.review} layout={layout()} onOpen={props.onOpen} />
      <Show when={props.review.outsideNames.length > 0}>
        <div class="nj-section">Uses from outside</div>
        <div class="nj-chips">
          <For each={props.review.outsideNames}>{(name) => <span class="nj-chip">{name}</span>}</For>
        </div>
      </Show>
    </>
  );
}

function Diagram(props: {
  readonly review: ArchitectureReview;
  readonly layout: ReturnType<typeof layoutArchitectureDiagram>;
  readonly onOpen: (part: Part) => void;
}) {
  const [hovered, setHovered] = createSignal<string | null>(null);
  const lit = (from: string, to: string) => hovered() !== null && (from === hovered() || to === hovered());
  return (
    <svg
      class="nj-svg"
      viewBox={`0 0 ${props.layout.width} ${props.layout.height}`}
      style={{ display: "block", width: "100%", "max-width": "640px", margin: "0 auto", overflow: "visible" }}
      role="group"
      aria-label="The project's layers and what each one uses"
    >
      <defs>
        <marker id="nj-arrow" markerWidth="7" markerHeight="7" refX="5.5" refY="3.5" orient="auto">
          <path d="M 1 1 L 5.5 3.5 L 1 6" fill="none" stroke="var(--v2-text-text-faint)" stroke-width="1.2" />
        </marker>
        <marker id="nj-arrow-lit" markerWidth="7" markerHeight="7" refX="5.5" refY="3.5" orient="auto">
          <path d="M 1 1 L 5.5 3.5 L 1 6" fill="none" stroke="var(--v2-text-text-accent)" stroke-width="1.2" />
        </marker>
      </defs>
      <For each={props.layout.edges}>
        {(edge) => (
          <g opacity={hovered() === null || lit(edge.from, edge.to) ? 1 : 0.25}>
            <path
              d={edge.path}
              fill="none"
              stroke={lit(edge.from, edge.to) ? "var(--v2-text-text-accent)" : "var(--v2-text-text-faint)"}
              stroke-width={lit(edge.from, edge.to) ? 1.75 : 1.25}
              stroke-linecap="round"
              marker-end={lit(edge.from, edge.to) ? "url(#nj-arrow-lit)" : "url(#nj-arrow)"}
            />
            <circle
              cx={edge.start[0]}
              cy={edge.start[1]}
              r={3}
              fill="var(--v2-background-bg-base)"
              stroke={lit(edge.from, edge.to) ? "var(--v2-text-text-accent)" : "var(--v2-text-text-faint)"}
              stroke-width={1.25}
            />
          </g>
        )}
      </For>
      <For each={props.layout.boxes}>
        {(box) => <Box box={box} hovered={hovered() === box.name} onHover={setHovered} onOpen={props.onOpen} />}
      </For>
    </svg>
  );
}

function Box(props: {
  readonly box: DiagramBox;
  readonly hovered: boolean;
  readonly onHover: (name: string | null) => void;
  readonly onOpen: (part: Part) => void;
}) {
  const changedCount = () => props.box.files.filter((file) => file.part.change !== "none").length;
  return (
    <g onPointerEnter={() => props.onHover(props.box.name)} onPointerLeave={() => props.onHover(null)}>
      <rect
        x={props.box.x}
        y={props.box.y}
        width={props.box.width}
        height={props.box.height}
        rx={14}
        fill="var(--v2-background-bg-layer-01)"
        stroke={props.hovered ? "var(--v2-text-text-accent)" : "var(--v2-border-border-base)"}
        stroke-width={1}
      />
      <rect x={props.box.x + 14} y={props.box.y + 14} width={12} height={12} rx={4} fill="var(--v2-text-text-accent)" />
      <text
        x={props.box.x + 34}
        y={props.box.y + 20}
        dominant-baseline="central"
        font-size="13"
        font-weight="600"
        fill="var(--v2-text-text-base)"
      >
        {props.box.name}
      </text>
      <text
        x={props.box.x + props.box.width - 14}
        y={props.box.y + 20}
        dominant-baseline="central"
        text-anchor="end"
        font-size="11"
        fill={changedCount() > 0 ? "var(--v2-state-fg-success)" : "var(--v2-text-text-muted)"}
      >
        {changedCount() > 0
          ? `${changedCount()} changed`
          : `${props.box.files.length} ${props.box.files.length === 1 ? "file" : "files"}`}
      </text>
      <For each={props.box.docLines}>
        {(line, index) => (
          <text
            x={props.box.x + 14}
            y={props.box.y + HEADER_HEIGHT + 4 + index() * DOC_LINE_HEIGHT}
            dominant-baseline="central"
            font-size="11"
            fill="var(--v2-text-text-muted)"
          >
            {line}
          </text>
        )}
      </For>
      <For each={props.box.files}>{(file) => <FileLine box={props.box} file={file} onOpen={props.onOpen} />}</For>
    </g>
  );
}

function FileLine(props: { readonly box: DiagramBox; readonly file: DiagramFile; readonly onOpen: (part: Part) => void }) {
  const part = () => props.file.part;
  const changed = () => part().change !== "none";
  const middle = () => props.file.y + FILE_ROW_HEIGHT / 2;
  const added = () => `+${part().linesAdded}`;
  const removed = () => `−${part().linesRemoved}`;
  const countsWidth = () => (changed() ? (added().length + removed().length + 1) * 6.6 + 8 : 0);
  return (
    <g
      class="nj-file"
      role="button"
      tabIndex={0}
      onClick={() => props.onOpen(part())}
      onKeyDown={(event) => {
        if (event.key === "Enter") props.onOpen(part());
      }}
    >
      <title>{part().doc === "" ? labelOf(part()) : `${labelOf(part())}\n${part().doc}`}</title>
      <rect
        class="nj-file-bg"
        x={props.box.x + 6}
        y={props.file.y + 2}
        width={props.box.width - 12}
        height={FILE_ROW_HEIGHT - 4}
        rx={8}
        fill={changed() ? "color-mix(in srgb, var(--v2-state-fg-success) 12%, transparent)" : "transparent"}
      />
      <Show when={changed()}>
        <rect
          x={props.box.x + 6}
          y={props.file.y + 8}
          width={3}
          height={FILE_ROW_HEIGHT - 16}
          rx={1.5}
          fill="var(--v2-state-fg-success)"
        />
      </Show>
      <path
        d={FILE_GLYPH}
        transform={`translate(${props.box.x + 16} ${middle() - 6})`}
        fill="none"
        stroke={changed() ? "var(--v2-state-fg-success)" : "var(--v2-text-text-faint)"}
        stroke-width={1}
        stroke-linejoin="round"
      />
      <text
        x={props.box.x + 33}
        y={middle()}
        dominant-baseline="central"
        font-size="12"
        font-family="var(--font-family-mono)"
        fill={changed() ? "var(--v2-text-text-base)" : "var(--v2-text-text-muted)"}
      >
        {fit(labelOf(part()), props.box.width - 46 - countsWidth())}
      </text>
      <Show when={changed()}>
        <text
          x={props.box.x + props.box.width - 14}
          y={middle()}
          dominant-baseline="central"
          text-anchor="end"
          font-size="11"
          font-family="var(--font-family-mono)"
        >
          <tspan fill="var(--v2-state-fg-success)">{added()}</tspan>
          <tspan dx={5} fill="var(--v2-state-fg-danger)">
            {removed()}
          </tspan>
        </text>
      </Show>
    </g>
  );
}
