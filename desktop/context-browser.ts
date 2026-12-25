import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { BrowserWindow, dialog, session, WebContentsView } from "electron";
import type { BrowserContext, Page } from "playwright-core";
import {
  browserLaunchAttempts,
  browserApprovalDomain,
  isAllowedBrowserResource,
  isApprovedBrowserHost
} from "../src/browser-policy";
import type {
  DesktopBrowserAction,
  DesktopBrowserClickIntent,
  DesktopBrowserSnapshot,
  DesktopContextBounds,
  DesktopContextPage,
  DesktopContextSnapshot,
  DesktopContextTab
} from "./contracts";
import { desktopBrowserAction } from "./contracts";
import { isLoopbackContextUrl, resolveDesktopContextTarget } from "./context-policy";

const MAX_TABS = 8;
const MAX_INCLUDED_TABS = 3;
const MAX_PAGE_TEXT = 12_000;
const MAX_TOTAL_CONTEXT = 24_000;
const CONTEXT_PARTITION = "local-companion-visual-context";
const AGENT_REFERENCE_ATTRIBUTE = "data-local-companion-browser-ref";
const AGENT_ISOLATED_WORLD = 999;

type ManagedTab = DesktopContextTab & { view: WebContentsView; blockedResources: Set<string>; requestedUrl: string };
type AgentTarget = "embedded" | "managed-browser";
type ClickToken = { target: AgentTarget; tabId?: string; ref: string; fingerprint: string; expiresAt: number };

export class DesktopContextBrowser {
  private readonly tabs = new Map<string, ManagedTab>();
  private readonly approvedDomains = new Set<string>();
  private readonly browserSession = session.fromPartition(CONTEXT_PARTITION, { cache: false });
  private activeTabId?: string;
  private bounds?: DesktopContextBounds;
  private externalAccess = false;
  private agentControl = false;
  private agentTarget: AgentTarget = "embedded";
  private managedBrowserContext?: BrowserContext;
  private managedBrowserPage?: Page;
  private managedBrowserStarting?: Promise<void>;
  private conversationGeneration = 0;
  private accessRevision = 0;
  private readonly clickTokens = new Map<string, ClickToken>();

  public constructor(
    private readonly getWindow: () => BrowserWindow | undefined,
    private readonly onChange: (snapshot: DesktopContextSnapshot) => void,
    private readonly managedBrowserProfileDirectory?: string
  ) {
    this.browserSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    this.browserSession.setPermissionCheckHandler(() => false);
    this.browserSession.on("will-download", (event) => event.preventDefault());
    this.browserSession.webRequest.onBeforeRequest((details, callback) => {
      const allowed = isAllowedBrowserResource(details.url, this.externalAccess, this.approvedDomains);
      if (!allowed) {
        const tab = [...this.tabs.values()].find((candidate) => candidate.view.webContents.id === details.webContentsId);
        if (tab && isLoopbackContextUrl(tab.url)) {
          try {
            const resource = new URL(details.url);
            if (resource.protocol === "http:" || resource.protocol === "https:") tab.blockedResources.add(resource.hostname);
          } catch {
            // Invalid resources are blocked without being surfaced as trusted context.
          }
        }
      }
      callback({ cancel: !allowed });
    });
  }

  public snapshot(): DesktopContextSnapshot {
    return {
      externalAccess: this.externalAccess,
      agentControl: this.agentControl,
      agentTarget: this.agentTarget,
      managedBrowserOpen: Boolean(this.managedBrowserContext && this.managedBrowserPage && !this.managedBrowserPage.isClosed()),
      managedBrowserUrl: this.managedBrowserPage && !this.managedBrowserPage.isClosed()
        ? safeAgentUrl(this.managedBrowserPage.url())
        : undefined,
      activeTabId: this.activeTabId,
      tabs: [...this.tabs.values()].map(({ view: _view, blockedResources: _blockedResources, requestedUrl: _requestedUrl, ...tab }) => ({ ...tab }))
    };
  }

  public setBounds(bounds: DesktopContextBounds): DesktopContextSnapshot {
    const host = this.getWindow();
    if (!host || host.isDestroyed()) return this.snapshot();
    const content = host.getContentBounds();
    this.bounds = {
      x: clampInteger(bounds.x, 0, content.width),
      y: clampInteger(bounds.y, 0, content.height),
      width: clampInteger(bounds.width, 0, content.width),
      height: clampInteger(bounds.height, 0, content.height),
      visible: Boolean(bounds.visible)
    };
    this.layoutViews();
    return this.snapshot();
  }

  public setExternalAccess(enabled: boolean): DesktopContextSnapshot {
    this.accessRevision += 1;
    this.externalAccess = enabled;
    if (!enabled) {
      this.approvedDomains.clear();
      for (const tab of [...this.tabs.values()]) {
        if (!isLoopbackContextUrl(tab.url)) this.closeTab(tab.id, false);
      }
      void this.closeManagedBrowser();
    }
    this.publish();
    return this.snapshot();
  }

