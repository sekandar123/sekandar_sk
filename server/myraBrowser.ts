import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { chromium, type BrowserContext, type CDPSession, type Page } from 'playwright';
import { WebSocket } from 'ws';

export interface BrowserTabSummary {
  id: string;
  title: string;
  url: string;
  active: boolean;
}

export interface BrowserSnapshot {
  running: boolean;
  loading: boolean;
  activeTabId: string | null;
  activeUrl: string;
  activeTitle: string;
  canGoBack: boolean;
  canGoForward: boolean;
  tabs: BrowserTabSummary[];
  lastError: string | null;
}

interface InternalTab {
  id: string;
  page: Page;
  cdp: CDPSession | null;
  title: string;
  url: string;
  screencasting: boolean;
}

const PROFILE_DIR = path.resolve(process.cwd(), '.myra-chrome-profile');
const VIEWPORT = { width: 1280, height: 720 };
const DEFAULT_HOME_URL = 'https://www.google.com';

const BROWSER_CLIENTS = new Set<WebSocket>();
let browserContext: BrowserContext | null = null;
let startPromise: Promise<void> | null = null;
let isShuttingDown = false;
let tabs: InternalTab[] = [];
let activeTabId: string | null = null;
let lastFrameDataUrl: string | null = null;
let lastScreencastAt = 0;
let fallbackCaptureTimer: ReturnType<typeof setInterval> | null = null;
let fallbackCaptureInFlight = false;
let lastError: string | null = null;
let isLoading = false;

function isExecutableFile(filePath: string): boolean {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function resolveChromiumExecutablePath(): string | undefined {
  const envCandidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    process.env.CHROME_EXECUTABLE_PATH,
  ].filter((v): v is string => Boolean(v && v.trim()));

  for (const candidate of envCandidates) {
    if (isExecutableFile(candidate.trim())) {
      return candidate.trim();
    }
  }

  try {
    const defaultPath = chromium.executablePath();
    if (defaultPath && isExecutableFile(defaultPath)) {
      return undefined; // Let Playwright use its native matching executable
    }
  } catch {
    // Ignore executablePath lookup error and scan fallback locations
  }

  const staticCandidates = [
    '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
  ];
  for (const candidate of staticCandidates) {
    if (isExecutableFile(candidate)) {
      return candidate;
    }
  }

  const playwrightRoots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    '/ms-playwright',
    path.join(process.env.HOME || '', '.cache', 'ms-playwright'),
  ].filter((v): v is string => Boolean(v && v.trim()));

  const binaryNames = ['chrome', 'chromium', 'chrome-headless-shell'];
  for (const root of playwrightRoots) {
    try {
      if (!fs.existsSync(root)) continue;
      const dirs = fs.readdirSync(root);
      // Prefer full chromium over headless shell if both are present
      dirs.sort((a, b) => {
        const aShell = a.includes('headless') ? 1 : 0;
        const bShell = b.includes('headless') ? 1 : 0;
        return aShell - bShell;
      });
      for (const dir of dirs) {
        if (!dir.startsWith('chromium')) continue;
        const base = path.join(root, dir);
        const subDirs = fs.readdirSync(base).filter((s) => s.startsWith('chrome-'));
        for (const sub of subDirs) {
          for (const binName of binaryNames) {
            const fullPath = path.join(base, sub, binName);
            if (isExecutableFile(fullPath)) {
              return fullPath;
            }
          }
        }
      }
    } catch {
      // Ignore unreadable directory
    }
  }

  return undefined;
}

function cleanupStaleProfileLocks(profileDir: string): void {
  const lockFiles = ['SingletonLock', 'SingletonCookie', 'SingletonSocket'];
  for (const name of lockFiles) {
    const target = path.join(profileDir, name);
    try {
      fs.rmSync(target, { force: true });
    } catch {
      // Ignore lock cleanup failure
    }
  }
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, '').trim().toLowerCase();
  if (!clean) return true;
  if (clean === '::1' || clean === '::' || clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) {
    return true;
  }
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

