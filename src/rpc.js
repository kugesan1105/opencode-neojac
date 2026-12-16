// @ts-check
import { Rpc } from "@opencode/plugin/rpc";

/** @typedef {import("effect").JsonSchema.JsonSchema} JsonSchema */

/** @type {JsonSchema} */
const anything = {};
/** @type {JsonSchema} */
const none = { type: "object" };
/** @type {JsonSchema} */
const app = { type: "string" };
/**
 * @param {Record<string, JsonSchema>} properties
 * @param {string[]} required
 * @returns {JsonSchema}
 */
const object = (properties, required) => ({ type: "object", properties, required });

/** What the neojac panels ask of the server that runs the session's project. */
export const Neojac = Rpc.define({
  id: "neojac",
  methods: {
    neojac: { input: none, output: anything },
    install: { input: none, output: anything },
    architecture: { input: none, output: anything },
    apps: { input: none, output: anything },
    runs: { input: none, output: anything },
    start: { input: object({ app }, ["app"]), output: anything },
    stop: { input: object({ app }, ["app"]), output: anything },
    call: {
      input: object(
        { app, path: { type: "string" }, body: { type: "string" }, token: { type: "string" } },
        ["app", "path", "body"],
      ),
      output: anything,
    },
  },
  events: {
    install: { schema: /** @type {JsonSchema & { type: "object" }} */ ({ type: "object" }) },
    runs: { schema: /** @type {JsonSchema & { type: "object" }} */ ({ type: "object" }) },
  },
});