  public async setAgentControl(enabled: boolean): Promise<DesktopContextSnapshot> {
    const generation = this.conversationGeneration;
    if (enabled === this.agentControl) return this.snapshot();
    if (enabled) {
      const host = this.getWindow();
      if (!host) throw new Error("Abra a janela do Companion antes de liberar o navegador.");
      const result = await dialog.showMessageBox(host, {
        type: "warning",
        title: "Controle do navegador",
        message: "Permitir que o agente leia e preencha a aba de Contexto?",
        detail: "A permissão vale somente enquanto o aplicativo estiver aberto. Envios de formulário e botões com efeito pedem aprovação. Senhas, códigos de acesso, pagamentos, CAPTCHA e uploads permanecem bloqueados para o agente.",
        buttons: ["Permitir controle", "Cancelar"],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
      });
      if (result.response !== 0 || generation !== this.conversationGeneration) return this.snapshot();
    }
    this.agentControl = enabled;
    if (!enabled) void this.closeManagedBrowser();
    this.clickTokens.clear();
    this.publish();
    return this.snapshot();
  }

  public async setManagedBrowser(enabled: boolean): Promise<DesktopContextSnapshot> {
    const generation = this.conversationGeneration;
    if (!enabled) {
      await this.closeManagedBrowser();
      return this.snapshot();
    }
    if (!this.externalAccess) throw new Error("Ative a navegação no painel Web antes de abrir o navegador separado.");
    if (!this.agentControl) throw new Error("Ative ‘Controle do agente’ antes de usar o navegador separado.");
    if (!this.managedBrowserProfileDirectory) throw new Error("O perfil separado do navegador não está disponível nesta instalação.");
    const host = this.getWindow();
    if (!host) throw new Error("Abra a janela do Companion antes de iniciar o navegador.");
    if (!this.managedBrowserContext) {
      const confirmation = await dialog.showMessageBox(host, {
        type: "info",
        title: "Navegador separado",
        message: "Abrir Chrome ou Edge em um perfil exclusivo do Companion?",
        detail: "A janela será visível e não usa o perfil, histórico ou cookies do seu navegador pessoal. Faça login, SSO, CAPTCHA, senha e códigos manualmente; depois o agente pode inspecionar e preencher os demais campos com as aprovações normais.",
        buttons: ["Abrir navegador separado", "Cancelar"],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
      });
      if (confirmation.response !== 0) return this.snapshot();
    }
    if (generation !== this.conversationGeneration || !this.agentControl || !this.externalAccess) return this.snapshot();
    const active = this.activeTabId ? this.tabs.get(this.activeTabId) : undefined;
    await this.ensureManagedBrowser(active?.requestedUrl);
    if (generation !== this.conversationGeneration || !this.agentControl || !this.externalAccess) return this.snapshot();
    this.agentTarget = "managed-browser";
    this.clickTokens.clear();
    this.publish();
    return this.snapshot();
  }

  public async agentAction(value: unknown): Promise<unknown> {
    if (!this.agentControl) throw new Error("Ative ‘Controle do agente’ na visão Contexto antes de usar o navegador.");
    const action = desktopBrowserAction.parse(value) as DesktopBrowserAction;
    switch (action.action) {
      case "open":
        if (this.agentTarget === "managed-browser") await this.openManaged(action.url);
        else await this.open(action.url);
        return this.agentSnapshot();
      case "inspect":
        return this.agentSnapshot();
      case "fill":
        await this.fillAgentField(action.ref, action.text);
        return this.agentSnapshot();
      case "select":
        await this.selectAgentField(action.ref, action.value);
        return this.agentSnapshot();
      case "describe_click":
        return this.describeAgentClick(action.ref);
      case "click":
        await this.performAgentClick(action.token);
        return this.agentSnapshot();
      case "reload":
        await this.navigateAgent("reload");
        return this.agentSnapshot();
      case "go_back":
        await this.navigateAgent("back");
        return this.agentSnapshot();
    }
  }

