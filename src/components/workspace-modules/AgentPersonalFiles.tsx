import React, { useMemo, useRef, useState } from 'react';
import {
  Box,
  Code2,
  Download,
  FileText,
  Folder,
  FolderPlus,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { AGENT_REGISTRY, type AgentId } from '../../types/agents';
import type {
  Workspace3DStudioState,
  WorkspaceCodingState,
  WorkspaceFileManagerState,
  WorkspaceVirtualFile,
} from '../../types/agentWorkspace';

interface AgentPersonalFilesProps {
  agentId: AgentId;
  files: WorkspaceFileManagerState;
  studio: Workspace3DStudioState;
  coding: WorkspaceCodingState;
  onChangeFiles: (next: WorkspaceFileManagerState) => void;
  onOpenSection: (section: 'studio3d' | 'coding') => void;
}

export const AgentPersonalFiles: React.FC<AgentPersonalFilesProps> = ({
  agentId,
  files,
  studio,
  coding,
  onChangeFiles,
  onOpenSection,
}) => {
  const agent = AGENT_REGISTRY[agentId];
  const accent = agent.theme.accentHex;
  const uploadRef = useRef<HTMLInputElement | null>(null);

  const [selectedFileId, setSelectedFileId] = useState<string | null>(files.files[0]?.id || null);
  const [newFolder, setNewFolder] = useState('');
  const [newFileName, setNewFileName] = useState('');

  const folderFiles = useMemo(
    () => files.files.filter((f) => f.folder === files.activeFolder),
    [files.files, files.activeFolder]
  );

  const selectedFile = useMemo(
    () => files.files.find((f) => f.id === selectedFileId) || null,
    [files.files, selectedFileId]
  );

  const handleCreateFolder = () => {
    const clean = newFolder.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    if (!clean || files.folders.includes(clean)) return;
    onChangeFiles({ ...files, folders: [...files.folders, clean], activeFolder: clean });
    setNewFolder('');
  };

  const handleCreateFile = () => {
    const clean = newFileName.trim();
    if (!clean) return;
    const item: WorkspaceVirtualFile = {
      id: `${agentId}-vf-${Date.now()}`,
      folder: files.activeFolder,
      name: clean,
      mimeType: clean.endsWith('.json') ? 'application/json' : 'text/plain',
      sizeBytes: 0,
      content: '',
      kind: 'note',
      updatedAt: Date.now(),
    };
    onChangeFiles({ ...files, files: [item, ...files.files] });
    setSelectedFileId(item.id);
    setNewFileName('');
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const uploaded = e.target.files?.[0];
    if (!uploaded) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      const item: WorkspaceVirtualFile = {
        id: `${agentId}-up-${Date.now()}`,
        folder: files.activeFolder,
        name: uploaded.name,
        mimeType: uploaded.type || 'text/plain',
        sizeBytes: uploaded.size,
        content: content.slice(0, 200000),
        kind: 'upload',
        updatedAt: Date.now(),
      };
      onChangeFiles({ ...files, files: [item, ...files.files] });
      setSelectedFileId(item.id);
    };
    reader.readAsText(uploaded);
    e.target.value = '';
  };

  const handleDownload = (file: WorkspaceVirtualFile) => {
    const blob = new Blob([file.content], { type: file.mimeType || 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleUpdateContent = (content: string) => {
    if (!selectedFile) return;
    onChangeFiles({
      ...files,
      files: files.files.map((f) =>
        f.id === selectedFile.id
          ? { ...f, content, sizeBytes: new Blob([content]).size, updatedAt: Date.now() }
          : f
      ),
    });
  };

  const handleDelete = (id: string) => {
    const next = files.files.filter((f) => f.id !== id);
    onChangeFiles({ ...files, files: next });
    if (selectedFileId === id) setSelectedFileId(next[0]?.id || null);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#080c16] text-slate-100">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0b101d] px-4 py-2.5">
        <div>
          <h3 className="text-sm font-semibold text-white">{agent.name} Personal File Manager</h3>
          <p className="text-[11px] text-slate-400">
            Isolated folders for {agent.name} notes, uploads, 3D exports, and code snapshots.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => uploadRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload File</span>
          </button>
          <input ref={uploadRef} type="file" onChange={handleUpload} className="hidden" />
        </div>
      </div>

      {/* Main layout */}
      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[200px_250px_1fr]">
        {/* Folders */}
        <aside className="border-b border-white/10 bg-[#0a0f1c] p-3 md:border-r md:border-b-0">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Folders</p>
          <div className="space-y-1">
            {files.folders.map((fld) => {
              const active = files.activeFolder === fld;
              const count = files.files.filter((f) => f.folder === fld).length;
              return (
                <button
                  key={fld}
                  type="button"
                  onClick={() => onChangeFiles({ ...files, activeFolder: fld })}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition ${
                    active ? 'bg-white/12 text-white' : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Folder className="h-3.5 w-3.5 shrink-0" style={active ? { color: accent } : undefined} />
                    <span className="truncate">{fld}</span>
                  </span>
                  <span className="text-[10px] text-slate-500">{count}</span>
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex gap-1">
            <input
              type="text"
              value={newFolder}
              onChange={(e) => setNewFolder(e.target.value)}
              placeholder="new-folder"
              className="min-w-0 flex-1 rounded border border-white/15 bg-black/40 px-2 py-1 text-[11px] text-white focus:outline-none"
            />
            <button
              type="button"
              onClick={handleCreateFolder}
              className="rounded border border-white/15 bg-white/[0.06] p-1 text-slate-200 hover:bg-white/10"
              title="Create folder"
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Quick links to studio projects */}
          <div className="mt-5 space-y-2 border-t border-white/10 pt-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Linked Workspaces</p>
            <button
              type="button"
              onClick={() => onOpenSection('studio3d')}
              className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-white/[0.07]"
            >
              <span className="flex items-center gap-1.5">
                <Box className="h-3.5 w-3.5" style={{ color: accent }} />
                3D Scenes
              </span>
              <span>{studio.projects.length}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenSection('coding')}
              className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-white/[0.07]"
            >
              <span className="flex items-center gap-1.5">
                <Code2 className="h-3.5 w-3.5" style={{ color: accent }} />
                Code Files
              </span>
              <span>{coding.files.length}</span>
            </button>
          </div>
        </aside>

        {/* File list */}
        <div className="flex flex-col border-b border-white/10 bg-[#080d18] p-3 md:border-r md:border-b-0">
          <div className="mb-2 flex gap-1">
            <input
              type="text"
              value={newFileName}
              onChange={(e) => setNewFileName(e.target.value)}
              placeholder="new-note.md"
              className="min-w-0 flex-1 rounded border border-white/15 bg-black/40 px-2 py-1 text-[11px] text-white focus:outline-none"
            />
            <button
              type="button"
              onClick={handleCreateFile}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-white"
              style={{ backgroundColor: accent }}
            >
              <Plus className="h-3 w-3" />
              <span>Add</span>
            </button>
          </div>
          <div className="flex-1 overflow-y-auto space-y-1">
            {folderFiles.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">Folder &ldquo;{files.activeFolder}&rdquo; is empty.</p>
            ) : (
              folderFiles.map((file) => {
                const isSel = file.id === selectedFile?.id;
                return (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => setSelectedFileId(file.id)}
                    className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                      isSel
                        ? 'border-white/25 bg-white/10 text-white'
                        : 'border-transparent text-slate-300 hover:bg-white/[0.05]'
                    }`}
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0" style={isSel ? { color: accent } : undefined} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{file.name}</p>
                      <p className="text-[10px] text-slate-500">{file.sizeBytes} bytes</p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* File editor */}
        <div className="flex min-h-[240px] flex-col bg-[#060911]">
          {selectedFile ? (
            <>
              <div className="flex items-center justify-between border-b border-white/10 bg-[#0b101d] px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">
                    {selectedFile.folder}/{selectedFile.name}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    Updated {new Date(selectedFile.updatedAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleDownload(selectedFile)}
                    className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/[0.06] px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10"
                  >
                    <Download className="h-3 w-3" />
                    <span>Download</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(selectedFile.id)}
                    className="rounded border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                    title="Delete file"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <textarea
                value={selectedFile.content}
                onChange={(e) => handleUpdateContent(e.target.value)}
                className="flex-1 resize-none bg-transparent p-4 font-mono text-xs leading-6 text-slate-100 focus:outline-none"
                placeholder="Write file contents..."
              />
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center text-xs text-slate-500">
              Select or create a file to inspect and edit it.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
