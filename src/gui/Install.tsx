import { usePlugin, type MountedSession } from "@opencode/plugin/gui";
import { createEffect, createSignal, Match, onCleanup, Switch, untrack } from "solid-js";

import { at, neojacClient, unreachable } from "./client";

type InstallStatus =
  | { readonly state: "idle" }
  | { readonly state: "installing"; readonly received: number; readonly total: number }
  | { readonly state: "installed"; readonly version?: string }
  | { readonly state: "failed"; readonly message: string }
  | { readonly state: "unsupported"; readonly message: string; readonly setup?: string };

const megabytes = (bytes: number) => `${Math.round(bytes / 1048576)} MB`;

/** Shown where neojac is missing: one click installs it on the machine that runs the session. */
export function InstallNeojac(props: { readonly session: MountedSession; readonly onInstalled: () => void }) {
  const ctx = usePlugin();
  const [status, setStatus] = createSignal<InstallStatus>({ state: "idle" });
  const [error, setError] = createSignal<string>();

  createEffect(() => {
    const session = props.session;
    const client = neojacClient(session);
    const aborted = new AbortController();
    const take = (next: InstallStatus) => {
      const wasInstalling = untrack(status).state === "installing";
      setStatus(next);
      if (next.state !== "installed") return;
      // install.sh says this after an install; so does this.
      if (wasInstalling) {
        ctx.toast.show({
          title: `neojac ${next.version ?? ""} is installed`,
          description:
            "It collects anonymous usage statistics: which commands run, diagnostic codes, version and platform. `neojac telemetry off` turns it off.",
        });
      }
      props.onInstalled();
    };
    void (client.neojac({}, at(session)) as Promise<InstallStatus>).then(take, (cause: unknown) =>
      setError(unreachable(cause)),
    );
    client.events.on("install", (event) => take(event.data as InstallStatus), { signal: aborted.signal });
    onCleanup(() => aborted.abort());
  });

  const install = () => {
    setError(undefined);
    void (neojacClient(props.session).install({}, at(props.session)) as Promise<InstallStatus>).then(
      setStatus,
      (cause: unknown) => setError(unreachable(cause)),
    );
  };

  return (
    <div class="nj-install">
      <p class="nj-title">{status().state === "installing" ? "Installing neojac" : "neojac is not installed"}</p>
      <p class="nj-muted">
        These tabs and the agent's neojac tools need neojac on the machine that runs this session.
      </p>
      <Switch>
        <Match when={error()}>
          <p class="nj-error">{error()}</p>
        </Match>
        <Match when={status().state === "idle"}>
          <ctx.ui.Button size="small" onClick={install}>
            Install neojac
          </ctx.ui.Button>
          <p class="nj-muted nj-small">About 300 MB, from neojac's releases on GitHub.</p>
        </Match>
        <Match when={status().state === "installing" && (status() as { received: number; total: number })}>
          {(progress) => (
            <>
              <div class="nj-bar">
                <div
                  class="nj-bar-fill"
                  style={{ width: `${progress().total ? (100 * progress().received) / progress().total : 0}%` }}
                />
              </div>
              <p class="nj-muted nj-small">
                Downloading neojac… {megabytes(progress().received)}
                {progress().total ? ` of ${megabytes(progress().total)}` : ""}
              </p>
            </>
          )}
        </Match>
        <Match when={status().state === "failed" && (status() as { message: string })}>
          {(failed) => (
            <>
              <p class="nj-error">{failed().message}</p>
              <ctx.ui.Button size="small" onClick={install}>
                Try again
              </ctx.ui.Button>
            </>
          )}
        </Match>
        <Match when={status().state === "unsupported" && (status() as { message: string; setup?: string })}>
          {(unsupported) => (
            <p class="nj-muted">
              {unsupported().message}{" "}
              {unsupported().setup ? (
                <a href={unsupported().setup} target="_blank" rel="noopener">
                  Download neojac
                </a>
              ) : null}
            </p>
          )}
        </Match>
      </Switch>
    </div>
  );
}