  public async open(value: string, initiator: "user" | "runtime" = "runtime"): Promise<DesktopContextSnapshot> {
    if (this.tabs.size >= MAX_TABS) throw new Error(`Feche uma aba antes de abrir outra. O limite é ${MAX_TABS}.`);
    const target = resolveDesktopContextTarget(value);
    if (target.kind !== "local") {
      const generation = this.conversationGeneration;
      if (!this.externalAccess && initiator !== "user") throw new Error("Ative a navegação no painel Web antes de abrir páginas externas.");
      if (!await this.ensureExternalDomain(target.url, initiator === "user") ||
          generation !== this.conversationGeneration || !this.isNavigationAllowed(target.url))
        throw new Error("A navegação externa foi cancelada.");
      if (this.tabs.size >= MAX_TABS) throw new Error("Feche uma aba antes de abrir outra.");
    }
    const id = randomUUID();
    const view = new WebContentsView({
      webPreferences: {
        session: this.browserSession,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        allowRunningInsecureContent: false,
        spellcheck: false
      }
    });
    view.setBackgroundColor("#171914");
    const tab: ManagedTab = {
      id,
      kind: target.kind,
      title: target.initialTitle,
      url: target.url,
      status: "loading",
      included: false,
      canGoBack: false,
      canGoForward: false,
      blockedResources: new Set<string>(),
      requestedUrl: target.url,
      view
    };
    this.tabs.set(id, tab);
    this.activeTabId = id;
    this.attachView(tab);
    this.configureNavigation(tab);
    this.publish();
    try {
      await view.webContents.loadURL(target.url);
    } catch (error) {
      tab.status = "failed";
      tab.error = singleLineError(error);
      this.publish();
    }
    return this.snapshot();
  }

  public selectTab(id: string): DesktopContextSnapshot {
    if (!this.tabs.has(id)) throw new Error("A aba de contexto não existe mais.");
    this.activeTabId = id;
    this.layoutViews();
    this.publish();
    return this.snapshot();
  }

  public closeTab(id: string, notify = true): DesktopContextSnapshot {
    const tab = this.tabs.get(id);
    if (!tab) return this.snapshot();
    this.getWindow()?.contentView.removeChildView(tab.view);
    if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close({ waitForBeforeUnload: false });
    this.tabs.delete(id);
    for (const [token, intent] of this.clickTokens) if (intent.tabId === id) this.clickTokens.delete(token);
    if (this.activeTabId === id) this.activeTabId = [...this.tabs.keys()].at(-1);
    this.layoutViews();
    if (notify) this.publish();
    return this.snapshot();
  }

  public toggleIncluded(id: string): DesktopContextSnapshot {
    const tab = this.requireTab(id);
    if (!tab.included && [...this.tabs.values()].filter((candidate) => candidate.included).length >= MAX_INCLUDED_TABS) {
      throw new Error(`Use no máximo ${MAX_INCLUDED_TABS} abas como contexto do agente.`);
    }
    tab.included = !tab.included;
    this.publish();
    return this.snapshot();
  }

  public async navigate(action: "back" | "forward" | "reload"): Promise<DesktopContextSnapshot> {
    const tab = this.requireTab(this.activeTabId);
    if (action === "back" && tab.view.webContents.navigationHistory.canGoBack()) tab.view.webContents.navigationHistory.goBack();
    if (action === "forward" && tab.view.webContents.navigationHistory.canGoForward()) tab.view.webContents.navigationHistory.goForward();
    if (action === "reload") tab.view.webContents.reload();
    return this.snapshot();
  }

  public async selectedPages(): Promise<DesktopContextPage[]> {
    const selected = [...this.tabs.values()].filter((tab) => tab.included).slice(0, MAX_INCLUDED_TABS);
    const pages: DesktopContextPage[] = [];
    let remaining = MAX_TOTAL_CONTEXT;
    for (const tab of selected) {
      if (remaining <= 0 || tab.view.webContents.isDestroyed()) break;
      const text = await tab.view.webContents.executeJavaScript(
        `(document.body?.innerText || "").replace(/\\n{3,}/g, "\\n\\n").slice(0, ${Math.min(MAX_PAGE_TEXT, remaining)})`,
        true
      ) as unknown;
      const visibleText = typeof text === "string" ? text.slice(0, Math.min(MAX_PAGE_TEXT, remaining)) : "";
      remaining -= visibleText.length;
      pages.push({ title: tab.title.slice(0, 240), url: tab.url, visibleText });
    }
    return pages;
  }

  public close(): void {
    this.conversationGeneration += 1;
    for (const id of [...this.tabs.keys()]) this.closeTab(id, false);
    void this.closeManagedBrowser();
    this.approvedDomains.clear();
    this.agentControl = false;
    this.clickTokens.clear();
  }

  public clearConversationContext(): void {
    this.close();
    this.publish();
  }

  private attachView(tab: ManagedTab): void {
    const host = this.getWindow();
    if (!host) return;
    host.contentView.addChildView(tab.view);
    this.layoutViews();
  }

