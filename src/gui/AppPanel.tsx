import { usePlugin, type PanelProps } from "@opencode/plugin/gui";
import { createEffect, createResource, createSignal, For, Match, onCleanup, Show, Switch } from "solid-js";

import { at, neojacClient, unreachable } from "./client";
import { InstallNeojac } from "./Install";
import {
  appCallBody,
  formatAppResponse,
  groupAppCalls,
  type App,
  type AppCall,
  type AppRun,
  type CallResult,
} from "./appModel";
import { STYLES } from "./styles";

type AppsResult =
  | { readonly state: "ready"; readonly apps: ReadonlyArray<App> }
  | { readonly state: "no_archwire" | "neojac_not_found" }
  | { readonly state: "wiring_errors"; readonly diagnostics: string };

export function AppPanel(props: PanelProps) {
  const ctx = usePlugin();
  const [result, { refetch }] = createResource(
    () => props.session,
    (session) => neojacClient(session).apps({}, at(session)) as Promise<AppsResult>,
  );
  const [runs, setRunsNow] = createSignal<ReadonlyArray<AppRun>>([]);
  // `neojac run` builds the app first, so an app that just came up may have calls to show.
  const setRuns = (next: ReadonlyArray<AppRun>) => {
    const cameUp = next.some(
      (run) => run.status === "running" && runs().find((old) => old.app === run.app)?.status !== "running",
    );
    setRunsNow(next);
    if (cameUp) void refetch();
  };
  const [token, setToken] = createSignal("");

  // Runs live on the session's server, so this follows that server's events.
  createEffect(() => {
    const session = props.session;
    const client = neojacClient(session);
    const aborted = new AbortController();
    void (client.runs({}, at(session)) as Promise<{ runs: AppRun[] }>).then(
      (current) => setRuns(current.runs),
      () => setRuns([]),
    );
    client.events.on(
      "runs",
      (event) => {
        const data = event.data as { directory: string; runs: AppRun[] };
        if (data.directory === session.directory) setRuns(data.runs);
      },
      { signal: aborted.signal },
    );
    onCleanup(() => aborted.abort());
  });

  const runOf = (app: string) => runs().find((run) => run.app === app);
  const act = (method: "start" | "stop", app: string) =>
    void (neojacClient(props.session)[method]({ app }, at(props.session)) as Promise<unknown>).catch(
      (error: unknown) => ctx.toast.show({ title: `Could not ${method} ${app}`, description: unreachable(error) }),
    );

  return (
    <div class="nj">
      <style>{STYLES}</style>
      <Switch>
        <Match when={result.error}>
          <p class="nj-empty">{unreachable(result.error)}</p>
        </Match>
        <Match when={result.loading && result() === undefined}>
          <p class="nj-empty">Reading the apps…</p>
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
                <InstallNeojac session={props.session} onInstalled={() => void refetch()} />
              </Match>
              <Match when={current().state === "wiring_errors" && current()}>
                {(broken) => (
                  <div class="nj-card">
                    <pre class="nj-pre">{(broken() as { diagnostics: string }).diagnostics}</pre>
                  </div>
                )}
              </Match>
              <Match when={current().state === "ready" && current()}>
                {(ready) => {
                  const apps = () => (ready() as { apps: ReadonlyArray<App> }).apps;
                  return (
                    <>
                      <div class="nj-head">
                        <span class="nj-title">Apps</span>
                        <ctx.ui.IconButton icon="refresh" label="Refresh" onClick={() => void refetch()} />
                      </div>
                      <Show when={apps().length > 0} fallback={<p class="nj-empty">This project declares no apps.</p>}>
                        <div class="nj-field" style={{ "margin-bottom": "12px" }}>
                          <span class="nj-muted">Session token</span>
                          <input
                            class="nj-input"
                            type="password"
                            placeholder="Bearer token for sign-in calls"
                            value={token()}
                            onInput={(event) => setToken(event.currentTarget.value)}
                          />
                        </div>
                        <For each={apps()}>
                          {(app) => (
                            <AppCard
                              app={app}
                              run={runOf(app.name)}
                              onStart={() => act("start", app.name)}
                              onStop={() => act("stop", app.name)}
                              onCall={(call, body) =>
                                neojacClient(props.session).call(
                                  { app: app.name, path: call.path, body, ...(token() ? { token: token() } : {}) },
                                  at(props.session),
                                ) as Promise<CallResult>
                              }
                            />
                          )}
                        </For>
                      </Show>
                    </>
                  );
                }}
              </Match>
            </Switch>
          )}
        </Match>
      </Switch>
    </div>
  );
}

