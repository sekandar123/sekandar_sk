import React, { useMemo, useState } from 'react';
import { authorizedFetch as fetch } from '../../services/DeviceAuthService';
import { safeParseJsonBody } from '../../utils/safeFetchJson';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkPlus,
  ExternalLink,
  Globe,
  History,
  Home,
  Laptop,
  Plus,
  RotateCw,
  Search,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { AGENT_REGISTRY, type AgentId } from '../../types/agents';
import type {
  AgentPersonalSettings,
  WorkspaceBrowserState,
  WorkspaceBrowserTab,
} from '../../types/agentWorkspace';

interface AgentPersonalBrowserProps {
  agentId: AgentId;
  browser: WorkspaceBrowserState;
  settings: AgentPersonalSettings;
  laptopBridgeConnected: boolean;
  onChangeBrowser: (next: WorkspaceBrowserState) => void;
  onChangeSettings: (next: AgentPersonalSettings) => void;
}

interface SearchResultItem {
  title: string;
  url: string;
  snippet: string;
}

function normalizeUrl(raw: string, engine: WorkspaceBrowserState['searchEngine']): { url: string; isSearch: boolean; query?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { url: 'https://en.wikipedia.org/wiki/Main_Page', isSearch: false };
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return { url: trimmed, isSearch: false };
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed) && !trimmed.includes(' ')) {
    return { url: `https://${trimmed}`, isSearch: false };
  }
  const encoded = encodeURIComponent(trimmed);
  if (engine === 'bing') {
    return { url: `https://www.bing.com/search?q=${encoded}`, isSearch: true, query: trimmed };
  }
  if (engine === 'wikipedia') {
    return { url: `https://en.wikipedia.org/w/index.php?search=${encoded}`, isSearch: true, query: trimmed };
  }
  return { url: `https://html.duckduckgo.com/html/?q=${encoded}`, isSearch: true, query: trimmed };
}

function titleFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const cleanPath = parsed.pathname.replace(/\/+$/, '').split('/').filter(Boolean).pop();
    if (cleanPath && cleanPath.length < 32) {
      return `${parsed.hostname.replace(/^www\./, '')} / ${decodeURIComponent(cleanPath)}`;
    }
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return url.slice(0, 28) || 'New Tab';
  }
}