  private configureNavigation(tab: ManagedTab): void {
    const contents = tab.view.webContents;
    contents.setWindowOpenHandler(({ url }) => {
      void this.approveAndNavigate(tab, url);
      return { action: "deny" };
    });
    contents.on("will-navigate", (event) => {
      if (!event.isMainFrame || this.isNavigationAllowed(event.url)) return;
      event.preventDefault();
      void this.approveAndNavigate(tab, event.url);
    });
    contents.on("will-redirect", (event) => {
      if (!event.isMainFrame || this.isNavigationAllowed(event.url)) return;
      event.preventDefault();
      void this.approveAndNavigate(tab, event.url);
    });
    contents.on("did-start-loading", () => {
      for (const [token, intent] of this.clickTokens) if (intent.tabId === tab.id) this.clickTokens.delete(token);
      tab.blockedResources.clear();
      tab.status = "loading";
      this.publish();
    });
    contents.on("did-stop-loading", () => {
      this.updateTabNavigation(tab);
      if (tab.blockedResources.size) {
        tab.status = "failed";
        tab.error = `O preview depende de recursos externos bloqueados: ${[...tab.blockedResources].sort().join(", ")}. Inclua esses recursos no projeto para manter a execução local.`;
      } else {
        tab.status = "ready";
        tab.error = undefined;
      }
      this.publish();
    });
    contents.on("did-fail-load", (_event, code, description, validatedUrl, isMainFrame) => {
      if (!isMainFrame || code === -3) return;
      tab.status = "failed";
      tab.url = safeContextUrl(validatedUrl || tab.url);
      tab.error = description.slice(0, 240);
      this.publish();
    });
    contents.on("did-navigate", (_event, url) => {
      tab.url = safeContextUrl(url);
      this.updateTabNavigation(tab);
      this.publish();
    });
    contents.on("page-title-updated", (event, title) => {
      event.preventDefault();
      tab.title = title.trim().slice(0, 120) || new URL(tab.url).hostname;
      this.publish();
    });
  }

  private async approveAndNavigate(tab: ManagedTab, value: string): Promise<void> {
    try {
      const target = resolveDesktopContextTarget(value);
      if (target.kind !== "local" && (!this.externalAccess || !await this.ensureExternalDomain(target.url))) return;
      tab.requestedUrl = target.url;
      await tab.view.webContents.loadURL(target.url);
    } catch (error) {
      tab.status = "failed";
      tab.error = singleLineError(error);
      this.publish();
    }
  }

  private async ensureExternalDomain(value: string, userInitiated = false): Promise<boolean> {
    const enable = !this.externalAccess;
    if (enable && !userInitiated) return false;
    const generation = this.conversationGeneration;
    const revision = this.accessRevision;
    const url = new URL(value);
    if (!enable && isApprovedBrowserHost(url.hostname, this.approvedDomains)) return true;
    const domain = browserApprovalDomain(url.hostname);
    const host = this.getWindow();
    if (!host) return false;
    const result = await dialog.showMessageBox(host, {
      type: "warning",
      title: "Navegação externa",
      message: enable ? `Ativar a navegação e abrir ${url.host}?` : `Permitir acesso visual a ${domain}?`,
      detail: `A autorização vale apenas nesta sessão para ${domain} e seus subdomínios. Outros domínios exigem nova aprovação. O controle do agente permanece ${this.agentControl ? "ligado" : "desligado"}.`,
      buttons: [enable ? "Ativar e abrir" : "Permitir este domínio", "Cancelar"],
      defaultId: 1,
      cancelId: 1,
      noLink: true
    });
    if (result.response !== 0 || generation !== this.conversationGeneration || revision !== this.accessRevision ||
        host.isDestroyed() || host !== this.getWindow()) return false;
    if (enable) this.setExternalAccess(true);
    this.approvedDomains.add(domain);
    return true;
  }

  private isNavigationAllowed(value: string): boolean {
    return isAllowedBrowserResource(value, this.externalAccess, this.approvedDomains);
  }

  private async ensureManagedBrowser(initialUrl?: string): Promise<void> {
    if (this.managedBrowserContext && this.managedBrowserPage && !this.managedBrowserPage.isClosed()) {
      await this.managedBrowserPage.bringToFront();
      if (initialUrl && this.managedBrowserPage.url() === "about:blank") await this.gotoManaged(initialUrl);
      return;
    }
    if (this.managedBrowserStarting) return this.managedBrowserStarting;
    this.managedBrowserStarting = this.launchManagedBrowser(initialUrl).finally(() => {
      this.managedBrowserStarting = undefined;
    });
    return this.managedBrowserStarting;
  }