export async function validateSafeBrowserUrl(rawInput: string): Promise<string> {
  const trimmed = rawInput.trim();
  if (!trimmed) return DEFAULT_HOME_URL;

  // Reject explicit non-HTTP schemes immediately
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:/i.test(trimmed)) {
    throw new Error('Only http:// and https:// web addresses are permitted in MYRA Chrome.');
  }

  let candidate = trimmed;
  const looksLikeUrl =
    /^https?:\/\//i.test(candidate) ||
    (!/\s/.test(candidate) && /\.[a-z]{2,}(:\d+)?(\/|$)/i.test(candidate));

  if (!looksLikeUrl) {
    return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
  }

  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  const parsed = new URL(candidate);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are permitted.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Access to local or internal network hostnames is blocked.');
  }

  if (net.isIP(hostname) && isPrivateOrLoopbackIp(hostname)) {
    throw new Error('Access to private or loopback IP addresses is blocked.');
  }

  try {
    const resolved = await dns.lookup(hostname, { all: true });
    for (const entry of resolved) {
      if (isPrivateOrLoopbackIp(entry.address)) {
        throw new Error('Destination resolves to a blocked private or loopback address.');
      }
    }
  } catch (err) {
    if (err instanceof Error && /blocked/i.test(err.message)) {
      throw err;
    }
    // Let Chromium surface genuine DNS resolution errors cleanly on the page
  }

  return parsed.toString();
}

export function getBrowserSnapshot(): BrowserSnapshot {
  const active = tabs.find((t) => t.id === activeTabId) ?? tabs[0] ?? null;
  return {
    running: Boolean(browserContext),
    loading: isLoading,
    activeTabId: active?.id ?? null,
    activeUrl: active?.url ?? '',
    activeTitle: active?.title ?? 'MYRA Chrome',
    canGoBack: Boolean(active),
    canGoForward: Boolean(active),
    tabs: tabs.map((t) => ({
      id: t.id,
      title: t.title || 'New Tab',
      url: t.url || 'about:blank',
      active: t.id === (active?.id ?? null),
    })),
    lastError,
  };
}

