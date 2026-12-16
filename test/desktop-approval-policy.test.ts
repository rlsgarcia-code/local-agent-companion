import assert from "node:assert/strict";
import test from "node:test";
import { eligibleRunApproval, canAutoApproveDocker, isDockerSandboxApproval } from "../desktop/approval-policy";

const dockerRequest = {
  id: "docker-1",
  kind: "command" as const,
  scope: "docker-sandbox" as const,
  risk: "standard" as const,
  title: "Executar no Docker",
  detail: "Rede bloqueada",
  confirmLabel: "Executar"
};

test("Docker auto approval requires both explicit workspace opt-in and enabled sandbox", () => {
  assert.equal(canAutoApproveDocker(dockerRequest, { dockerSandboxEnabled: true, dockerAutoApprove: true }), true);
  assert.equal(canAutoApproveDocker(dockerRequest, { dockerSandboxEnabled: true, dockerAutoApprove: false }), false);
  assert.equal(canAutoApproveDocker(dockerRequest, { dockerSandboxEnabled: false, dockerAutoApprove: true }), false);
});

test("Docker auto approval rejects file effects and supports protocol 1.0 Docker commands", () => {
  assert.equal(isDockerSandboxApproval({ ...dockerRequest, kind: "file", scope: "workspace-file" }), false);
  assert.equal(isDockerSandboxApproval({ ...dockerRequest, kind: "file", scope: "sensitive-file-read" }), false);
  assert.equal(isDockerSandboxApproval({ ...dockerRequest, scope: undefined }), true, "protocol 1.0 Docker command compatibility");
});

test("legacy persistent Docker approval never covers network or destructive commands", () => {
  assert.equal(canAutoApproveDocker({ ...dockerRequest, risk: "network" }, { dockerSandboxEnabled: true, dockerAutoApprove: true }), false);
  assert.equal(canAutoApproveDocker({ ...dockerRequest, risk: "destructive" }, { dockerSandboxEnabled: true, dockerAutoApprove: true }), false);
});

test("one-run consent covers only explicitly scoped standard operations", () => {
  assert.ok(eligibleRunApproval(dockerRequest));
  assert.ok(eligibleRunApproval({ ...dockerRequest, kind: "file", scope: "workspace-file" }));
  for (const scope of [undefined, "native-process", "browser-interaction", "browser-submit", "sensitive-file-read", "workspace-file"] as const)
    assert.equal(eligibleRunApproval({ ...dockerRequest, scope }), false);
  for (const risk of [undefined, "network", "sensitive", "destructive"] as const)
    assert.equal(eligibleRunApproval({ ...dockerRequest, risk }), false);
});