function AppCard(props: {
  readonly app: App;
  readonly run: AppRun | undefined;
  readonly onStart: () => void;
  readonly onStop: () => void;
  readonly onCall: (call: AppCall, body: string) => Promise<CallResult>;
}) {
  const ctx = usePlugin();
  const [showLog, setShowLog] = createSignal(false);
  const status = () => props.run?.status ?? "stopped";
  const live = () => status() !== "stopped";
  return (
    <div class="nj-card nj-app">
      <div class="nj-app-head">
        <span class="nj-dot" data-status={status()} />
        <span class="nj-title">{props.app.name}</span>
        <Show when={props.run && props.run.log.length > 0}>
          <span class="nj-link" onClick={() => setShowLog(!showLog())}>
            {showLog() ? "Hide log" : "Log"}
          </span>
        </Show>
        <Show
          when={live()}
          fallback={
            <ctx.ui.Button size="small" variant="contrast" onClick={() => props.onStart()}>
              Run
            </ctx.ui.Button>
          }
        >
          <ctx.ui.Button size="small" onClick={() => props.onStop()}>
            Stop
          </ctx.ui.Button>
        </Show>
      </div>
      <div style={{ padding: "0 12px 10px 30px" }} class="nj-muted">
        <Switch fallback="Not running">
          <Match when={status() === "starting"}>Starting…</Match>
          <Match when={status() === "running" && props.run?.url}>
            {(url) => (
              <span class="nj-mono">
                {url()}
              </span>
            )}
          </Match>
        </Switch>
        <span class="nj-faint"> · {props.app.spaces.join(", ")}</span>
      </div>
      <Show when={showLog() && props.run}>
        {(run) => (
          <div class="nj-result" style={{ margin: "0 12px 10px" }}>
            <pre class="nj-pre">{run().log.join("\n")}</pre>
          </div>
        )}
      </Show>
      <Show
        when={props.app.calls}
        fallback={
          <p class="nj-call nj-muted">
            Run the app once so neojac builds it; its calls show here after that.
          </p>
        }
      >
        {(calls) => (
          <For each={groupAppCalls(calls())}>
            {(group) => (
              <>
                <div class="nj-section" style={{ margin: "10px 12px 4px" }}>
                  {group.title}
                </div>
                <For each={group.calls}>
                  {(call) => (
                    <CallForm call={call} canCall={status() === "running"} onCall={(body) => props.onCall(call, body)} />
                  )}
                </For>
              </>
            )}
          </For>
        )}
      </Show>
    </div>
  );
}

function CallForm(props: {
  readonly call: AppCall;
  readonly canCall: boolean;
  readonly onCall: (body: string) => Promise<CallResult>;
}) {
  const [open, setOpen] = createSignal(false);
  const [values, setValues] = createSignal<Record<string, string>>({});
  const [pending, setPending] = createSignal(false);
  const [outcome, setOutcome] = createSignal<CallResult | { readonly error: string } | null>(null);

  const send = async () => {
    const body = appCallBody(props.call, values());
    if (!body.ok) {
      setOutcome({ error: `${body.field} is not valid JSON` });
      return;
    }
    setPending(true);
    try {
      setOutcome(await props.onCall(body.body));
    } catch (error) {
      setOutcome({ error: unreachable(error) });
    } finally {
      setPending(false);
    }
  };

  return (
    <div class="nj-call">
      <div class="nj-call-head nj-row" style={{ padding: "2px 0" }} onClick={() => setOpen(!open())}>
        <span class="nj-mono nj-grow">{props.call.name}</span>
        <Show when={props.call.access !== ""}>
          <span class="nj-chip">{props.call.access}</span>
        </Show>
        <span class="nj-faint nj-mono">{props.call.path}</span>
      </div>
      <Show when={open()}>
        <div class="nj-fields">
          <For each={props.call.takes}>
            {(take) => (
              <label class="nj-field">
                <span class="nj-mono">
                  {take.name}
                  <span class="nj-faint">
                    {take.type === "" ? "" : `: ${take.type}`}
                    {take.required ? "" : "?"}
                  </span>
                </span>
                <input
                  class="nj-input"
                  value={values()[take.name] ?? ""}
                  placeholder={take.type === "str" ? "text" : "JSON"}
                  onInput={(event) => setValues({ ...values(), [take.name]: event.currentTarget.value })}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && props.canCall) void send();
                  }}
                />
              </label>
            )}
          </For>
        </div>
        <button
          class="nj-input"
          style={{ width: "auto", cursor: props.canCall ? "pointer" : "not-allowed", "font-family": "inherit" }}
          disabled={!props.canCall || pending()}
          onClick={() => void send()}
        >
          {pending() ? "Calling…" : props.canCall ? "Call" : "Run the app to call this"}
        </button>
        <Show when={outcome()}>
          {(current) => (
            <div class="nj-result">
              <Show
                when={!("error" in current()) && (current() as CallResult)}
                fallback={<pre class="nj-pre nj-del">{(current() as { error: string }).error}</pre>}
              >
                {(response) => (
                  <>
                    <div class="nj-muted" style={{ padding: "8px 12px 0" }}>
                      <span class={response().status < 400 ? "nj-add" : "nj-del"}>{response().status}</span>
                      {` · ${response().durationMs} ms`}
                      {response().truncated ? " · cut short" : ""}
                    </div>
                    <pre class="nj-pre">{formatAppResponse(response().body)}</pre>
                  </>
                )}
              </Show>
            </div>
          )}
        </Show>
      </Show>
    </div>
  );
}
