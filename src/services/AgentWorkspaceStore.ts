import { AGENT_ORDER, AGENT_REGISTRY, type AgentId } from '../types/agents';
import type {
  AgentPersonalMemoryEntry,
  AgentPersonalSettings,
  AgentSpeechHistoryEntry,
  AgentWorkspaceSnapshot,
  StudioLightingPreset,
  StudioProject3D,
  Workspace3DStudioState,
  WorkspaceBrowserState,
  WorkspaceCameraState,
  WorkspaceCodingState,
  WorkspaceFileManagerState,
  WorkspaceSectionId,
} from '../types/agentWorkspace';

const STORAGE_PREFIX = 'myra_ws_v2';

function storageKey(agentId: AgentId, section: string): string {
  return `${STORAGE_PREFIX}_${agentId}_${section}`;
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Handle storage quota gracefully without crashing workspace
  }
}

function now(): number {
  return Date.now();
}

function makeDefaultBrowser(agentId: AgentId): WorkspaceBrowserState {
  const presets: Record<
    AgentId,
    { home: string; bookmarks: Array<{ title: string; url: string; category: string }> }
  > = {
    myra: {
      home: 'https://en.wikipedia.org/wiki/Main_Page',
      bookmarks: [
        { title: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Main_Page', category: 'General' },
        { title: 'DuckDuckGo', url: 'https://html.duckduckgo.com/html/', category: 'Search' },
        { title: 'BBC World', url: 'https://www.bbc.com/news', category: 'News' },
        { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/', category: 'Maps' },
      ],
    },
    friday: {
      home: 'https://en.wikipedia.org/wiki/Artificial_intelligence',
      bookmarks: [
        { title: 'arXiv CS', url: 'https://arxiv.org/list/cs.AI/recent', category: 'Research' },
        { title: 'Wikipedia AI', url: 'https://en.wikipedia.org/wiki/Artificial_intelligence', category: 'Intel' },
        { title: 'Semantic Scholar', url: 'https://www.semanticscholar.org/', category: 'Papers' },
        { title: 'Our World in Data', url: 'https://ourworldindata.org/', category: 'Analytics' },
      ],
    },
    jarvis: {
      home: 'https://learn.microsoft.com/en-us/windows/',
      bookmarks: [
        { title: 'Windows Docs', url: 'https://learn.microsoft.com/en-us/windows/', category: 'System' },
        { title: 'PowerShell Ref', url: 'https://learn.microsoft.com/en-us/powershell/', category: 'Automation' },
        { title: 'Sysinternals', url: 'https://learn.microsoft.com/en-us/sysinternals/', category: 'Diagnostics' },
        { title: 'Electron Docs', url: 'https://www.electronjs.org/docs/latest/', category: 'Desktop' },
      ],
    },
    ultron: {
      home: 'https://developer.mozilla.org/en-US/',
      bookmarks: [
        { title: 'MDN Web Docs', url: 'https://developer.mozilla.org/en-US/', category: 'Web' },
        { title: 'TypeScript Docs', url: 'https://www.typescriptlang.org/docs/', category: 'TS' },
        { title: 'Python Docs', url: 'https://docs.python.org/3/', category: 'Python' },
        { title: 'Three.js Manual', url: 'https://threejs.org/manual/', category: '3D' },
      ],
    },
    venom: {
      home: 'https://threejs.org/examples/',
      bookmarks: [
        { title: 'Three.js Showcase', url: 'https://threejs.org/examples/', category: '3D Art' },
        { title: 'Coolors Palettes', url: 'https://coolors.co/', category: 'Color' },
        { title: 'SVG Repo', url: 'https://www.svgrepo.com/', category: 'Assets' },
        { title: 'CodePen', url: 'https://codepen.io/', category: 'Experiments' },
      ],
    },
  };

  const p = presets[agentId];
  const initialTabId = `${agentId}-tab-1`;
  return {
    tabs: [
      {
        id: initialTabId,
        title: p.bookmarks[0]?.title || `${AGENT_REGISTRY[agentId].name} Home`,
        url: p.home,
        history: [p.home],
        historyIndex: 0,
        createdAt: now(),
      },
    ],
    activeTabId: initialTabId,
    bookmarks: p.bookmarks.map((b, i) => ({ ...b, id: `${agentId}-bm-${i + 1}` })),
    history: [
      {
        id: `${agentId}-h-1`,
        title: p.bookmarks[0]?.title || 'Start Page',
        url: p.home,
        visitedAt: now(),
      },
    ],
    homeUrl: p.home,
    searchEngine: 'duckduckgo',
    sandboxMode: true,
  };
}

function makeDefault3DStudio(agentId: AgentId): Workspace3DStudioState {
  const accent = AGENT_REGISTRY[agentId].theme.accentHex;
  const presets: Record<
    AgentId,
    {
      name: string;
      desc: string;
      lighting: StudioLightingPreset;
      bg: string;
      heroKind: StudioProject3D['objects'][number]['kind'];
      heroName: string;
      secondaryKind: StudioProject3D['objects'][number]['kind'];
      secondaryColor: string;
    }
  > = {
    myra: {
      name: 'MYRA Sanctuary Core',
      desc: 'Luminous purple-cyan personal studio core with sculpted podium.',
      lighting: 'studio_warm',
      bg: '#0c1020',
      heroKind: 'crystal_spire',
      heroName: 'Sanctuary Crystal',
      secondaryKind: 'command_podium',
      secondaryColor: '#1e2438',
    },
    friday: {
      name: 'FRIDAY Intel Radar',
      desc: 'Crisp cyan tactical drone hovering above an analytical plinth.',
      lighting: 'neon_cyber',
      bg: '#061321',
      heroKind: 'holo_drone',
      heroName: 'Recon Drone MK-II',
      secondaryKind: 'command_podium',
      secondaryColor: '#0e2538',
    },
    jarvis: {
      name: 'JARVIS Arc Reactor Lab',
      desc: 'Precision golden-bronze energy core inside brushed titanium rings.',
      lighting: 'golden_holo',
      bg: '#130e08',
      heroKind: 'arc_core',
      heroName: 'Arc Core MK-VII',
      secondaryKind: 'command_podium',
      secondaryColor: '#292118',
    },
    ultron: {
      name: 'ULTRON Forge Chassis',
      desc: 'Crimson mechanical head prototype mounted on an armored pedestal.',
      lighting: 'crimson_forge',
      bg: '#14070a',
      heroKind: 'mecha_head',
      heroName: 'Chassis Unit 01',
      secondaryKind: 'command_podium',
      secondaryColor: '#261419',
    },
    venom: {
      name: 'VENOM Symbiote Spire',
      desc: 'Sculptural obsidian-violet crystal formation and orbital core.',
      lighting: 'void_purple',
      bg: '#090414',
      heroKind: 'crystal_spire',
      heroName: 'Obsidian Spire',
      secondaryKind: 'arc_core',
      secondaryColor: '#2a1242',
    },
  };

  const p = presets[agentId];
  const projectId = `${agentId}-3d-starter`;
  return {
    activeProjectId: projectId,
    projects: [
      {
        id: projectId,
        name: p.name,
        description: p.desc,
        lightingPreset: p.lighting,
        backgroundHex: p.bg,
        gridVisible: true,
        contactShadow: true,
        cameraPreset: 'hero',
        updatedAt: now(),
        objects: [
          {
            id: `${agentId}-obj-base`,
            name: 'Display Podium',
            kind: p.secondaryKind === 'command_podium' ? 'command_podium' : 'command_podium',
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
            color: p.secondaryColor,
            roughness: 0.45,
            metalness: 0.65,
            emissive: accent,
            emissiveIntensity: 0.18,
            wireframe: false,
            materialPreset: 'anodized',
            visible: true,
          },
          {
            id: `${agentId}-obj-hero`,
            name: p.heroName,
            kind: p.heroKind,
            position: [0, 0.46, 0],
            rotation: [0, 0.35, 0],
            scale: [1, 1, 1],
            color: accent,
            roughness: 0.18,
            metalness: 0.88,
            emissive: accent,
            emissiveIntensity: 0.38,
            wireframe: false,
            materialPreset: 'polished_metal',
            visible: true,
          },
          {
            id: `${agentId}-obj-ring`,
            name: 'Orbital Trim Ring',
            kind: 'torus',
            position: [0, 0.54, 0],
            rotation: [Math.PI / 2, 0, 0],
            scale: [1.72, 1.72, 1.72],
            color: '#d4dce8',
            roughness: 0.2,
            metalness: 0.92,
            emissive: accent,
            emissiveIntensity: 0.26,
            wireframe: false,
            materialPreset: 'polished_metal',
            visible: true,
          },
        ],
      },
    ],
  };
}

function makeDefaultCoding(agentId: AgentId): WorkspaceCodingState {
  const accent = AGENT_REGISTRY[agentId].theme.accentHex;
  const displayName = AGENT_REGISTRY[agentId].name;
  const role = AGENT_REGISTRY[agentId].role;
  const t = now();

  const pythonStarter =
    agentId === 'ultron'
      ? `def analyze_modules(modules):\n    """ULTRON module health analyzer."""\n    healthy = [m for m in modules if m["status"] == "ok"]\n    print(f"Scanned {len(modules)} modules | Healthy: {len(healthy)}")\n    return healthy\n\nmodules = [\n    {"name": "core", "status": "ok"},\n    {"name": "voice_lock", "status": "ok"},\n    {"name": "studio_3d", "status": "ok"},\n]\nanalyze_modules(modules)\n`
      : `# ${displayName} — Python Scratchpad\ndef greet(name="Boss"):\n    return f"Hello {name}, { '${displayName}' } coding workspace is online."\n\nprint(greet())\n`.replace('${displayName}', displayName);

  return {
    projectName: `${displayName} Lab`,
    folders: ['web', 'python', 'scripts'],
    activeFileId: `${agentId}-f-html`,
    terminalLogs: [
      {
        id: `${agentId}-log-0`,
        level: 'info',
        text: `${displayName} Coding Studio ready — isolated workspace loaded.`,
        at: t,
      },
    ],
    files: [
      {
        id: `${agentId}-f-html`,
        folder: 'web',
        name: 'index.html',
        language: 'html',
        updatedAt: t,
        content: `<div class="card">\n  <p class="eyebrow">${displayName} · ${role}</p>\n  <h1 id="heading">${displayName} Workspace Online</h1>\n  <p>Edit HTML, CSS, or JavaScript and click <strong>Run Preview</strong>.</p>\n  <button id="pulseBtn">Run Diagnostic</button>\n  <div id="out" class="out"></div>\n</div>`,
      },
      {
        id: `${agentId}-f-css`,
        folder: 'web',
        name: 'styles.css',
        language: 'css',
        updatedAt: t,
        content: `* { box-sizing: border-box; }\nhtml, body {\n  margin: 0;\n  min-height: 100vh;\n  background-color: #070b14;\n}\nbody {\n  display: grid;\n  place-items: center;\n  font-family: system-ui, sans-serif;\n  background-image: radial-gradient(circle at top, ${accent}2e, #070b14 68%);\n  color: #f1f5f9;\n}\n.card {\n  width: min(92vw, 440px);\n  padding: 28px;\n  border-radius: 18px;\n  border: 1px solid ${accent}66;\n  background: rgba(10, 14, 26, 0.94);\n}\n.eyebrow { color: ${accent}; text-transform: uppercase; letter-spacing: 0.16em; font-size: 11px; margin: 0 0 8px; }\nh1 { margin: 0 0 10px; font-size: 24px; }\nbutton {\n  margin-top: 10px;\n  padding: 10px 16px;\n  border-radius: 10px;\n  border: 1px solid ${accent};\n  background: ${accent}22;\n  color: #fff;\n  font-weight: 600;\n  cursor: pointer;\n}\n.out { margin-top: 12px; font-family: monospace; font-size: 12px; color: #cbd5e1; }`,
      },
      {
        id: `${agentId}-f-js`,
        folder: 'web',
        name: 'app.js',
        language: 'javascript',
        updatedAt: t,
        content: `console.log("${displayName} JS runtime initialized");\nconst btn = document.getElementById("pulseBtn");\nconst out = document.getElementById("out");\nlet checks = 0;\nbtn?.addEventListener("click", () => {\n  checks += 1;\n  const msg = "Diagnostic #" + checks + " passed at " + new Date().toLocaleTimeString();\n  console.log(msg);\n  if (out) out.textContent = msg;\n});`,
      },
      {
        id: `${agentId}-f-py`,
        folder: 'python',
        name: 'main.py',
        language: 'python',
        updatedAt: t,
        content: pythonStarter,
      },
    ],
  };
}

function makeDefaultCamera(): WorkspaceCameraState {
  return {
    mirrorCamera: true,
    autoDescribe: false,
    preferredResolution: '720p',
    captures: [],
  };
}

function makeDefaultMemories(agentId: AgentId): AgentPersonalMemoryEntry[] {
  const def = AGENT_REGISTRY[agentId];
  const t = now();
  return [
    {
      id: `${agentId}-mem-1`,
      agentId,
      category: 'preference',
      title: `${def.name} Operating Focus`,
      content: def.description,
      shared: false,
      createdAt: t,
      updatedAt: t,
    },
  ];
}

function makeDefaultFiles(agentId: AgentId): WorkspaceFileManagerState {
  const def = AGENT_REGISTRY[agentId];
  const t = now();
  return {
    folders: ['projects', '3d-scenes', 'code', 'notes', 'exports'],
    activeFolder: 'notes',
    files: [
      {
        id: `${agentId}-file-readme`,
        folder: 'notes',
        name: `${def.id}-workspace-guide.md`,
        mimeType: 'text/markdown',
        sizeBytes: 180,
        kind: 'note',
        updatedAt: t,
        content: `# ${def.name} Personal Workspace\n\nRole: ${def.role}\nIsolated storage namespace: \`${STORAGE_PREFIX}_${agentId}_*\`\nSpecialties: ${def.specialties.join(', ')}\n`,
      },
    ],
  };
}

function makeDefaultSettings(agentId: AgentId): AgentPersonalSettings {
  const def = AGENT_REGISTRY[agentId];
  const browser = makeDefaultBrowser(agentId);
  const lightingMap: Record<AgentId, StudioLightingPreset> = {
    myra: 'studio_warm',
    friday: 'neon_cyber',
    jarvis: 'golden_holo',
    ultron: 'crimson_forge',
    venom: 'void_purple',
  };
  return {
    voice: {
      pitch: def.voice.pitch,
      speed: def.voice.speed,
      autoSpeak: true,
      preferredLanguage: 'auto',
    },
    appearance: {
      accentHex: def.theme.accentHex,
      animationsEnabled: true,
      ambientGlow: true,
      compactSidebar: false,
    },
    browser: {
      homeUrl: browser.homeUrl,
      searchEngine: browser.searchEngine,
      sandboxMode: true,
    },
    studio3d: {
      defaultLighting: lightingMap[agentId],
      gridVisible: true,
      contactShadow: true,
    },
    permissions: {
      allowBrowserTools: true,
      allowCameraTools: false,
      allowScreenTools: false,
      allowDesktopBridge: agentId === 'jarvis' || agentId === 'ultron',
      confirmSensitiveOps: true,
    },
    workspace: {
      defaultSection: 'dashboard',
    },
  };
}

export class AgentWorkspaceStore {
  getSection(agentId: AgentId): WorkspaceSectionId {
    return readJson<WorkspaceSectionId>(
      storageKey(agentId, 'active_section'),
      this.getSettings(agentId).workspace.defaultSection || 'dashboard'
    );
  }

  setSection(agentId: AgentId, section: WorkspaceSectionId): void {
    writeJson(storageKey(agentId, 'active_section'), section);
  }

  getBrowser(agentId: AgentId): WorkspaceBrowserState {
    return readJson<WorkspaceBrowserState>(
      storageKey(agentId, 'browser'),
      makeDefaultBrowser(agentId)
    );
  }

  saveBrowser(agentId: AgentId, browser: WorkspaceBrowserState): void {
    writeJson(storageKey(agentId, 'browser'), browser);
  }

  get3DStudio(agentId: AgentId): Workspace3DStudioState {
    return readJson<Workspace3DStudioState>(
      storageKey(agentId, 'studio3d'),
      makeDefault3DStudio(agentId)
    );
  }

  save3DStudio(agentId: AgentId, studio: Workspace3DStudioState): void {
    writeJson(storageKey(agentId, 'studio3d'), studio);
  }

  getCoding(agentId: AgentId): WorkspaceCodingState {
    return readJson<WorkspaceCodingState>(
      storageKey(agentId, 'coding'),
      makeDefaultCoding(agentId)
    );
  }

  saveCoding(agentId: AgentId, coding: WorkspaceCodingState): void {
    writeJson(storageKey(agentId, 'coding'), coding);
  }

  getCamera(agentId: AgentId): WorkspaceCameraState {
    return readJson<WorkspaceCameraState>(
      storageKey(agentId, 'camera'),
      makeDefaultCamera()
    );
  }

  saveCamera(agentId: AgentId, camera: WorkspaceCameraState): void {
    writeJson(storageKey(agentId, 'camera'), camera);
  }

  getMemories(agentId: AgentId): AgentPersonalMemoryEntry[] {
    return readJson<AgentPersonalMemoryEntry[]>(
      storageKey(agentId, 'memories'),
      makeDefaultMemories(agentId)
    );
  }

  saveMemories(agentId: AgentId, memories: AgentPersonalMemoryEntry[]): void {
    writeJson(storageKey(agentId, 'memories'), memories);
  }

  getSharedTeamMemories(excludeAgentId: AgentId): AgentPersonalMemoryEntry[] {
    const out: AgentPersonalMemoryEntry[] = [];
    for (const id of AGENT_ORDER) {
      if (id === excludeAgentId) continue;
      const list = this.getMemories(id);
      for (const m of list) {
        if (m.shared) out.push(m);
      }
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  getFiles(agentId: AgentId): WorkspaceFileManagerState {
    return readJson<WorkspaceFileManagerState>(
      storageKey(agentId, 'files'),
      makeDefaultFiles(agentId)
    );
  }

  saveFiles(agentId: AgentId, files: WorkspaceFileManagerState): void {
    writeJson(storageKey(agentId, 'files'), files);
  }

  getSettings(agentId: AgentId): AgentPersonalSettings {
    const defaults = makeDefaultSettings(agentId);
    const saved = readJson<Partial<AgentPersonalSettings>>(
      storageKey(agentId, 'settings'),
      {}
    );
    return {
      voice: { ...defaults.voice, ...saved.voice },
      appearance: { ...defaults.appearance, ...saved.appearance },
      browser: { ...defaults.browser, ...saved.browser },
      studio3d: { ...defaults.studio3d, ...saved.studio3d },
      permissions: { ...defaults.permissions, ...saved.permissions },
      workspace: { ...defaults.workspace, ...saved.workspace },
    };
  }

  saveSettings(agentId: AgentId, settings: AgentPersonalSettings): void {
    writeJson(storageKey(agentId, 'settings'), settings);
  }

  getSpeechHistory(agentId: AgentId): AgentSpeechHistoryEntry[] {
    return readJson<AgentSpeechHistoryEntry[]>(
      storageKey(agentId, 'speech_history'),
      []
    );
  }

  appendSpeechHistory(
    agentId: AgentId,
    entry: Omit<AgentSpeechHistoryEntry, 'id' | 'spokenAt'>
  ): AgentSpeechHistoryEntry[] {
    const prev = this.getSpeechHistory(agentId);
    const next: AgentSpeechHistoryEntry[] = [
      {
        ...entry,
        id: `${agentId}-sp-${now()}-${Math.random().toString(36).slice(2, 6)}`,
        spokenAt: now(),
      },
      ...prev,
    ].slice(0, 60);
    writeJson(storageKey(agentId, 'speech_history'), next);
    return next;
  }

  clearSpeechHistory(agentId: AgentId): void {
    writeJson(storageKey(agentId, 'speech_history'), []);
  }

  loadSnapshot(agentId: AgentId): AgentWorkspaceSnapshot {
    return {
      agentId,
      activeSection: this.getSection(agentId),
      browser: this.getBrowser(agentId),
      studio3d: this.get3DStudio(agentId),
      coding: this.getCoding(agentId),
      camera: this.getCamera(agentId),
      memories: this.getMemories(agentId),
      files: this.getFiles(agentId),
      settings: this.getSettings(agentId),
      speechHistory: this.getSpeechHistory(agentId),
    };
  }

  resetAgentWorkspace(agentId: AgentId): AgentWorkspaceSnapshot {
    const sections = [
      'active_section',
      'browser',
      'studio3d',
      'coding',
      'camera',
      'memories',
      'files',
      'settings',
      'speech_history',
    ];
    if (typeof window !== 'undefined') {
      for (const s of sections) {
        window.localStorage.removeItem(storageKey(agentId, s));
      }
    }
    return this.loadSnapshot(agentId);
  }

  /**
   * Utility helper for creating a fresh empty 3D project belonging to a specific agent.
   */
  createNew3DProject(agentId: AgentId, name: string): StudioProject3D {
    const def = AGENT_REGISTRY[agentId];
    const settings = this.getSettings(agentId);
    return {
      id: `${agentId}-3d-${now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim() || `${def.name} Scene`,
      description: `Custom 3D workspace project owned by ${def.name}.`,
      lightingPreset: settings.studio3d.defaultLighting,
      backgroundHex: '#0b1020',
      gridVisible: settings.studio3d.gridVisible,
      contactShadow: settings.studio3d.contactShadow,
      cameraPreset: 'hero',
      updatedAt: now(),
      objects: [
        {
          id: `${agentId}-obj-${now()}`,
          name: 'Display Podium',
          kind: 'command_podium',
          position: [0, 0, 0],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
          color: '#1f2937',
          roughness: 0.48,
          metalness: 0.62,
          emissive: def.theme.accentHex,
          emissiveIntensity: 0.14,
          wireframe: false,
          materialPreset: 'anodized',
          visible: true,
        },
        {
          id: `${agentId}-obj-${now() + 1}`,
          name: `${def.name} Core`,
          kind: 'arc_core',
          position: [0, 0.46, 0],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
          color: def.theme.accentHex,
          roughness: 0.2,
          metalness: 0.88,
          emissive: def.theme.accentHex,
          emissiveIntensity: 0.35,
          wireframe: false,
          materialPreset: 'polished_metal',
          visible: true,
        },
      ],
    };
  }
}

export const agentWorkspaceStore = new AgentWorkspaceStore();
