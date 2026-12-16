export interface AppCall {
  readonly space: string;
  readonly module: string;
  readonly name: string;
  readonly kind: string;
  readonly access: string;
  readonly by: string;
  readonly path: string;
  readonly takes: ReadonlyArray<{ readonly name: string; readonly type: string; readonly required: boolean }>;
  readonly gives: string;
  readonly file: string;
  readonly line: number;
}

export interface App {
  readonly name: string;
  readonly spaces: ReadonlyArray<string>;
  /** Null until the app has been built. */
  readonly calls: ReadonlyArray<AppCall> | null;
}

export interface AppRun {
  readonly app: string;
  readonly status: "starting" | "running" | "stopped";
  readonly url: string | null;
  readonly log: ReadonlyArray<string>;
}

export interface CallResult {
  readonly status: number;
  readonly durationMs: number;
  readonly body: string;
  readonly truncated: boolean;
}

export interface AppCallGroup {
  readonly title: string;
  readonly calls: ReadonlyArray<AppCall>;
}

/** The calls a caller reaches over HTTP, by the module that defines them, in the build's order. */
export function groupAppCalls(calls: ReadonlyArray<AppCall>): ReadonlyArray<AppCallGroup> {
  const groups = new Map<string, AppCall[]>();
  for (const call of calls) {
    if (call.by !== "http" || call.path === "") continue;
    const title = `${call.space} / ${call.module}`;
    const group = groups.get(title);
    if (group) group.push(call);
    else groups.set(title, [call]);
  }
  return [...groups].map(([title, grouped]) => ({ title, calls: grouped }));
}

export type AppCallBody =
  | { readonly ok: true; readonly body: string }
  | { readonly ok: false; readonly field: string };

/**
 * neojac takes a call's arguments by name under `args`. A text argument is sent as typed; any
 * other is read as JSON, so `3`, `true` and `["a"]` arrive as a number, a flag and a list.
 */
export function appCallBody(call: AppCall, values: Readonly<Record<string, string>>): AppCallBody {
  const args: Record<string, unknown> = {};
  for (const take of call.takes) {
    const raw = values[take.name] ?? "";
    if (raw === "" && !take.required) continue;
    if (take.type === "str") {
      args[take.name] = raw;
      continue;
    }
    try {
      args[take.name] = JSON.parse(raw);
    } catch {
      return { ok: false, field: take.name };
    }
  }
  return { ok: true, body: JSON.stringify({ args }) };
}

/** Shows a JSON response indented; anything else as it came. */
export function formatAppResponse(body: string): string {
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return body;
  }
}
