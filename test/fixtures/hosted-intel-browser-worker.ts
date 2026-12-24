import { chromium } from "playwright-core";

// Hosted Intel Macs need a software WebGL driver for this test fixture.
// Keep the real collector, sandbox, process identity, and pixel checks.
const launch = chromium.launch.bind(chromium);
chromium.launch = (options) => launch({
  ...options,
  args: [...(options?.args ?? []), "--use-gl=angle", "--use-angle=swiftshader"],
});

require("../../packages/adapter-game-browser/src/worker");
