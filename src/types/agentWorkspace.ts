import type { AgentId } from './agents';

export type WorkspaceSectionId =
  | 'dashboard'
  | 'browser'
  | 'studio3d'
  | 'coding'
  | 'camera'
  | 'memory'
  | 'files'
  | 'settings';

export interface WorkspaceBrowserTab {
  id: string;
  title: string;
  url: string;
  history: string[];
  historyIndex: number;
  createdAt: number;
}

export interface WorkspaceBookmark {
  id: string;
  title: string;
  url: string;
  category: string;
}

export interface WorkspaceBrowserHistoryEntry {
  id: string;
  title: string;
  url: string;
  visitedAt: number;
}

export interface WorkspaceBrowserState {
  tabs: WorkspaceBrowserTab[];
  activeTabId: string;
  bookmarks: WorkspaceBookmark[];
  history: WorkspaceBrowserHistoryEntry[];
  homeUrl: string;
  searchEngine: 'duckduckgo' | 'bing' | 'wikipedia';
  sandboxMode: boolean;
}

export type StudioObjectKind =
  | 'holo_drone'
  | 'arc_core'
  | 'crystal_spire'
  | 'command_podium'
  | 'mecha_head'
  | 'box'
  | 'sphere'
  | 'cylinder'
  | 'torus'
  | 'cone';

export type StudioMaterialPreset =
  | 'polished_metal'
  | 'anodized'
  | 'ceramic_matte'
  | 'emissive_core'
  | 'holo_glass';

export type StudioLightingPreset =
  | 'studio_warm'
  | 'neon_cyber'
  | 'golden_holo'
  | 'crimson_forge'
  | 'void_purple';

export type StudioCameraPreset = 'hero' | 'front' | 'top' | 'side' | 'closeup';

export interface StudioSceneObject {
  id: string;
  name: string;
  kind: StudioObjectKind;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  color: string;
  roughness: number;
  metalness: number;
  emissive: string;
  emissiveIntensity: number;
  wireframe: boolean;
  materialPreset: StudioMaterialPreset;
  visible: boolean;
}

export interface StudioProject3D {
  id: string;
  name: string;
  description: string;
  lightingPreset: StudioLightingPreset;
  backgroundHex: string;
  gridVisible: boolean;
  contactShadow: boolean;
  cameraPreset: StudioCameraPreset;
  objects: StudioSceneObject[];
  updatedAt: number;
}

export interface Workspace3DStudioState {
  projects: StudioProject3D[];
  activeProjectId: string;
}

export type CodeLanguage = 'html' | 'css' | 'javascript' | 'python' | 'typescript';

export interface WorkspaceCodeFile {
  id: string;
  folder: string;
  name: string;
  language: CodeLanguage;
  content: string;
  updatedAt: number;
}

export interface WorkspaceCodingState {
  projectName: string;
  folders: string[];
  files: WorkspaceCodeFile[];
  activeFileId: string;
  terminalLogs: Array<{
    id: string;
    level: 'info' | 'log' | 'warn' | 'error' | 'success';
    text: string;
    at: number;
  }>;
}

export interface WorkspaceCameraCapture {
  id: string;
  source: 'camera' | 'screen';
  note: string;
  analysis?: string;
  thumbnailDataUrl?: string;
  capturedAt: number;
}

export interface WorkspaceCameraState {
  mirrorCamera: boolean;
  autoDescribe: boolean;
  preferredResolution: '720p' | '1080p';
  captures: WorkspaceCameraCapture[];
}

export type AgentMemoryCategory = 'preference' | 'project' | 'knowledge' | 'reminder' | 'note';

export interface AgentPersonalMemoryEntry {
  id: string;
  agentId: AgentId;
  category: AgentMemoryCategory;
  title: string;
  content: string;
  shared: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface WorkspaceVirtualFile {
  id: string;
  folder: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  content: string;
  kind: 'note' | 'code' | 'scene3d' | 'upload' | 'export';
  updatedAt: number;
}

export interface WorkspaceFileManagerState {
  folders: string[];
  files: WorkspaceVirtualFile[];
  activeFolder: string;
}

export interface AgentPersonalSettings {
  voice: {
    pitch: number;
    speed: number;
    autoSpeak: boolean;
    preferredLanguage: 'auto' | 'en' | 'bn' | 'hi';
  };
  appearance: {
    accentHex: string;
    animationsEnabled: boolean;
    ambientGlow: boolean;
    compactSidebar: boolean;
  };
  browser: {
    homeUrl: string;
    searchEngine: 'duckduckgo' | 'bing' | 'wikipedia';
    sandboxMode: boolean;
  };
  studio3d: {
    defaultLighting: StudioLightingPreset;
    gridVisible: boolean;
    contactShadow: boolean;
  };
  permissions: {
    allowBrowserTools: boolean;
    allowCameraTools: boolean;
    allowScreenTools: boolean;
    allowDesktopBridge: boolean;
    confirmSensitiveOps: boolean;
  };
  workspace: {
    defaultSection: WorkspaceSectionId;
  };
}

export interface AgentSpeechHistoryEntry {
  id: string;
  text: string;
  language: string;
  voiceLabel: string;
  spokenAt: number;
}

export interface AgentWorkspaceSnapshot {
  agentId: AgentId;
  activeSection: WorkspaceSectionId;
  browser: WorkspaceBrowserState;
  studio3d: Workspace3DStudioState;
  coding: WorkspaceCodingState;
  camera: WorkspaceCameraState;
  memories: AgentPersonalMemoryEntry[];
  files: WorkspaceFileManagerState;
  settings: AgentPersonalSettings;
  speechHistory: AgentSpeechHistoryEntry[];
}