  private async launchManagedBrowser(initialUrl?: string): Promise<void> {
    const generation = this.conversationGeneration;
    if (!this.managedBrowserProfileDirectory) throw new Error("O perfil seguro do navegador separado não está configurado.");
    await mkdir(this.managedBrowserProfileDirectory, { recursive: true });
    const { chromium } = await import("playwright-core");
    const errors: string[] = [];
    for (const attempt of browserLaunchAttempts("auto")) {
      try {
        const context = await chromium.launchPersistentContext(this.managedBrowserProfileDirectory, {
          headless: false,
          acceptDownloads: false,
          serviceWorkers: "block",
          viewport: null,
          chromiumSandbox: true,
          ...attempt.options,
        });
        if (generation !== this.conversationGeneration || !this.agentControl || !this.externalAccess) {
          await context.close();
          return;
        }
        this.managedBrowserContext = context;
        context.on("page", (page) => this.attachManagedPage(page));
        context.on("close", () => {
          if (this.managedBrowserContext !== context) return;
          this.managedBrowserContext = undefined;
          this.managedBrowserPage = undefined;
          this.agentTarget = "embedded";
          this.clickTokens.clear();
          this.publish();
        });
        await context.route("**/*", async (route) => {
          if (!route.request().isNavigationRequest()) return route.continue();
          const value = route.request().url();
          if (this.isNavigationAllowed(value)) return route.continue();
          try {
            const target = resolveDesktopContextTarget(value);
            if (target.kind !== "local" && this.externalAccess && await this.ensureExternalDomain(target.url)) return route.continue();
          } catch {
            // Invalid or non-HTTPS navigations fail closed.
          }
          await route.abort("blockedbyclient");
        });
        const pages = context.pages();
        const page = pages.at(-1) ?? await context.newPage();
        this.attachManagedPage(page);
        if (initialUrl) await this.gotoManaged(initialUrl);
        await page.bringToFront();
        return;
      } catch (error) {
        errors.push(`${attempt.label}: ${singleLineError(error)}`);
        await this.managedBrowserContext?.close().catch(() => undefined);
        this.managedBrowserContext = undefined;
        this.managedBrowserPage = undefined;
      }
    }
    throw new Error(`Não foi possível abrir Chrome ou Edge instalado. Nenhum navegador foi baixado. ${errors.join(" | ")}`);
  }

  private attachManagedPage(page: Page): void {
    if (this.managedBrowserPage === page) return;
    this.clickTokens.clear();
    this.managedBrowserPage = page;
    page.on("download", (download) => void download.cancel().catch(() => undefined));
    page.on("framenavigated", (frame) => {
      if (frame !== page.mainFrame()) return;
      this.clickTokens.clear();
      this.publish();
    });
    page.on("close", () => {
      if (this.managedBrowserPage !== page) return;
      const replacement = this.managedBrowserContext?.pages().filter((candidate) => !candidate.isClosed()).at(-1);
      this.managedBrowserPage = replacement;
      if (replacement) this.attachManagedPage(replacement);
      else this.agentTarget = "embedded";
      this.clickTokens.clear();
      this.publish();
    });
    this.publish();
  }

  private async openManaged(value: string): Promise<void> {
    const target = resolveDesktopContextTarget(value);
    if (target.kind !== "local") {
      if (!this.externalAccess) throw new Error("Ative a navegação no painel Web antes de abrir páginas externas.");
      if (!await this.ensureExternalDomain(target.url)) throw new Error("A navegação externa foi cancelada.");
    }
    await this.ensureManagedBrowser();
    await this.gotoManaged(target.url);
  }