function broadcastState(): void {
  const payload = JSON.stringify({
    type: 'browserState',
    snapshot: getBrowserSnapshot(),
  });
  for (const client of BROWSER_CLIENTS) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

function broadcastFrame(tabId: string, dataUrl: string): void {
  lastFrameDataUrl = dataUrl;
  lastScreencastAt = Date.now();
  const payload = JSON.stringify({
    type: 'browserFrame',
    tabId,
    dataUrl,
    width: VIEWPORT.width,
    height: VIEWPORT.height,
  });
  for (const client of BROWSER_CLIENTS) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

function stopFallbackCaptureLoop(): void {
  if (fallbackCaptureTimer) {
    clearInterval(fallbackCaptureTimer);
    fallbackCaptureTimer = null;
  }
}

function ensureFallbackCaptureLoop(): void {
  if (fallbackCaptureTimer || BROWSER_CLIENTS.size === 0) return;
  fallbackCaptureTimer = setInterval(() => {
    if (!browserContext || BROWSER_CLIENTS.size === 0) {
      stopFallbackCaptureLoop();
      return;
    }
    if (fallbackCaptureInFlight) return;
    if (Date.now() - lastScreencastAt < 1200) return;
    const active = getActiveTab();
    if (!active) return;

    fallbackCaptureInFlight = true;
    void active.page
      .screenshot({ type: 'jpeg', quality: 68 })
      .then((shot) => {
        if (active.id === activeTabId && BROWSER_CLIENTS.size > 0) {
          broadcastFrame(active.id, `data:image/jpeg;base64,${shot.toString('base64')}`);
        }
      })
      .catch(() => {
        // Ignore transient screenshot error during navigation
      })
      .finally(() => {
        fallbackCaptureInFlight = false;
      });
  }, 1100);
}

async function stopScreencast(tab: InternalTab): Promise<void> {
  if (!tab.screencasting || !tab.cdp) return;
  tab.screencasting = false;
  try {
    await tab.cdp.send('Page.stopScreencast');
  } catch {
    // Ignore closed page CDP errors
  }
}

async function startScreencast(tab: InternalTab): Promise<void> {
  if (!tab.cdp) {
    try {
      tab.cdp = await tab.page.context().newCDPSession(tab.page);
      tab.cdp.on('Page.screencastFrame', async (ev: { data: string; sessionId: number }) => {
        try {
          await tab.cdp?.send('Page.screencastFrameAck', {
            sessionId: ev.sessionId,
          });
        } catch {
          // Ignore ack errors if tab closed
        }
        if (tab.id === activeTabId && BROWSER_CLIENTS.size > 0) {
          broadcastFrame(tab.id, `data:image/jpeg;base64,${ev.data}`);
        }
      });
    } catch {
      tab.cdp = null;
    }
  }

  if (tab.cdp && !tab.screencasting && BROWSER_CLIENTS.size > 0) {
    tab.screencasting = true;
    try {
      await tab.cdp.send('Page.startScreencast', {
        format: 'jpeg',
        quality: 74,
        maxWidth: VIEWPORT.width,
        maxHeight: VIEWPORT.height,
        everyNthFrame: 1,
      });
    } catch {
      tab.screencasting = false;
    }
  }

  if (BROWSER_CLIENTS.size > 0) {
    ensureFallbackCaptureLoop();
  }

  try {
    const shot = await tab.page.screenshot({ type: 'jpeg', quality: 72 });
    if (tab.id === activeTabId) {
      broadcastFrame(tab.id, `data:image/jpeg;base64,${shot.toString('base64')}`);
    }
  } catch {
    // Ignore snapshot race during initial load
  }
}

function attachTabListeners(tab: InternalTab): void {
  const { page } = tab;
  page.on('load', async () => {
    isLoading = false;
    tab.url = page.url();
    try {
      tab.title = (await page.title()) || tab.url;
    } catch {
      tab.title = tab.url;
    }
    broadcastState();
  });

  page.on('framenavigated', async (frame) => {
    if (frame !== page.mainFrame()) return;
    tab.url = frame.url();
    try {
      tab.title = (await page.title()) || tab.url;
    } catch {
      // Ignore transient navigation title read error
    }
    broadcastState();
  });

  page.on('close', () => {
    tabs = tabs.filter((t) => t.id !== tab.id);
    if (activeTabId === tab.id) {
      const next = tabs[tabs.length - 1] ?? null;
      activeTabId = next?.id ?? null;
      if (next) {
        void startScreencast(next);
      }
    }
    broadcastState();
  });
}

async function registerPageAsTab(page: Page, makeActive = true): Promise<InternalTab> {
  const tab: InternalTab = {
    id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    page,
    cdp: null,
    title: 'New Tab',
    url: page.url() || 'about:blank',
    screencasting: false,
  };
  tabs.push(tab);
  attachTabListeners(tab);
  if (makeActive) {
    await activateTab(tab.id);
  }
  return tab;
}

async function activateTab(tabId: string): Promise<InternalTab | null> {
  const next = tabs.find((t) => t.id === tabId);
  if (!next) return null;

  for (const t of tabs) {
    if (t.id !== next.id && t.screencasting) {
      await stopScreencast(t);
    }
  }
  activeTabId = next.id;
  try {
    await next.page.bringToFront();
  } catch {
    // Ignore bringToFront error
  }
  await startScreencast(next);
  broadcastState();
  return next;
}

function getActiveTab(): InternalTab | null {
  return tabs.find((t) => t.id === activeTabId) ?? tabs[0] ?? null;
}

export async function ensureBrowserStarted(initialUrl?: string): Promise<BrowserSnapshot> {
  if (browserContext) {
    if (initialUrl) {
      await navigateActiveTab(initialUrl);
    }
    return getBrowserSnapshot();
  }
  if (startPromise) {
    await startPromise;
    if (initialUrl) {
      await navigateActiveTab(initialUrl);
    }
    return getBrowserSnapshot();
  }

  startPromise = (async () => {
    try {
      isShuttingDown = false;
      lastError = null;
      fs.mkdirSync(PROFILE_DIR, { recursive: true });
      cleanupStaleProfileLocks(PROFILE_DIR);

      const executablePath = resolveChromiumExecutablePath();
      const ctx = await chromium.launchPersistentContext(PROFILE_DIR, {
        ...(executablePath ? { executablePath } : {}),
        headless: true,
        viewport: VIEWPORT,
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-blink-features=AutomationControlled',
        ],
      });

      // Block top-level requests/redirects to localhost, metadata IP, or non-HTTP(S) schemes
      await ctx.route('**/*', async (route) => {
        const req = route.request();
        const urlStr = req.url();
        if (
          urlStr.startsWith('about:') ||
          urlStr.startsWith('blob:') ||
          urlStr.startsWith('data:') ||
          urlStr.startsWith('chrome-error:')
        ) {
          await route.continue();
          return;
        }
        try {
          const parsed = new URL(urlStr);
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            await route.abort();
            return;
          }
          const host = parsed.hostname.toLowerCase();
          if (
            host === 'localhost' ||
            host.endsWith('.localhost') ||
            host.endsWith('.local') ||
            host.endsWith('.internal') ||
            (net.isIP(host) && isPrivateOrLoopbackIp(host))
          ) {
            await route.abort();
            return;
          }
        } catch {
          await route.abort();
          return;
        }
        await route.continue();
      });

      ctx.on('page', async (newPage) => {
        if (isShuttingDown) return;
        await registerPageAsTab(newPage, true);
      });

      ctx.on('close', () => {
        stopFallbackCaptureLoop();
        browserContext = null;
        tabs = [];
        activeTabId = null;
        lastFrameDataUrl = null;
        isLoading = false;
        broadcastState();
      });

      browserContext = ctx;
      const existingPages = ctx.pages();
      const firstPage = existingPages[0] ?? (await ctx.newPage());
      const firstTab = await registerPageAsTab(firstPage, true);

      const startTarget = initialUrl
        ? await validateSafeBrowserUrl(initialUrl)
        : DEFAULT_HOME_URL;
      isLoading = true;
      broadcastState();
      await firstTab.page.goto(startTarget, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch((err) => {
        lastError = err instanceof Error ? err.message : 'Navigation failed.';
      });
      isLoading = false;
      firstTab.url = firstTab.page.url();
      firstTab.title = (await firstTab.page.title().catch(() => '')) || firstTab.url;
      await startScreencast(firstTab);
      broadcastState();
    } catch (err) {
      lastError =
        err instanceof Error ? err.message : 'Failed to launch MYRA Chrome.';
      browserContext = null;
      tabs = [];
      activeTabId = null;
      broadcastState();
      throw err;
    } finally {
      startPromise = null;
    }
  })();

  await startPromise;
  return getBrowserSnapshot();
}

export async function closeBrowserSession(): Promise<BrowserSnapshot> {
  isShuttingDown = true;
  stopFallbackCaptureLoop();
  if (browserContext) {
    try {
      await browserContext.close();
    } catch {
      // Ignore close error
    }
  }
  browserContext = null;
  tabs = [];
  activeTabId = null;
  lastFrameDataUrl = null;
  isLoading = false;
  lastError = null;
  broadcastState();
  return getBrowserSnapshot();
}

export async function navigateActiveTab(rawInput: string): Promise<BrowserSnapshot> {
  const safeUrl = await validateSafeBrowserUrl(rawInput);
  if (!browserContext) {
    return ensureBrowserStarted(safeUrl);
  }
  let tab = getActiveTab();
  if (!tab) {
    const page = await browserContext.newPage();
    tab = await registerPageAsTab(page, true);
  }
  lastError = null;
  isLoading = true;
  broadcastState();
  try {
    await tab.page.goto(safeUrl, { waitUntil: 'domcontentloaded', timeout: 22000 });
    tab.url = tab.page.url();
    tab.title = (await tab.page.title().catch(() => '')) || tab.url;
  } catch (err) {
    lastError = err instanceof Error ? err.message : 'Navigation timed out.';
  } finally {
    isLoading = false;
    await startScreencast(tab);
    broadcastState();
  }
  return getBrowserSnapshot();
}

export async function openNewTab(rawInput?: string): Promise<BrowserSnapshot> {
  if (!browserContext) {
    return ensureBrowserStarted(rawInput);
  }
  if (tabs.length >= 8) {
    throw new Error('Maximum of 8 open browser tabs reached. Close an older tab first.');
  }
  const safeUrl = rawInput ? await validateSafeBrowserUrl(rawInput) : DEFAULT_HOME_URL;
  const page = await browserContext.newPage();
  const tab = await registerPageAsTab(page, true);
  isLoading = true;
  broadcastState();
  try {
    await tab.page.goto(safeUrl, { waitUntil: 'domcontentloaded', timeout: 22000 });
    tab.url = tab.page.url();
    tab.title = (await tab.page.title().catch(() => '')) || tab.url;
  } catch (err) {
    lastError = err instanceof Error ? err.message : 'Failed to load new tab.';
  } finally {
    isLoading = false;
    await startScreencast(tab);
    broadcastState();
  }
  return getBrowserSnapshot();
}

export async function switchBrowserTab(tabId: string): Promise<BrowserSnapshot> {
  await activateTab(tabId);
  return getBrowserSnapshot();
}

export async function closeBrowserTab(tabId: string): Promise<BrowserSnapshot> {
  const target = tabs.find((t) => t.id === tabId);
  if (!target) return getBrowserSnapshot();
  await stopScreencast(target);
  try {
    await target.page.close();
  } catch {
    // Ignore close error
  }
  if (tabs.length === 0 && browserContext) {
    await openNewTab(DEFAULT_HOME_URL);
  }
  return getBrowserSnapshot();
}

export async function browserNavCommand(
  cmd: 'back' | 'forward' | 'reload' | 'home'
): Promise<BrowserSnapshot> {
  if (!browserContext) {
    return ensureBrowserStarted(DEFAULT_HOME_URL);
  }
  const tab = getActiveTab();
  if (!tab) return getBrowserSnapshot();
  lastError = null;
  isLoading = true;
  broadcastState();
  try {
    if (cmd === 'back') await tab.page.goBack({ waitUntil: 'domcontentloaded', timeout: 12000 }).catch(() => null);
    if (cmd === 'forward') await tab.page.goForward({ waitUntil: 'domcontentloaded', timeout: 12000 }).catch(() => null);
    if (cmd === 'reload') await tab.page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => null);
    if (cmd === 'home') await tab.page.goto(DEFAULT_HOME_URL, { waitUntil: 'domcontentloaded', timeout: 15000 });
    tab.url = tab.page.url();
    tab.title = (await tab.page.title().catch(() => '')) || tab.url;
  } catch (err) {
    lastError = err instanceof Error ? err.message : 'Navigation failed.';
  } finally {
    isLoading = false;
    await startScreencast(tab);
    broadcastState();
  }
  return getBrowserSnapshot();
}

