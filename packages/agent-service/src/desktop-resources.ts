import type { ResourcePolicy } from "./resource-scheduler";

// Registered host resources, scoped to an installation. Policies are never
// supplied by prompts or by tool arguments. Local reads use no browser slot.
const publicSearch = {resource:"public-search", capacity:1};
const transfer = {resource:"transfer", capacity:1};
const visualBrowser = {resource:"interactive-browser", capacity:1};
const policies = new Map<string, (input: unknown) => ResourcePolicy | undefined>([
  ["media_search", input => (input as {source?: unknown} | undefined)?.source === "youtube" ? publicSearch : undefined],
  ["media_acquire", () => transfer],
  ...["browser_open", "browser_inspect", "browser_fill", "browser_select", "browser_click", "browser_reload", "browser_go_back"]
    .map(name => [name, () => visualBrowser] as const),
]);

export function desktopResource(tool: string, input: unknown) {
  return policies.get(tool)?.(input);
}
