import { Panel, Plugin } from "@opencode/plugin/gui";

import { AppPanel } from "./gui/AppPanel";
import { ArchitecturePanel } from "./gui/ArchitecturePanel";

const architecture = { id: "architecture", title: "Architecture", pinned: true } as const;
const app = { id: "app", title: "App", pinned: true } as const;

export default Plugin.define({
  setup(ctx) {
    ctx.add(Panel, {
      id: "architecture",
      region: "side",
      list: () => [architecture],
      render: (props) => <ArchitecturePanel {...props} />,
    });
    ctx.add(Panel, {
      id: "app",
      region: "side",
      list: () => [app],
      render: (props) => <AppPanel {...props} />,
    });
  },
});