export async function dispatchBrowserInput(msg: {
  action: 'click' | 'dblclick' | 'rightclick' | 'wheel' | 'type' | 'press';
  x?: number;
  y?: number;
  deltaX?: number;
  deltaY?: number;
  text?: string;
  key?: string;
}): Promise<void> {
  const tab = getActiveTab();
  if (!tab) return;
  const x = Math.max(0, Math.min(VIEWPORT.width, Math.round(Number(msg.x ?? 0))));
  const y = Math.max(0, Math.min(VIEWPORT.height, Math.round(Number(msg.y ?? 0))));

  try {
    if (msg.action === 'click') {
      await tab.page.mouse.click(x, y);
    } else if (msg.action === 'dblclick') {
      await tab.page.mouse.dblclick(x, y);
    } else if (msg.action === 'rightclick') {
      await tab.page.mouse.click(x, y, { button: 'right' });
    } else if (msg.action === 'wheel') {
      const dx = Math.max(-1200, Math.min(1200, Number(msg.deltaX ?? 0)));
      const dy = Math.max(-1200, Math.min(1200, Number(msg.deltaY ?? 0)));
      await tab.page.mouse.wheel(dx, dy);
    } else if (msg.action === 'type' && typeof msg.text === 'string' && msg.text.length > 0) {
      await tab.page.keyboard.type(msg.text.slice(0, 500));
    } else if (msg.action === 'press' && typeof msg.key === 'string' && msg.key.length > 0) {
      await tab.page.keyboard.press(msg.key.slice(0, 40));
    }
    if (Date.now() - lastScreencastAt > 250 && tab.id === activeTabId && BROWSER_CLIENTS.size > 0) {
      const shot = await tab.page.screenshot({ type: 'jpeg', quality: 68 }).catch(() => null);
      if (shot && tab.id === activeTabId) {
        broadcastFrame(tab.id, `data:image/jpeg;base64,${shot.toString('base64')}`);
      }
    }
  } catch {
    // Ignore transient input errors during page transitions
  }
}

