import type { ApprovalRequest, DesktopState } from "./contracts";

/**
 * Protocol 1.0 used `command` exclusively for the desktop Docker sandbox.
 * New engines send the explicit scope so future command effects cannot inherit
 * this grant accidentally.
 */
export function isDockerSandboxApproval(request: ApprovalRequest): boolean {
  return request.scope === "docker-sandbox"
    || (request.scope === undefined && request.kind === "command");
}

export function canAutoApproveDocker(
  request: ApprovalRequest,
  state: Pick<DesktopState, "dockerSandboxEnabled" | "dockerAutoApprove">
): boolean {
  return state.dockerSandboxEnabled && state.dockerAutoApprove && isDockerSandboxApproval(request)
    && (request.risk === undefined || request.risk === "standard");
}

export function eligibleRunApproval(request: ApprovalRequest): boolean {
  return request.risk === "standard" && (
    (request.kind === "file" && request.scope === "workspace-file") ||
    (request.kind === "command" && request.scope === "docker-sandbox")
  );
}
