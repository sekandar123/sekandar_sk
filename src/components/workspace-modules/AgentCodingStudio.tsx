import React, { useEffect, useMemo, useState } from 'react';
import {
  Bug,
  Code2,
  Download,
  FileCode2,
  Folder,
  FolderPlus,
  Play,
  Plus,
  Terminal as TerminalIcon,
  Trash2,
} from 'lucide-react';
import { AGENT_REGISTRY, type AgentId } from '../../types/agents';
import type {
  CodeLanguage,
  WorkspaceCodeFile,
  WorkspaceCodingState,
} from '../../types/agentWorkspace';

interface AgentCodingStudioProps {
  agentId: AgentId;
  coding: WorkspaceCodingState;
  onChangeCoding: (next: WorkspaceCodingState) => void;
  onAskAgentDebug: (prompt: string) => void;
}

function inferLanguage(fileName: string): CodeLanguage {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'typescript';
  return 'javascript';
}

function analyzePythonLocally(code: string): Array<{ level: 'info' | 'log' | 'warn' | 'error' | 'success'; text: string }> {
  const logs: Array<{ level: 'info' | 'log' | 'warn' | 'error' | 'success'; text: string }> = [];
  const lines = code.split(/\r?\n/);
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let errors = 0;

  const blockStarter = /^(def|class|if|elif|else|for|while|try|except|finally|with)\b/;
  lines.forEach((raw, idx) => {
    const lineNo = idx + 1;
    const stripped = raw.replace(/#.*$/, '').trim();
    if (!stripped) return;
    for (const ch of stripped) {
      if (ch === '(') parenDepth++;
      else if (ch === ')') parenDepth--;
      else if (ch === '[') bracketDepth++;
      else if (ch === ']') bracketDepth--;
      else if (ch === '{') braceDepth++;
      else if (ch === '}') braceDepth--;
    }
    if (blockStarter.test(stripped) && !stripped.endsWith(':') && !stripped.includes(':')) {
      logs.push({ level: 'error', text: `Line ${lineNo}: Missing ':' at end of block header.` });
      errors++;
    }
    const printMatch = stripped.match(/print\((.*)\)/);
    if (printMatch) {
      logs.push({ level: 'log', text: `[python preview] ${printMatch[1].replace(/^f?["']|["']$/g, '')}` });
    }
  });

  if (parenDepth !== 0) {
    logs.push({ level: 'error', text: `Unbalanced parentheses (delta ${parenDepth}).` });
    errors++;
  }
  if (bracketDepth !== 0) {
    logs.push({ level: 'error', text: `Unbalanced brackets (delta ${bracketDepth}).` });
    errors++;
  }
  if (braceDepth !== 0) {
    logs.push({ level: 'error', text: `Unbalanced braces (delta ${braceDepth}).` });
    errors++;
  }

  if (errors === 0) {
    logs.push({
      level: 'success',
      text: `Python static check passed (${lines.length} lines). Host shell execution is disabled for safety; use "Debug with Agent" for deep analysis.`,
    });
  }
  return logs;
}

export const AgentCodingStudio: React.FC<AgentCodingStudioProps> = ({
  agentId,
  coding,
  onChangeCoding,
  onAskAgentDebug,
}) => {
  const agent = AGENT_REGISTRY[agentId];
  const accent = agent.theme.accentHex;

  const activeFile = useMemo(
    () => coding.files.find((f) => f.id === coding.activeFileId) || coding.files[0],
    [coding.files, coding.activeFileId]
  );

  const [newFileName, setNewFileName] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [selectedFolder, setSelectedFolder] = useState<string>(coding.folders[0] || 'web');
  const [showNewFile, setShowNewFile] = useState(false);
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [previewSrcDoc, setPreviewSrcDoc] = useState('');
  const [previewNonce, setPreviewNonce] = useState(0);
  const [rightPane, setRightPane] = useState<'preview' | 'console'>('preview');

  const appendLogs = (entries: Array<{ level: 'info' | 'log' | 'warn' | 'error' | 'success'; text: string }>) => {
    const newLogs = entries.map((e, i) => ({
      id: `${agentId}-log-${Date.now()}-${i}`,
      level: e.level,
      text: e.text,
      at: Date.now(),
    }));
    onChangeCoding({
      ...coding,
      terminalLogs: [...newLogs, ...coding.terminalLogs].slice(0, 80),
    });
  };

  // Listen to sandboxed preview console messages
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const payload = event.data as { source?: string; agentId?: string; level?: string; text?: string };
      if (!payload || payload.source !== 'myra-sandbox-console' || payload.agentId !== agentId) return;
      const level =
        payload.level === 'error' || payload.level === 'warn' || payload.level === 'info'
          ? payload.level
          : 'log';
      appendLogs([{ level, text: String(payload.text || '') }]);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  });

  const buildPreviewDoc = () => {
    const htmlFile = coding.files.find((f) => f.language === 'html');
    const cssFiles = coding.files.filter((f) => f.language === 'css');
    const jsFiles = coding.files.filter((f) => f.language === 'javascript');

    const bodyHtml = htmlFile ? htmlFile.content : `<p style="color:#fff;font-family:sans-serif;padding:24px;">No index.html file in project.</p>`;
    const styles = cssFiles.map((f) => f.content).join('\n');
    const scripts = jsFiles.map((f) => f.content).join('\n;\n');

    return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>html, body { background-color: #070b14; margin: 0; } ${styles}</style>
</head>
<body>
${bodyHtml}
<script>
(function(){
  const post = (level, args) => {
    try {
      const text = args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ');
      parent.postMessage({ source: 'myra-sandbox-console', agentId: ${JSON.stringify(agentId)}, level, text }, '*');
    } catch {}
  };
  ['log','warn','error','info'].forEach(lv => {
    const orig = console[lv];
    console[lv] = (...args) => { post(lv, args); orig && orig.apply(console, args); };
  });
  window.addEventListener('error', (e) => post('error', [e.message]));
})();
</script>
<script>
try {
${scripts}
} catch (err) {
  console.error(err && err.message ? err.message : String(err));
}
</script>
</body>
</html>`;
  };

  useEffect(() => {
    if (!previewSrcDoc) {
      setPreviewSrcDoc(buildPreviewDoc());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRun = () => {
    if (activeFile?.language === 'python') {
      const results = analyzePythonLocally(activeFile.content);
      appendLogs(results);
      setRightPane('console');
      return;
    }
    setPreviewSrcDoc(buildPreviewDoc());
    setPreviewNonce((n) => n + 1);
    appendLogs([{ level: 'info', text: `Preview executed for ${coding.projectName} (${new Date().toLocaleTimeString()}).` }]);
    setRightPane('preview');
  };

  const handleUpdateFileContent = (content: string) => {
    if (!activeFile) return;
    onChangeCoding({
      ...coding,
      files: coding.files.map((f) =>
        f.id === activeFile.id ? { ...f, content, updatedAt: Date.now() } : f
      ),
    });
  };

  const handleCreateFile = () => {
    const clean = newFileName.trim();
    if (!clean) return;
    const lang = inferLanguage(clean);
    const file: WorkspaceCodeFile = {
      id: `${agentId}-cf-${Date.now()}`,
      folder: selectedFolder || coding.folders[0] || 'web',
      name: clean,
      language: lang,
      content: lang === 'python' ? `# ${clean}\nprint("Ready")\n` : `// ${clean}\nconsole.log("${clean} loaded");\n`,
      updatedAt: Date.now(),
    };
    onChangeCoding({
      ...coding,
      files: [...coding.files, file],
      activeFileId: file.id,
    });
    setNewFileName('');
    setShowNewFile(false);
  };

  const handleCreateFolder = () => {
    const clean = newFolderName.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    if (!clean || coding.folders.includes(clean)) return;
    onChangeCoding({
      ...coding,
      folders: [...coding.folders, clean],
    });
    setSelectedFolder(clean);
    setNewFolderName('');
    setShowNewFolder(false);
  };

  const handleDeleteFile = (id: string) => {
    if (coding.files.length <= 1) return;
    const next = coding.files.filter((f) => f.id !== id);
    onChangeCoding({
      ...coding,
      files: next,
      activeFileId: coding.activeFileId === id ? next[0].id : coding.activeFileId,
    });
  };

  const handleDownloadActiveFile = () => {
    if (!activeFile) return;
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportProject = () => {
    const blob = new Blob([JSON.stringify(coding, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${coding.projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.project.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const lineCount = (activeFile?.content || '').split(/\r?\n/).length;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#080c16] text-slate-100">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#0b101d] px-3 py-2">
        <div className="flex items-center gap-2">
          <Code2 className="h-4 w-4" style={{ color: accent }} />
          <span className="text-xs font-semibold text-white">{coding.projectName}</span>
          {activeFile && (
            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase text-slate-300">
              {activeFile.language}
            </span>
          )}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleRun}
            className="inline-flex items-center gap-1 rounded-md px-3 py-1 text-[11px] font-semibold text-white"
            style={{ backgroundColor: accent }}
          >
            <Play className="h-3 w-3" />
            <span>{activeFile?.language === 'python' ? 'Validate Python' : 'Run Preview'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!activeFile) return;
              onAskAgentDebug(
                `Review and debug this ${activeFile.language} file (${activeFile.name}) from my ${agent.name} Coding Studio. Suggest concrete fixes:\n\n\`\`\`${activeFile.language}\n${activeFile.content.slice(0, 3000)}\n\`\`\``
              );
            }}
            className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10"
          >
            <Bug className="h-3 w-3" />
            <span>Debug with {agent.name}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadActiveFile}
            className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10"
            title="Download active file"
          >
            <Download className="h-3 w-3" />
            <span className="hidden sm:inline">File</span>
          </button>
          <button
            type="button"
            onClick={handleExportProject}
            className="rounded-md border border-white/15 bg-white/[0.06] px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10"
          >
            Export JSON
          </button>
        </div>
      </div>

      {/* Main split */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[210px_1fr_1fr]">
        {/* Explorer */}
        <aside className="flex max-h-48 flex-col border-b border-white/10 bg-[#0a0f1c] lg:max-h-none lg:border-r lg:border-b-0">
          <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Explorer</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowNewFolder((v) => !v)}
                className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                title="New folder"
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowNewFile((v) => !v)}
                className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                title="New file"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {showNewFolder && (
            <div className="flex gap-1 border-b border-white/10 p-2">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="folder-name"
                className="min-w-0 flex-1 rounded border border-white/15 bg-black/40 px-2 py-1 text-[11px] text-white focus:outline-none"
              />
              <button type="button" onClick={handleCreateFolder} className="rounded px-2 py-1 text-[10px] font-semibold text-white" style={{ backgroundColor: accent }}>
                Add
              </button>
            </div>
          )}

          {showNewFile && (
            <div className="space-y-1.5 border-b border-white/10 p-2">
              <select
                value={selectedFolder}
                onChange={(e) => setSelectedFolder(e.target.value)}
                className="w-full rounded border border-white/15 bg-black/40 px-2 py-1 text-[11px] text-white"
              >
                {coding.folders.map((fld) => (
                  <option key={fld} value={fld}>
                    {fld}/
                  </option>
                ))}
              </select>
              <div className="flex gap-1">
                <input
                  type="text"
                  value={newFileName}
                  onChange={(e) => setNewFileName(e.target.value)}
                  placeholder="script.js / app.py"
                  className="min-w-0 flex-1 rounded border border-white/15 bg-black/40 px-2 py-1 text-[11px] text-white focus:outline-none"
                />
                <button type="button" onClick={handleCreateFile} className="rounded px-2 py-1 text-[10px] font-semibold text-white" style={{ backgroundColor: accent }}>
                  Add
                </button>
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-2 space-y-2">
            {coding.folders.map((folder) => {
              const folderFiles = coding.files.filter((f) => f.folder === folder);
              return (
                <div key={folder}>
                  <button
                    type="button"
                    onClick={() => setSelectedFolder(folder)}
                    className="flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-[11px] font-medium text-slate-300 hover:bg-white/[0.05]"
                  >
                    <Folder className="h-3 w-3" style={{ color: accent }} />
                    <span>{folder}</span>
                  </button>
                  <div className="ml-3 mt-0.5 space-y-0.5">
                    {folderFiles.map((file) => {
                      const isCur = file.id === activeFile?.id;
                      return (
                        <div
                          key={file.id}
                          className={`group flex items-center justify-between rounded px-2 py-1 text-[11px] ${
                            isCur
                              ? 'bg-white/12 text-white'
                              : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onChangeCoding({ ...coding, activeFileId: file.id })}
                            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                          >
                            <FileCode2 className="h-3 w-3 shrink-0" />
                            <span className="truncate">{file.name}</span>
                          </button>
                          {coding.files.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteFile(file.id)}
                              className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-rose-300"
                              title="Delete file"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Line-numbered editor */}
        <div className="flex min-h-[260px] flex-col border-b border-white/10 bg-[#060911] lg:border-r lg:border-b-0">
          <div className="flex items-center justify-between border-b border-white/10 bg-[#0b101d] px-3 py-1.5 text-[11px]">
            <span className="font-mono text-slate-200">
              {activeFile ? `${activeFile.folder}/${activeFile.name}` : 'No file selected'}
            </span>
            <span className="text-slate-500">{lineCount} lines</span>
          </div>
          <div className="relative flex min-h-0 flex-1 overflow-auto font-mono text-xs leading-6">
            <div className="select-none border-r border-white/10 bg-black/30 px-2.5 py-3 text-right text-slate-600">
              {Array.from({ length: Math.max(lineCount, 12) }).map((_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>
            <textarea
              value={activeFile?.content || ''}
              onChange={(e) => handleUpdateFileContent(e.target.value)}
              spellCheck={false}
              wrap="off"
              className="min-h-full w-full flex-1 resize-none overflow-x-auto whitespace-pre bg-transparent p-3 font-mono text-xs leading-6 text-slate-100 focus:outline-none"
              aria-label="Code editor"
            />
          </div>
        </div>

        {/* Live preview & console */}
        <div className="flex min-h-[240px] flex-col bg-[#080c16]">
          <div className="flex items-center justify-between border-b border-white/10 bg-[#0b101d] px-3 py-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setRightPane('preview')}
                className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                  rightPane === 'preview' ? 'bg-white/14 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Live Preview
              </button>
              <button
                type="button"
                onClick={() => setRightPane('console')}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium ${
                  rightPane === 'console' ? 'bg-white/14 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <TerminalIcon className="h-3 w-3" />
                <span>Console ({coding.terminalLogs.length})</span>
              </button>
            </div>
            {rightPane === 'console' && (
              <button
                type="button"
                onClick={() => onChangeCoding({ ...coding, terminalLogs: [] })}
                className="text-[10px] text-slate-400 hover:text-white"
              >
                Clear
              </button>
            )}
          </div>

          {rightPane === 'preview' ? (
            <iframe
              key={previewNonce}
              title={`${agent.name} Code Preview`}
              srcDoc={previewSrcDoc}
              sandbox="allow-scripts"
              className="h-full min-h-[220px] w-full flex-1 border-0 bg-[#070b14]"
            />
          ) : (
            <div className="flex-1 overflow-y-auto bg-[#05080f] p-3 font-mono text-[11px] space-y-1.5">
              {coding.terminalLogs.length === 0 ? (
                <p className="text-slate-500">Console empty. Run your preview or validate Python.</p>
              ) : (
                coding.terminalLogs.map((log) => (
                  <div
                    key={log.id}
                    className={`rounded border px-2 py-1 ${
                      log.level === 'error'
                        ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                        : log.level === 'warn'
                        ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                        : log.level === 'success'
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                        : 'border-white/5 bg-white/[0.03] text-slate-200'
                    }`}
                  >
                    <span className="mr-2 text-[9px] uppercase opacity-70">{log.level}</span>
                    <span className="break-words">{log.text}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