export function registerBrowserUiClient(ws: WebSocket): void {
  BROWSER_CLIENTS.add(ws);
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(
      JSON.stringify({
        type: 'browserState',
        snapshot: getBrowserSnapshot(),
      })
    );
    if (lastFrameDataUrl && activeTabId) {
      ws.send(
        JSON.stringify({
          type: 'browserFrame',
          tabId: activeTabId,
          dataUrl: lastFrameDataUrl,
          width: VIEWPORT.width,
          height: VIEWPORT.height,
        })
      );
    }
  }

  const active = getActiveTab();
  if (active) {
    void startScreencast(active);
  }

  ws.on('message', (raw) => {
    try {
      const parsed = JSON.parse(raw.toString()) as {
        type?: string;
        action?: 'click' | 'dblclick' | 'rightclick' | 'wheel' | 'type' | 'press';
        x?: number;
        y?: number;
        deltaX?: number;
        deltaY?: number;
        text?: string;
        key?: string;
      };
      if (parsed.type === 'input' && parsed.action) {
        void dispatchBrowserInput({
          action: parsed.action,
          x: parsed.x,
          y: parsed.y,
          deltaX: parsed.deltaX,
          deltaY: parsed.deltaY,
          text: parsed.text,
          key: parsed.key,
        });
      }
    } catch {
      // Ignore malformed input packets
    }
  });

  const onDisconnect = () => {
    BROWSER_CLIENTS.delete(ws);
    if (BROWSER_CLIENTS.size === 0) {
      stopFallbackCaptureLoop();
      for (const t of tabs) {
        void stopScreencast(t);
      }
    }
  };
  ws.on('close', onDisconnect);
  ws.on('error', onDisconnect);
}