  private async gotoManaged(value: string): Promise<void> {
    const page = this.requireManagedPage();
    await page.goto(value, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.bringToFront();
    this.publish();
  }

  private async navigateAgent(action: "back" | "reload"): Promise<void> {
    if (this.agentTarget === "managed-browser") {
      const page = this.requireManagedPage();
      if (action === "back") await page.goBack({ waitUntil: "domcontentloaded", timeout: 15_000 }).catch(() => null);
      else await page.reload({ waitUntil: "domcontentloaded", timeout: 15_000 });
      await this.waitForAgentReady();
      this.publish();
      return;
    }
    await this.navigate(action);
    await this.waitForActiveTab();
  }

  private requireManagedPage(): Page {
    if (!this.managedBrowserPage || this.managedBrowserPage.isClosed()) throw new Error("Abra o navegador separado antes de usar esta ação.");
    return this.managedBrowserPage;
  }

  private async closeManagedBrowser(): Promise<void> {
    const context = this.managedBrowserContext;
    this.managedBrowserContext = undefined;
    this.managedBrowserPage = undefined;
    this.agentTarget = "embedded";
    this.clickTokens.clear();
    if (context) await context.close().catch(() => undefined);
    this.publish();
  }

  private updateTabNavigation(tab: ManagedTab): void {
    if (tab.view.webContents.isDestroyed()) return;
    tab.url = safeContextUrl(tab.view.webContents.getURL() || tab.url);
    tab.canGoBack = tab.view.webContents.navigationHistory.canGoBack();
    tab.canGoForward = tab.view.webContents.navigationHistory.canGoForward();
  }

  private layoutViews(): void {
    const host = this.getWindow();
    for (const tab of this.tabs.values()) {
      const active = Boolean(host && this.bounds?.visible && tab.id === this.activeTabId && this.bounds.width > 0 && this.bounds.height > 0);
      tab.view.setVisible(active);
      if (active && this.bounds && host) {
        tab.view.setBounds({ x: this.bounds.x, y: this.bounds.y, width: this.bounds.width, height: this.bounds.height });
        host.contentView.addChildView(tab.view);
      }
    }
  }

  private requireTab(id: string | undefined): ManagedTab {
    const tab = id ? this.tabs.get(id) : undefined;
    if (!tab) throw new Error("Nenhuma aba de contexto está ativa.");
    return tab;
  }

  private async agentSnapshot(): Promise<DesktopBrowserSnapshot> {
    await this.waitForAgentReady();
    const inspected = await this.executeActiveAgentJavaScript(`(() => {
      const attribute = ${JSON.stringify(AGENT_REFERENCE_ATTRIBUTE)};
      for (const element of document.querySelectorAll('[' + attribute + ']')) element.removeAttribute(attribute);
      const candidates = Array.from(document.querySelectorAll("a,button,input,textarea,select,summary,[role='button'],[role='link'],[role='checkbox'],[role='radio'],[tabindex]"));
      const visible = candidates.filter((element) => {
        const style = window.getComputedStyle(element);
        const bounds = element.getBoundingClientRect();
        return style.visibility !== 'hidden' && style.display !== 'none' && bounds.width > 0 && bounds.height > 0;
      }).slice(0, 160);
      const nameOf = (element) => {
        const labelledBy = element.getAttribute('aria-labelledby');
        const labelled = labelledBy ? labelledBy.split(/\\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ').trim() : '';
        const labels = 'labels' in element && element.labels?.length ? Array.from(element.labels).map((label) => label.textContent || '').join(' ').trim() : '';
        return (element.getAttribute('aria-label') || labelled || labels || element.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 240);
      };
      return {
        title: document.title.slice(0, 240),
        visibleText: (document.body?.innerText || '').replace(/\\n{3,}/g, '\\n\\n').slice(0, 12000),
        elements: visible.map((element, index) => {
          const ref = 'e' + (index + 1);
          element.setAttribute(attribute, ref);
          const value = typeof element.value === 'string' ? element.value : '';
          const autocomplete = (element.getAttribute('autocomplete') || '').toLowerCase();
          const protectedValue = element instanceof HTMLInputElement && (
            ['password','file','hidden'].includes(element.type.toLowerCase()) ||
            /(?:^|\\s)(?:cc-|current-password|new-password|one-time-code)/.test(autocomplete)
          );
          const selected = element instanceof HTMLSelectElement ? element.selectedOptions[0]?.textContent?.trim().slice(0, 240) : undefined;
          const options = element instanceof HTMLSelectElement ? Array.from(element.options).slice(0, 100).map((option) => ({
            value: option.value.slice(0, 500),
            label: (option.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 240),
          })) : undefined;
          return {
            ref,
            tag: element.tagName.toLowerCase(),
            role: element.getAttribute('role') || undefined,
            name: nameOf(element) || undefined,
            type: element instanceof HTMLInputElement || element instanceof HTMLButtonElement ? element.type : undefined,
            placeholder: element.getAttribute('placeholder')?.slice(0, 240) || undefined,
            autocomplete: autocomplete.slice(0, 120) || undefined,
            disabled: Boolean(element.disabled || element.getAttribute('aria-disabled') === 'true'),
            hasValue: Boolean(value),
            valueLength: protectedValue ? 0 : value.length,
            value: protectedValue ? undefined : value.slice(0, 1000) || undefined,
            checked: element instanceof HTMLInputElement && ['checkbox','radio'].includes(element.type.toLowerCase()) ? element.checked : undefined,
            selectedText: selected || undefined,
            options,
          };
        })
      };
    })()`) as { title?: unknown; visibleText?: unknown; elements?: unknown };
    const elements = Array.isArray(inspected.elements)
      ? inspected.elements.slice(0, 160).map(sanitizeBrowserElement).filter((element): element is NonNullable<typeof element> => Boolean(element))
      : [];
    const fallbackTitle = this.agentTarget === "managed-browser"
      ? await this.managedBrowserPage?.title().catch(() => "") || "Navegador separado"
      : this.requireTab(this.activeTabId).title;
    return {
      url: this.currentAgentUrl(),
      title: typeof inspected.title === "string" ? inspected.title.slice(0, 240) : fallbackTitle,
      visibleText: typeof inspected.visibleText === "string" ? inspected.visibleText.slice(0, 12_000) : "",
      elements,
    };
  }

  private async fillAgentField(ref: string, text: string): Promise<void> {
    await this.waitForAgentReady();
    const result = await this.executeActiveAgentJavaScript(`(() => {
      const element = document.querySelector('[${AGENT_REFERENCE_ATTRIBUTE}="' + ${JSON.stringify(ref)} + '"]');
      if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) return { ok: false, error: 'O campo não aceita preenchimento de texto.' };
      const type = element instanceof HTMLInputElement ? element.type.toLowerCase() : 'textarea';
      const autocomplete = (element.getAttribute('autocomplete') || '').toLowerCase();
      if (['password','file','hidden','submit','button','image','reset'].includes(type) || /(?:^|\\s)(?:cc-|current-password|new-password|one-time-code)/.test(autocomplete))
        return { ok: false, error: 'Este campo exige preenchimento manual por segurança.' };
      if (element.disabled || element.readOnly) return { ok: false, error: 'O campo está desabilitado ou é somente leitura.' };
      const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, ${JSON.stringify(text)});
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true };
    })()`) as { ok?: boolean; error?: string };
    if (!result?.ok) throw new Error(result?.error || "Não foi possível preencher o campo.");
    await delay(220);
  }

  private async selectAgentField(ref: string, value: string): Promise<void> {
    await this.waitForAgentReady();
    const result = await this.executeActiveAgentJavaScript(`(() => {
      const element = document.querySelector('[${AGENT_REFERENCE_ATTRIBUTE}="' + ${JSON.stringify(ref)} + '"]');
      if (!(element instanceof HTMLSelectElement)) return { ok: false, error: 'O elemento não é uma lista de opções.' };
      if (element.disabled) return { ok: false, error: 'A lista está desabilitada.' };
      if (!Array.from(element.options).some((option) => option.value === ${JSON.stringify(value)})) return { ok: false, error: 'A opção informada não existe.' };
      element.value = ${JSON.stringify(value)};
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true };
    })()`) as { ok?: boolean; error?: string };
    if (!result?.ok) throw new Error(result?.error || "Não foi possível selecionar a opção.");
    await delay(220);
  }

  private async describeAgentClick(ref: string): Promise<DesktopBrowserClickIntent> {
    await this.waitForAgentReady();
    const descriptor = await this.executeActiveAgentJavaScript(clickDescriptorScript(ref)) as Record<string, unknown> | undefined;
    if (!descriptor || descriptor.ok !== true) throw new Error(typeof descriptor?.error === "string" ? descriptor.error : "O controle não existe mais; inspecione a página novamente.");
    const token = randomUUID();
    const fingerprint = JSON.stringify(descriptor.fingerprint);
    this.clickTokens.set(token, {
      target: this.agentTarget,
      tabId: this.agentTarget === "embedded" ? this.requireTab(this.activeTabId).id : undefined,
      ref, fingerprint, expiresAt: Date.now() + 120_000
    });
    return {
      token,
      kind: descriptor.kind === "submit" || descriptor.kind === "button" || descriptor.kind === "selection" ? descriptor.kind : "navigation",
      label: typeof descriptor.label === "string" ? descriptor.label.slice(0, 240) : ref,
      pageUrl: this.currentAgentUrl(),
    };
  }

  private async performAgentClick(token: string): Promise<void> {
    const intent = this.clickTokens.get(token);
    this.clickTokens.delete(token);
    if (!intent || intent.expiresAt < Date.now()) throw new Error("A confirmação expirou; inspecione o controle novamente.");
    if (intent.target !== this.agentTarget) throw new Error("O destino do navegador mudou; inspecione o controle novamente.");
    if (this.agentTarget === "embedded" && this.requireTab(this.activeTabId).id !== intent.tabId)
      throw new Error("A aba ativa mudou; inspecione o controle novamente.");
    const result = await this.executeActiveAgentJavaScript(`(() => {
      const descriptor = (${clickDescriptorFunction.toString()})(${JSON.stringify(intent.ref)}, ${JSON.stringify(AGENT_REFERENCE_ATTRIBUTE)});
      if (!descriptor?.ok) return descriptor;
      if (JSON.stringify(descriptor.fingerprint) !== ${JSON.stringify(intent.fingerprint)}) return { ok: false, error: 'O controle mudou após a revisão; inspecione novamente.' };
      descriptor.element.click();
      return { ok: true };
    })()`, true) as { ok?: boolean; error?: string };
    if (!result?.ok) throw new Error(result?.error || "Não foi possível acionar o controle.");
    await delay(350);
    await this.waitForAgentReady();
  }

  private async waitForActiveTab(): Promise<void> {
    await this.waitForReady(this.requireTab(this.activeTabId));
  }

  private async waitForAgentReady(): Promise<void> {
    if (this.agentTarget === "managed-browser") {
      const page = this.requireManagedPage();
      await page.waitForLoadState("domcontentloaded", { timeout: 15_000 }).catch(() => undefined);
      if (page.isClosed()) throw new Error("O navegador separado foi fechado.");
      return;
    }
    await this.waitForActiveTab();
  }

  private executeActiveAgentJavaScript(code: string, userGesture = false): Promise<unknown> {
    if (this.agentTarget === "managed-browser") return this.requireManagedPage().evaluate(code);
    return this.executeAgentJavaScript(this.requireTab(this.activeTabId), code, userGesture);
  }

  private currentAgentUrl(): string {
    return this.agentTarget === "managed-browser"
      ? safeAgentUrl(this.requireManagedPage().url())
      : safeAgentUrl(this.requireTab(this.activeTabId).view.webContents.getURL() || this.requireTab(this.activeTabId).url);
  }

  private executeAgentJavaScript(tab: ManagedTab, code: string, userGesture = false): Promise<unknown> {
    return tab.view.webContents.executeJavaScriptInIsolatedWorld(AGENT_ISOLATED_WORLD, [{ code }], userGesture);
  }

  private async waitForReady(tab: ManagedTab): Promise<void> {
    const deadline = Date.now() + 15_000;
    while (tab.status === "loading" && Date.now() < deadline) await delay(100);
    if (tab.status === "failed") throw new Error(tab.error || "A página não terminou de carregar.");
    if (tab.view.webContents.isDestroyed()) throw new Error("A aba de contexto foi fechada.");
  }

  private publish(): void {
    this.onChange(this.snapshot());
  }
}

function clickDescriptorFunction(ref: string, attribute: string) {
  const element = document.querySelector(`[${attribute}="${ref}"]`) as HTMLElement | null;
  if (!element) return { ok: false, error: "O controle não existe mais; inspecione a página novamente." };
  const disabled = (element as HTMLButtonElement | HTMLInputElement).disabled || element.getAttribute("aria-disabled") === "true";
  if (disabled) return { ok: false, error: "O controle está desabilitado." };
  const tag = element.tagName.toLowerCase();
  const type = element instanceof HTMLInputElement || element instanceof HTMLButtonElement ? element.type.toLowerCase() : "";
  const label = (element.getAttribute("aria-label") || element.textContent || (element as HTMLInputElement).value || ref).replace(/\s+/g, " ").trim().slice(0, 240);
  const kind = (tag === "button" && type === "submit") || (tag === "input" && ["submit", "image"].includes(type))
    ? "submit"
    : tag === "button" || element.getAttribute("role") === "button"
      ? "button"
      : tag === "input" && ["checkbox", "radio"].includes(type)
        ? "selection"
        : "navigation";
  const href = element instanceof HTMLAnchorElement ? element.href : "";
  const form = (element as HTMLButtonElement | HTMLInputElement).form;
  const formAction = form?.action || "";
  const formMethod = form?.method || "";
  return { ok: true, element, kind, label, fingerprint: { tag, type, label, href, formAction, formMethod } };
}

function clickDescriptorScript(ref: string): string {
  return `(() => { const descriptor = (${clickDescriptorFunction.toString()})(${JSON.stringify(ref)}, ${JSON.stringify(AGENT_REFERENCE_ATTRIBUTE)}); if (descriptor?.element) delete descriptor.element; return descriptor; })()`;
}

function clampInteger(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, Number.isFinite(value) ? Math.round(value) : 0));
}