export const AgentPersonalBrowser: React.FC<AgentPersonalBrowserProps> = ({
  agentId,
  browser,
  settings,
  laptopBridgeConnected,
  onChangeBrowser,
  onChangeSettings,
}) => {
  const agent = AGENT_REGISTRY[agentId];
  const accent = settings.appearance.accentHex || agent.theme.accentHex;

  const activeTab = useMemo(
    () => browser.tabs.find((t) => t.id === browser.activeTabId) || browser.tabs[0],
    [browser.tabs, browser.activeTabId]
  );

  const [urlInput, setUrlInput] = useState(activeTab?.url || browser.homeUrl);
  const [showHistory, setShowHistory] = useState(false);
  const [showBookmarks, setShowBookmarks] = useState(true);
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [searchStatus, setSearchStatus] = useState<string | null>(null);
  const [bridgeStatus, setBridgeStatus] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [newBmTitle, setNewBmTitle] = useState('');
  const [newBmUrl, setNewBmUrl] = useState('');
  const [showAddBookmark, setShowAddBookmark] = useState(false);

  React.useEffect(() => {
    if (activeTab?.url) {
      setUrlInput(activeTab.url);
    }
  }, [activeTab?.id, activeTab?.url]);

  const updateActiveTab = (updater: (tab: WorkspaceBrowserTab) => WorkspaceBrowserTab, addHistoryEntry?: { title: string; url: string }) => {
    if (!activeTab) return;
    const nextTabs = browser.tabs.map((t) => (t.id === activeTab.id ? updater(t) : t));
    const nextHistory = addHistoryEntry
      ? [
          {
            id: `${agentId}-bh-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            title: addHistoryEntry.title,
            url: addHistoryEntry.url,
            visitedAt: Date.now(),
          },
          ...browser.history,
        ].slice(0, 80)
      : browser.history;
    onChangeBrowser({
      ...browser,
      tabs: nextTabs,
      history: nextHistory,
    });
  };

  const navigateTo = async (rawTarget: string) => {
    const normalized = normalizeUrl(rawTarget, settings.browser.searchEngine);
    setUrlInput(normalized.url);
    setBridgeStatus(null);
    const label = normalized.isSearch ? `Search: ${normalized.query}` : titleFromUrl(normalized.url);

    updateActiveTab(
      (tab) => {
        const sliced = tab.history.slice(0, tab.historyIndex + 1);
        const nextHist = sliced[sliced.length - 1] === normalized.url ? sliced : [...sliced, normalized.url];
        return {
          ...tab,
          title: label,
          url: normalized.url,
          history: nextHist,
          historyIndex: nextHist.length - 1,
        };
      },
      { title: label, url: normalized.url }
    );

    if (normalized.isSearch && normalized.query) {
      setSearchStatus('Searching web...');
      try {
        const resp = await fetch('/api/tools/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: normalized.query, maxResults: 6 }),
        });
        if (resp.ok) {
          const data =
            (await safeParseJsonBody<{
              results?: Array<{ title?: string; url?: string; link?: string; snippet?: string; description?: string }>;
              answer?: string;
            }>(resp)) ?? {};
          const items: SearchResultItem[] = (data.results || [])
            .map((r) => ({
              title: r.title || r.url || r.link || 'Result',
              url: r.url || r.link || normalized.url,
              snippet: r.snippet || r.description || '',
            }))
            .filter((r) => /^https?:\/\//i.test(r.url));
          setSearchResults(items);
          setSearchStatus(
            items.length > 0
              ? `Found ${items.length} results for "${normalized.query}"`
              : data.answer || `No live snippets returned. Use external preview or adjust query.`
          );
        } else {
          setSearchResults([]);
          setSearchStatus('Search endpoint unavailable; showing direct URL.');
        }
      } catch {
        setSearchResults([]);
        setSearchStatus('Unable to reach search endpoint right now.');
      }
    } else {
      setSearchResults([]);
      setSearchStatus(null);
    }
  };

  const handleNewTab = (initialUrl?: string) => {
    const target = initialUrl || settings.browser.homeUrl || browser.homeUrl;
    const id = `${agentId}-tab-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const tab: WorkspaceBrowserTab = {
      id,
      title: titleFromUrl(target),
      url: target,
      history: [target],
      historyIndex: 0,
      createdAt: Date.now(),
    };
    onChangeBrowser({
      ...browser,
      tabs: [...browser.tabs, tab],
      activeTabId: id,
    });
    setUrlInput(target);
    setSearchResults([]);
    setSearchStatus(null);
  };

  const handleCloseTab = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (browser.tabs.length <= 1) return;
    const remaining = browser.tabs.filter((t) => t.id !== id);
    const nextActive = browser.activeTabId === id ? remaining[remaining.length - 1].id : browser.activeTabId;
    onChangeBrowser({ ...browser, tabs: remaining, activeTabId: nextActive });
  };

  const handleBack = () => {
    if (!activeTab || activeTab.historyIndex <= 0) return;
    const nextIdx = activeTab.historyIndex - 1;
    const url = activeTab.history[nextIdx];
    setUrlInput(url);
    updateActiveTab((tab) => ({
      ...tab,
      url,
      title: titleFromUrl(url),
      historyIndex: nextIdx,
    }));
  };

  const handleForward = () => {
    if (!activeTab || activeTab.historyIndex >= activeTab.history.length - 1) return;
    const nextIdx = activeTab.historyIndex + 1;
    const url = activeTab.history[nextIdx];
    setUrlInput(url);
    updateActiveTab((tab) => ({
      ...tab,
      url,
      title: titleFromUrl(url),
      historyIndex: nextIdx,
    }));
  };

  const handleAddBookmarkCurrent = () => {
    if (!activeTab) return;
    const exists = browser.bookmarks.some((b) => b.url === activeTab.url);
    if (exists) return;
    onChangeBrowser({
      ...browser,
      bookmarks: [
        ...browser.bookmarks,
        {
          id: `${agentId}-bm-${Date.now()}`,
          title: activeTab.title || titleFromUrl(activeTab.url),
          url: activeTab.url,
          category: 'Saved',
        },
      ],
    });
  };

  const handleAddCustomBookmark = () => {
    const cleanTitle = newBmTitle.trim();
    const cleanUrl = newBmUrl.trim();
    if (!cleanTitle || !cleanUrl) return;
    const url = /^https?:\/\//i.test(cleanUrl) ? cleanUrl : `https://${cleanUrl}`;
    onChangeBrowser({
      ...browser,
      bookmarks: [
        ...browser.bookmarks,
        {
          id: `${agentId}-bm-${Date.now()}`,
          title: cleanTitle,
          url,
          category: 'Custom',
        },
      ],
    });
    setNewBmTitle('');
    setNewBmUrl('');
    setShowAddBookmark(false);
  };

  const handleRemoveBookmark = (id: string) => {
    onChangeBrowser({
      ...browser,
      bookmarks: browser.bookmarks.filter((b) => b.id !== id),
    });
  };

  const handleOpenViaDesktopBridge = async () => {
    if (!settings.permissions.allowBrowserTools) {
      setBridgeStatus('Browser automation is disabled in Settings → Permissions.');
      return;
    }
    if (!activeTab) return;
    setBridgeStatus('Sending URL to desktop browser bridge...');
    try {
      const resp = await fetch('/api/browser/navigate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: activeTab.url, agentId }),
      });
      if (resp.ok) {
        setBridgeStatus(`Sent "${activeTab.url}" to desktop browser.`);
      } else {
        const data = await safeParseJsonBody<{ error?: string }>(resp);
        setBridgeStatus(data?.error || 'Desktop browser bridge not connected.');
      }
    } catch {
      setBridgeStatus('Desktop browser bridge unreachable.');
    }
  };

  const isCurrentBookmarked = Boolean(
    activeTab && browser.bookmarks.some((b) => b.url === activeTab.url)
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#080c16] text-slate-100">
      {/* Tab strip */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-white/10 bg-[#0c1220] px-3 pt-2">
        {browser.tabs.map((tab) => {
          const isActive = tab.id === activeTab?.id;
          return (
            <div
              key={tab.id}
              onClick={() => onChangeBrowser({ ...browser, activeTabId: tab.id })}
              className={`group flex min-w-[120px] max-w-[200px] cursor-pointer items-center gap-2 rounded-t-lg border-x border-t px-3 py-1.5 text-xs transition ${
                isActive
                  ? 'border-white/15 bg-[#080c16] text-white'
                  : 'border-transparent bg-white/[0.03] text-slate-400 hover:bg-white/[0.07] hover:text-slate-200'
              }`}
              style={isActive ? { borderTopColor: accent, borderTopWidth: '2px' } : undefined}
            >
              <Globe className="h-3 w-3 shrink-0" style={isActive ? { color: accent } : undefined} />
              <span className="truncate">{tab.title || 'New Tab'}</span>
              {browser.tabs.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => handleCloseTab(tab.id, e)}
                  className="ml-auto rounded p-0.5 text-slate-500 hover:bg-white/10 hover:text-white"
                  aria-label="Close tab"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => handleNewTab()}
          className="mb-1 ml-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white"
          title="New tab"
          aria-label="New tab"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <div className="ml-auto mb-1 hidden items-center gap-1.5 pr-1 text-[11px] text-slate-400 sm:flex">
          <Shield className="h-3 w-3" style={{ color: accent }} />
          <span>{agent.name} Isolated Profile</span>
        </div>
      </div>

      {/* Navigation bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#0b101d] px-3 py-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleBack}
            disabled={!activeTab || activeTab.historyIndex <= 0}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 disabled:opacity-30"
            title="Back"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleForward}
            disabled={!activeTab || activeTab.historyIndex >= activeTab.history.length - 1}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 disabled:opacity-30"
            title="Forward"
          >
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10"
            title="Reload"
          >
            <RotateCw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => void navigateTo(settings.browser.homeUrl || browser.homeUrl)}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10"
            title="Home"
          >
            <Home className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void navigateTo(urlInput);
          }}
          className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-white/15 bg-black/40 px-3 py-1.5 focus-within:border-white/35"
        >
          <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder={`Search (${settings.browser.searchEngine}) or enter URL...`}
            className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
            aria-label="Browser address bar"
          />
          <button
            type="button"
            onClick={handleAddBookmarkCurrent}
            className={`shrink-0 rounded p-0.5 transition ${
              isCurrentBookmarked ? 'text-amber-300' : 'text-slate-400 hover:text-white'
            }`}
            title={isCurrentBookmarked ? 'Bookmarked' : 'Bookmark current page'}
          >
            <Bookmark className="h-3.5 w-3.5" fill={isCurrentBookmarked ? 'currentColor' : 'none'} />
          </button>
        </form>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowBookmarks((v) => !v)}
            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
              showBookmarks
                ? 'border-white/20 bg-white/10 text-white'
                : 'border-white/10 text-slate-400 hover:bg-white/5 hover:text-white'
            }`}
          >
            Bookmarks
          </button>
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
              showHistory
                ? 'border-white/20 bg-white/10 text-white'
                : 'border-white/10 text-slate-400 hover:bg-white/5 hover:text-white'
            }`}
          >
            <History className="h-3 w-3" />
            <span>History</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeSettings({
                ...settings,
                browser: { ...settings.browser, sandboxMode: !settings.browser.sandboxMode },
              })
            }
            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
              settings.browser.sandboxMode
                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                : 'border-amber-400/40 bg-amber-500/15 text-amber-200'
            }`}
            title="Toggle iframe sandbox protection"
          >
            {settings.browser.sandboxMode ? 'Sandbox ON' : 'Sandbox Loose'}
          </button>
          <button
            type="button"
            onClick={() => void handleOpenViaDesktopBridge()}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-white/10"
            title={laptopBridgeConnected ? 'Open in Windows Desktop Browser' : 'Requires Laptop Bridge connection'}
          >
            <Laptop className="h-3 w-3" />
            <span className="hidden md:inline">Desktop</span>
          </button>
        </div>
      </div>

      {/* Bookmarks bar */}
      {showBookmarks && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-white/10 bg-[#0a0f1b] px-3 py-1.5">
          {browser.bookmarks.map((bm) => (
            <div
              key={bm.id}
              className="group flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-slate-200 hover:border-white/25 hover:bg-white/[0.08]"
            >
              <button
                type="button"
                onClick={() => void navigateTo(bm.url)}
                className="flex items-center gap-1.5 truncate max-w-[160px]"
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: accent }} />
                <span className="truncate">{bm.title}</span>
              </button>
              <button
                type="button"
                onClick={() => handleRemoveBookmark(bm.id)}
                className="ml-0.5 text-slate-500 opacity-60 hover:text-rose-300 hover:opacity-100"
                title="Remove bookmark"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setShowAddBookmark((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-dashed border-white/20 px-2 py-1 text-[11px] text-slate-300 hover:border-white/40 hover:text-white"
          >
            <BookmarkPlus className="h-3 w-3" />
            <span>Add</span>
          </button>
        </div>
      )}

      {showAddBookmark && (
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#101728] px-3 py-2">
          <input
            type="text"
            value={newBmTitle}
            onChange={(e) => setNewBmTitle(e.target.value)}
            placeholder="Bookmark title"
            className="w-40 rounded-md border border-white/15 bg-black/40 px-2.5 py-1 text-xs text-white focus:outline-none"
          />
          <input
            type="text"
            value={newBmUrl}
            onChange={(e) => setNewBmUrl(e.target.value)}
            placeholder="https://example.com"
            className="min-w-[200px] flex-1 rounded-md border border-white/15 bg-black/40 px-2.5 py-1 text-xs text-white focus:outline-none"
          />
          <button
            type="button"
            onClick={handleAddCustomBookmark}
            className="rounded-md px-3 py-1 text-xs font-medium text-white"
            style={{ backgroundColor: accent }}
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => setShowAddBookmark(false)}
            className="rounded-md border border-white/15 px-2.5 py-1 text-xs text-slate-300"
          >
            Cancel
          </button>
        </div>
      )}

      {bridgeStatus && (
        <div className="border-b border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] text-slate-200">
          {bridgeStatus}
        </div>
      )}

      {/* Main content area */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Web search results panel when user performed a search query */}
          {(searchStatus || searchResults.length > 0) && (
            <div className="max-h-[45%] overflow-y-auto border-b border-white/10 bg-[#0d1424] px-4 py-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-200">{searchStatus}</p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchResults([]);
                    setSearchStatus(null);
                  }}
                  className="text-[11px] text-slate-400 hover:text-white"
                >
                  Dismiss
                </button>
              </div>
              {searchResults.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {searchResults.map((res, idx) => (
                    <button
                      key={`${res.url}-${idx}`}
                      type="button"
                      onClick={() => void navigateTo(res.url)}
                      className="rounded-lg border border-white/10 bg-black/30 p-2.5 text-left transition hover:border-white/25 hover:bg-white/[0.06]"
                    >
                      <p className="truncate text-xs font-semibold text-white">{res.title}</p>
                      <p className="mt-0.5 truncate text-[10px]" style={{ color: accent }}>
                        {res.url}
                      </p>
                      {res.snippet && (
                        <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">{res.snippet}</p>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Embedded viewport */}
          <div className="relative flex-1 bg-white">
            {activeTab && (
              <iframe
                key={`${activeTab.id}-${reloadNonce}`}
                title={`${agent.name} Browser Viewport`}
                src={activeTab.url}
                sandbox={
                  settings.browser.sandboxMode
                    ? 'allow-scripts allow-forms allow-same-origin'
                    : 'allow-scripts allow-forms allow-same-origin allow-popups'
                }
                referrerPolicy="no-referrer"
                className="h-full w-full border-0 bg-white"
              />
            )}
            <div className="pointer-events-auto absolute right-3 bottom-3 flex items-center gap-2 rounded-lg border border-white/15 bg-slate-950/90 px-3 py-1.5 text-[11px] text-slate-200 shadow-lg">
              <span className="hidden sm:inline">Some sites block embedded frames.</span>
              <a
                href={activeTab?.url || browser.homeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium underline underline-offset-2"
                style={{ color: accent }}
              >
                <span>Open externally</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </div>

        {/* History drawer */}
        {showHistory && (
          <aside className="flex w-72 shrink-0 flex-col border-l border-white/10 bg-[#0b101d]">
            <div className="flex items-center justify-between border-b border-white/10 px-3 py-2.5">
              <span className="text-xs font-semibold text-white">
                {agent.name} History ({browser.history.length})
              </span>
              <button
                type="button"
                onClick={() => onChangeBrowser({ ...browser, history: [] })}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-rose-300 hover:bg-rose-500/10"
              >
                <Trash2 className="h-3 w-3" />
                <span>Clear</span>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {browser.history.length === 0 ? (
                <p className="p-3 text-center text-xs text-slate-500">No browsing history yet.</p>
              ) : (
                browser.history.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void navigateTo(item.url)}
                    className="w-full rounded-lg border border-transparent px-2.5 py-2 text-left transition hover:border-white/10 hover:bg-white/[0.06]"
                  >
                    <p className="truncate text-xs font-medium text-slate-100">{item.title}</p>
                    <p className="truncate text-[10px] text-slate-400">{item.url}</p>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      {new Date(item.visitedAt).toLocaleString()}
                    </p>
                  </button>
                ))
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
