import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FolderGit2,
  Laptop,
  Loader2,
  Monitor,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import type { VsCodeProjectSnapshot } from '../types/assistant';

interface VSCodeStudioModalProps {
  open: boolean;
  project: VsCodeProjectSnapshot | null;
  generating: boolean;
  error: string | null;
  initialPrompt?: string;
  laptopConnected: boolean;
  onGenerateProject: (opts: {
    prompt: string;
    projectName?: string;
    framework?: string;
    openInVsCode?: boolean;
  }) => Promise<unknown>;
  onPushToVsCode: (
    project: VsCodeProjectSnapshot
  ) => Promise<{ ok: boolean; savedPath?: string; error?: string }>;
  onClose: () => void;
}

const FRAMEWORKS = [
  'HTML/CSS/JS',
  'Interactive Web App',
  'Landing Page',
  'Dashboard',
] as const;

const STARTER_PROMPTS = [
  {
    label: 'Portfolio Website',
    prompt:
      'Minimalist dark-mode developer portfolio website with animated hero, filterable project gallery, skills matrix, and interactive contact modal.',
    framework: 'Landing Page',
  },
  {
    label: 'SaaS Analytics App',
    prompt:
      'Modern SaaS revenue and KPI analytics dashboard web app with interactive date filter, sortable metrics table, and canvas chart visualization.',
    framework: 'Dashboard',
  },
  {
    label: 'Music Studio Player',
    prompt:
      'Sleek web audio visualizer and beat studio web app with playable pad grid, tempo slider, and waveform equalizer bars.',
    framework: 'Interactive Web App',
  },
];

