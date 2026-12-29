import { ApplicationMedia, CompanionMediaError, mediaRequest } from "./application-media";
import type { AgentClient } from "./index";
import { applicationMediaCapability, type AppMediaRequest } from "../../contracts/src/application-media";
import { lstat, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ModelConfiguration, WebResearchConfiguration } from "../../contracts/src/index";

export type InterfaceModelConfiguration = {
  provider: "ollama" | "openai";
  selectionMode: "optimized" | "custom";
  optimizationProfile: "quality" | "balanced" | "speed";
  webResearch: WebResearchConfiguration;
  assignments: ModelConfiguration["roles"];
  hasApiKey: boolean;
};

type BrokerDescriptor = {
  protocolVersion: 1;
  baseUrl: string;
  token: string;
  mediaAudience?:string;
  service: "companion-interface-broker";
};

export function interfaceBrokerDescriptorPath(): string {
  return path.join(tmpdir(), "local-agent-companion", "interface-broker.json");
}

async function descriptor(file: string): Promise<BrokerDescriptor> {
  const info = await lstat(file);
  if (!info.isFile() || info.isSymbolicLink() || info.size <= 0 || info.size > 16_384 ||
      process.platform !== "win32" && (info.mode & 0o077) !== 0 || process.getuid && info.uid !== process.getuid())
    throw new Error("The Companion interface broker descriptor is not trusted.");
  const value = JSON.parse(await readFile(file, "utf8")) as Partial<BrokerDescriptor>;
  const url = new URL(String(value.baseUrl ?? ""));
  if (value.protocolVersion !== 1 || value.service !== "companion-interface-broker" ||
      url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port || url.pathname !== "/" ||
      url.username || url.password || url.search || url.hash || url.origin !== value.baseUrl ||
      typeof value.token !== "string" || value.token.length < 32)
    throw new Error("The Companion interface broker descriptor is incompatible.");
  return value as BrokerDescriptor;
}

export class CompanionInterfaceBroker {
  private constructor(private readonly value: BrokerDescriptor) {}

  static async connect(file = interfaceBrokerDescriptorPath()): Promise<CompanionInterfaceBroker> {
    return new CompanionInterfaceBroker(await descriptor(path.resolve(file)));
  }

  private async request<T>(route: string, method = "GET", body?: unknown): Promise<T> {
    const response = await fetch(`${this.value.baseUrl}${route}`, {
      method,
      headers: {
        authorization: `Bearer ${this.value.token}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(120_000),
    });
    const payload = await response.json().catch(() => ({})) as { detail?: unknown };
    if (!response.ok)
      throw new Error(typeof payload.detail === "string" ? payload.detail : "The Companion interface broker rejected the request.");
    return payload as T;
  }

  modelConfiguration(): Promise<InterfaceModelConfiguration> {
    return this.request("/v1/model-configuration");
  }

  configureModels(input: InterfaceModelConfiguration): Promise<InterfaceModelConfiguration> {
    return this.request("/v1/model-configuration", "PUT", input);
  }

  async leaseOpenAiCredential(targetClientId: string): Promise<void> {
    if (!/^[a-zA-Z0-9_.:-]{1,128}$/.test(targetClientId)) throw new Error("Invalid Companion client identity.");
    await this.request("/v1/credentials/openai/lease", "POST", { targetClientId });
  }

  /** Connect from the trusted adapter. Never forward the broker or client credential to a model. */
  static async media(client:AgentClient, file = interfaceBrokerDescriptorPath()) {
    const rpc = async <T>(request:AppMediaRequest, signal?:AbortSignal):Promise<T> => {
      const checked=mediaRequest.safeParse(request);
      if (!checked.success) throw new CompanionMediaError("invalid_request");
      signal?.throwIfAborted();
      let broker:CompanionInterfaceBroker;
      try {broker=await this.connect(file)} catch {throw new CompanionMediaError("desktop_unavailable")}
      const {baseUrl,token,mediaAudience}=broker.value;
      if(!mediaAudience || !/^[a-f0-9]{64}$/.test(mediaAudience)) throw new CompanionMediaError("incompatible");
      let ticket:string;
      try {({ticket}=await client.applicationMediaTicket(mediaAudience))}
      catch {throw new CompanionMediaError("unauthorized")}
      try {
        const res=await fetch(baseUrl+"/v1/app-media",{
          method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},
          redirect:"error",cache:"no-store",signal:AbortSignal.any([AbortSignal.timeout(120000),...(signal?[signal]:[])]),
          body:JSON.stringify({ticket,request:checked.data})
        });
        if(res.status===404)throw new CompanionMediaError("incompatible");
        if(res.status===401)throw new CompanionMediaError("unauthorized");
        const value=await res.json() as {code?:string;data?:T};
        if(!res.ok || value.code)throw new CompanionMediaError((value.code as import("./application-media").AppMediaCode)??"unavailable");
        return value.data as T;
      }catch(e) {
        if(e instanceof CompanionMediaError) throw e;
        throw new CompanionMediaError(signal?.aborted?"cancelled":"desktop_unavailable");
      }
    };
    const info=await client.engineInfo();
    if(info.product!=="companion-app")throw new CompanionMediaError("unauthorized");
    if(!info.capabilities.includes(applicationMediaCapability))throw new CompanionMediaError("incompatible");
    return new ApplicationMedia(rpc);
  }

  async openSettings(): Promise<void> {
    await this.request("/v1/settings/open", "POST");
  }
}
