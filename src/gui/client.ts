import type { MountedSession } from "@opencode/plugin/gui";

import { Neojac } from "../rpc.js";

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