export function VSCodeStudioModal({
  open,
  project,
  generating,
  error,
  initialPrompt,
  laptopConnected,
  onGenerateProject,
  onPushToVsCode,
  onClose,
}: VSCodeStudioModalProps) {
  const [promptInput, setPromptInput] = useState(
    initialPrompt ||
      'Modern creative studio website with interactive showcase cards, smooth animations, and contact section.'
  );
  const [projectNameInput, setProjectNameInput] = useState('');
  const [frameworkInput, setFrameworkInput] =
    useState<string>('HTML/CSS/JS');
  const [activeTab, setActiveTab] = useState<'preview' | 'code'>('preview');
  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile'>(
    'desktop'
  );
  const [selectedFileIndex, setSelectedFileIndex] = useState(0);
  const [copiedFile, setCopiedFile] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNotice, setPushNotice] = useState<string | null>(null);

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      setPromptInput(initialPrompt.trim());
    }
  }, [initialPrompt]);

  useEffect(() => {
    if (project) {
      setSelectedFileIndex(0);
      setPushNotice(null);
    }
  }, [project?.id]);

  if (!open) return null;

  const activeFile =
    project?.files[selectedFileIndex] ?? project?.files[0] ?? null;

  const handleBuild = async () => {
    const cleanPrompt = promptInput.trim();
    if (!cleanPrompt || generating) return;
    setPushNotice(null);
    await onGenerateProject({
      prompt: cleanPrompt,
      ...(projectNameInput.trim()
        ? { projectName: projectNameInput.trim() }
        : {}),
      framework: frameworkInput,
      openInVsCode: laptopConnected,
    });
  };

  const handleOpenInVsCode = async () => {
    if (!project || pushBusy) return;
    setPushBusy(true);
    setPushNotice(null);
    const res = await onPushToVsCode(project);
    setPushBusy(false);
    if (res.ok && res.savedPath) {
      setPushNotice(`Saved to ${res.savedPath} & launched in VS Code.`);
    } else if (!res.ok) {
      setPushNotice(res.error || 'Could not launch VS Code.');
    }
  };

  const handleCopyCode = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopiedFile(true);
      window.setTimeout(() => setCopiedFile(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadPreviewHtml = () => {
    if (!project) return;
    const blob = new Blob([project.previewHtml], {
      type: 'text/html;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.slug || 'myra-web-app'}.html`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="MYRA VS Code Autonomous App Studio"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-5"
    >
      <div className="flex h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#080b16] text-slate-100 shadow-2xl">
        {/* Studio Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0c1120] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/40 bg-cyan-500/15 text-cyan-300">
              <Code2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                MYRA VS Code App &amp; Web Studio
              </h2>
              <p className="text-[11px] text-slate-400">
                Autonomous app design, multi-file code synthesis &amp; one-click
                VS Code launch
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap ${
                laptopConnected
                  ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                  : 'border-white/12 bg-white/[0.04] text-slate-400'
              }`}
            >
              <Laptop className="h-3.5 w-3.5" />
              <span>
                {laptopConnected ? 'Laptop Bridge Ready' : 'Bridge Offline'}
              </span>
            </span>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close VS Code Studio"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Prompt Composer */}
        <div className="border-b border-white/10 bg-[#0a0f1d] px-4 py-3">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            <input
              type="text"
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  void handleBuild();
                }
              }}
              placeholder="Describe the website or web app MYRA should design & open in VS Code..."
              className="min-h-[42px] flex-1 rounded-xl border border-white/15 bg-[#060913] px-3.5 text-xs text-white placeholder-slate-500 focus:border-cyan-400/60 focus:outline-none sm:text-sm"
            />

            <input
              type="text"
              value={projectNameInput}
              onChange={(e) => setProjectNameInput(e.target.value)}
              placeholder="Folder name (optional)"
              className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#060913] px-3 text-xs text-white placeholder-slate-500 focus:border-cyan-400/60 focus:outline-none lg:w-44"
            />

            <select
              value={frameworkInput}
              onChange={(e) => setFrameworkInput(e.target.value)}
              aria-label="Project Type"
              className="min-h-[42px] rounded-xl border border-white/15 bg-[#060913] px-3 text-xs text-slate-200 focus:border-cyan-400/60 focus:outline-none"
            >
              {FRAMEWORKS.map((fw) => (
                <option key={fw} value={fw}>
                  {fw}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void handleBuild()}
              disabled={generating || !promptInput.trim()}
              className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl border border-cyan-400/50 bg-cyan-500/20 px-4 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/30 disabled:opacity-50 whitespace-nowrap"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Designing App...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Design &amp; Build</span>
                </>
              )}
            </button>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium text-slate-400">
              Quick Ideas:
            </span>
            {STARTER_PROMPTS.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  setPromptInput(item.prompt);
                  setFrameworkInput(item.framework);
                }}
                className="rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-cyan-400/40 hover:text-white whitespace-nowrap"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Status / Errors */}
        {(error || pushNotice || project?.error) && (
          <div className="border-b border-white/10 bg-[#0d1426] px-4 py-2 text-xs">
            {error && (
              <div className="flex items-center gap-2 text-rose-300">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {pushNotice && (
              <div className="flex items-center gap-2 text-cyan-200">
                <Check className="h-3.5 w-3.5 shrink-0" />
                <span>{pushNotice}</span>
              </div>
            )}
            {!pushNotice && project?.error && (
              <div className="flex items-center gap-2 text-amber-200">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Preview &amp; code ready in browser. Laptop disk sync note:{' '}
                  {project.error}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Workspace Body */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Left File Explorer */}
          <aside className="flex w-full shrink-0 flex-col border-b border-white/10 bg-[#0a0e1b] md:w-64 md:border-r md:border-b-0">
            <div className="border-b border-white/10 px-3.5 py-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <FolderGit2 className="h-3.5 w-3.5 text-cyan-300" />
                <span className="truncate">
                  {project ? project.projectName : 'No Project Yet'}
                </span>
              </div>
              {project && (
                <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-400">
                  {project.summary}
                </p>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-2">
              {project ? (
                <div className="flex flex-row gap-1 overflow-x-auto md:flex-col">
                  {project.files.map((file, idx) => {
                    const selected = idx === selectedFileIndex;
                    return (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => {
                          setSelectedFileIndex(idx);
                          setActiveTab('code');
                        }}
                        className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors whitespace-nowrap ${
                          selected
                            ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/35'
                            : 'text-slate-300 hover:bg-white/[0.06] border border-transparent'
                        }`}
                      >
                        <FileCode2 className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                        <span className="truncate">{file.path}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="px-2 py-4 text-xs text-slate-500">
                  Enter a prompt above or ask MYRA by voice to design any app or
                  website.
                </div>
              )}
            </div>

            {project && (
              <div className="flex flex-col gap-2 border-t border-white/10 p-3">
                <button
                  type="button"
                  onClick={() => void handleOpenInVsCode()}
                  disabled={pushBusy}
                  className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/20 px-3 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-50 whitespace-nowrap"
                >
                  {pushBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ExternalLink className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {project.openedInVsCode
                      ? 'Re-open in VS Code'
                      : 'Save & Open in VS Code'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadPreviewHtml}
                  className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3 text-xs font-medium text-slate-200 hover:bg-white/[0.08] whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download HTML</span>
                </button>
              </div>
            )}
          </aside>

          {/* Main Preview / Code Pane */}
          <div className="flex min-h-0 flex-1 flex-col bg-[#060913]">
            {/* Sub-bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0b1020] px-3.5 py-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('preview')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    activeTab === 'preview'
                      ? 'bg-cyan-500/20 text-cyan-100'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Live Preview
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('code')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    activeTab === 'code'
                      ? 'bg-cyan-500/20 text-cyan-100'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Source Code
                </button>
              </div>

              {activeTab === 'preview' && project && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setViewportMode('desktop')}
                    aria-label="Desktop Preview"
                    className={`rounded-lg p-1.5 ${
                      viewportMode === 'desktop'
                        ? 'bg-cyan-500/20 text-cyan-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Monitor className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewportMode('mobile')}
                    aria-label="Mobile Preview"
                    className={`rounded-lg p-1.5 ${
                      viewportMode === 'mobile'
                        ? 'bg-cyan-500/20 text-cyan-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {activeTab === 'code' && activeFile && (
                <button
                  type="button"
                  onClick={() => void handleCopyCode()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/[0.08] whitespace-nowrap"
                >
                  {copiedFile ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-300" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy {activeFile.path}</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Content Area */}
            <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto p-3">
              {generating ? (
                <div className="flex flex-col items-center gap-3 text-center">
                  <Loader2 className="h-8 w-8 animate-spin text-cyan-400" />
                  <p className="text-sm font-medium text-white">
                    MYRA is designing your app &amp; writing clean code...
                  </p>
                  <p className="max-w-sm text-xs text-slate-400">
                    Generating responsive HTML, CSS, interactive JavaScript, and
                    live browser preview.
                  </p>
                </div>
              ) : !project ? (
                <div className="flex max-w-md flex-col items-center gap-2 text-center">
                  <Code2 className="h-9 w-9 text-cyan-400/70" />
                  <p className="text-sm font-semibold text-white">
                    Ready to Design with VS Code
                  </p>
                  <p className="text-xs leading-relaxed text-slate-400">
                    Describe what website or app you want above, click Design
                    &amp; Build, preview it live here, and push straight into VS
                    Code on your laptop.
                  </p>
                </div>
              ) : activeTab === 'preview' ? (
                <div
                  className={`h-full overflow-hidden rounded-xl border border-white/15 bg-white shadow-2xl transition-all ${
                    viewportMode === 'mobile' ? 'w-[380px] max-w-full' : 'w-full'
                  }`}
                >
                  <iframe
                    key={project.id}
                    srcDoc={project.previewHtml}
                    sandbox="allow-scripts"
                    title={project.projectName}
                    className="h-full w-full border-0"
                  />
                </div>
              ) : (
                <div className="h-full w-full overflow-auto rounded-xl border border-white/12 bg-[#040710] p-4 font-mono text-xs leading-relaxed text-slate-200 select-text">
                  <pre className="whitespace-pre-wrap break-words">
                    {activeFile?.content || ''}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