function safeContextUrl(value: string): string {
  try {
    const url = new URL(value);
    url.username = "";
    url.password = "";
    return url.toString().slice(0, 2_048);
  } catch {
    return "about:blank";
  }
}

function safeAgentUrl(value: string): string {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`.slice(0, 2_048);
  } catch {
    return "about:blank";
  }
}

function sanitizeBrowserElement(value: unknown): DesktopBrowserSnapshot["elements"][number] | undefined {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.ref !== "string" || !/^e\d+$/.test(record.ref) || typeof record.tag !== "string") return undefined;
  const optionalText = (field: string, maximum: number): string | undefined => {
    const candidate = record[field];
    return typeof candidate === "string" && candidate ? candidate.slice(0, maximum) : undefined;
  };
  return {
    ref: record.ref,
    tag: record.tag.toLowerCase().slice(0, 32),
    role: optionalText("role", 80),
    name: optionalText("name", 240),
    type: optionalText("type", 80),
    placeholder: optionalText("placeholder", 240),
    autocomplete: optionalText("autocomplete", 120),
    disabled: record.disabled === true,
    hasValue: record.hasValue === true,
    valueLength: typeof record.valueLength === "number" && Number.isFinite(record.valueLength)
      ? clampInteger(record.valueLength, 0, 1_000_000)
      : 0,
    value: optionalText("value", 1_000),
    checked: typeof record.checked === "boolean" ? record.checked : undefined,
    selectedText: optionalText("selectedText", 240),
    options: Array.isArray(record.options) ? record.options.slice(0, 100).flatMap((option) => {
      if (!option || typeof option !== "object") return [];
      const item = option as Record<string, unknown>;
      if (typeof item.value !== "string" || typeof item.label !== "string") return [];
      return [{ value: item.value.slice(0, 500), label: item.label.slice(0, 240) }];
    }) : undefined,
  };
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function singleLineError(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).replace(/[\r\n\t]+/g, " ").slice(0, 240);
}
