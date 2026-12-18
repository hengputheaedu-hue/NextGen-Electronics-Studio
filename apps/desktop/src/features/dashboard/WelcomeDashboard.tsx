import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Copy,
  Cpu,
  Database,
  FolderOpen,
  FolderPlus,
  Pencil,
  Trash2,
  Clock,
  CheckCircle2,
  Wrench,
} from 'lucide-react';
import { useStudioStore } from '../../stores/useStudioStore';
import { studioApi } from '../../services/studioApi';
import type { ProjectRecord } from '../../types/studio';

export function WelcomeDashboard() {
  const navigate = useNavigate();
  const {
    projects,
    isNativeRuntime,
    isBusy,
    toolchainStatus,
    openProjectAtPath,
    loadSandboxWorkspace,
    renameExistingProject,
    duplicateExistingProject,
    deleteExistingProject,
  } = useStudioStore();

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<ProjectRecord | null>(null);
  const [deleteFilesOnDisk, setDeleteFilesOnDisk] = useState(false);

  const handleOpen = async (rootPath: string) => {
    await openProjectAtPath(rootPath);
    navigate('/lab-3d');
  };

  const handleOpenExternalFolder = async () => {
    const dir = await studioApi.pickDirectory('Open Portable Electronics Project Folder');
    if (dir) {
      await handleOpen(dir);
    }
  };

  const handleConfirmRename = async (projectId: string) => {
    if (!renameDraft.trim()) return;
    await renameExistingProject(projectId, renameDraft.trim());
    setRenamingId(null);
  };

  const handleDuplicate = async (project: ProjectRecord) => {
    await duplicateExistingProject(project.id, `${project.name} Copy`);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteExistingProject(deleteTarget.id, deleteFilesOnDisk);
    setDeleteTarget(null);
    setDeleteFilesOnDisk(false);
  };

  const handleLaunchSandbox = () => {
    loadSandboxWorkspace();
    navigate('/lab-3d');
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Hero Header */}
      <section className="studio-surface rounded-xl border p-6 shadow-xs">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              Offline-First Desktop Engineering Environment
            </div>
            <h1 className="mt-2.5 text-2xl font-bold tracking-tight">
              NEXTGEN Electronics Studio
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Design 3D hardware assemblies, validate canonical circuits, compile real C/C++ firmware, and simulate microcontroller behavior side-by-side locally.
            </p>
          </div>

          <div className="flex flex-wrap shrink-0 gap-2">
            <button
              type="button"
              onClick={() => navigate('/new-project')}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-cyan-500 transition-colors"
            >
              <FolderPlus className="h-4 w-4" />
              New Project
            </button>
            <button
              type="button"
              onClick={handleLaunchSandbox}
              className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2 text-xs font-semibold text-cyan-700 hover:bg-cyan-500/20 dark:text-cyan-300 transition-colors"
            >
              <Box className="h-4 w-4" />
              Launch 3D Blink Sandbox
            </button>
            <button
              type="button"
              disabled={!isNativeRuntime}
              onClick={handleOpenExternalFolder}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <FolderOpen className="h-4 w-4" />
              Open Folder
            </button>
          </div>
        </div>

        {/* Live System Readiness Strip */}
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-4 text-[11px] dark:border-slate-700/50">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-medium ${
              toolchainStatus?.found
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
            }`}
          >
            <Wrench className="h-3 w-3" />
            {toolchainStatus?.found
              ? `arduino-cli ${toolchainStatus.version ?? 'detected'}${toolchainStatus.avrCoreInstalled ? ' · AVR Ready' : ''}`
              : 'arduino-cli not detected (check Hardware Manager)'}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 font-medium text-cyan-700 dark:text-cyan-300">
            <Cpu className="h-3 w-3" />
            avr8js ATmega328P Worker Ready
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-100/80 px-2.5 py-0.5 font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
            <Database className="h-3 w-3" />
            SQLite Local WAL Ready
          </span>
          <span className="ml-auto hidden sm:inline text-slate-400 font-mono text-[10px]">
            Tip: Press Ctrl+K for Command Palette
          </span>
        </div>
      </section>

      {/* Indexed & Recent Projects */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Recent & Indexed Projects ({projects.length})
          </h2>
        </div>

        {projects.length === 0 ? (
          <div className="studio-surface rounded-xl border border-dashed p-10 text-center">
            <Cpu className="mx-auto h-8 w-8 text-cyan-500/80" />
            <h3 className="mt-3 text-sm font-semibold">No Electronics Projects Yet</h3>
            <p className="mt-1 text-xs text-slate-500">
              Create your first portable Arduino Uno project or launch the interactive Split Code + 3D Blink Sandbox.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => navigate('/new-project')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                Create Arduino Uno Project
              </button>
              <button
                type="button"
                onClick={handleLaunchSandbox}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-1.5 text-xs font-semibold text-cyan-700 hover:bg-cyan-500/20 dark:text-cyan-300"
              >
                <Box className="h-3.5 w-3.5" />
                Try 3D Sandbox
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {projects.map((proj) => (
              <div
                key={proj.id}
                className="studio-surface flex flex-col justify-between rounded-xl border p-4 shadow-2xs transition-all hover:border-cyan-500/60 hover:shadow-md"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    {renamingId === proj.id ? (
                      <div className="flex flex-1 gap-1.5">
                        <input
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleConfirmRename(proj.id);
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                          className="flex-1 rounded border border-cyan-500 bg-transparent px-2 py-0.5 text-sm font-semibold outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => void handleConfirmRename(proj.id)}
                          className="rounded bg-cyan-600 px-2 py-0.5 text-xs text-white"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleOpen(proj.rootPath)}
                        className="text-left text-sm font-semibold hover:text-cyan-500"
                      >
                        {proj.name}
                      </button>
                    )}
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {proj.boardComponentId}
                    </span>
                  </div>

                  {proj.description && (
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                      {proj.description}
                    </p>
                  )}

                  <div className="mt-2 truncate font-mono text-[11px] text-slate-500" title={proj.rootPath}>
                    {proj.rootPath}
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-2.5 dark:border-slate-800">
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                    <Clock className="h-3 w-3" />
                    {new Date(proj.updatedAt).toLocaleString()}
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleOpen(proj.rootPath)}
                      className="rounded bg-cyan-600/15 px-2 py-1 text-[11px] font-medium text-cyan-700 hover:bg-cyan-600/25 dark:text-cyan-300"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      title="Rename Project"
                      onClick={() => {
                        setRenamingId(proj.id);
                        setRenameDraft(proj.name);
                      }}
                      className="rounded p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Duplicate Project"
                      onClick={() => void handleDuplicate(proj)}
                      className="rounded p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Delete Project"
                      onClick={() => setDeleteTarget(proj)}
                      className="rounded p-1 text-rose-500 hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Delete Confirmation Dialog */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-300 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <h3 className="text-base font-bold text-rose-600 dark:text-rose-400">
              Delete Project "{deleteTarget.name}"?
            </h3>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
              This will remove the project from your local SQLite index. Choose whether to also permanently delete the portable project directory on disk.
            </p>
            <label className="mt-3 flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={deleteFilesOnDisk}
                onChange={(e) => setDeleteFilesOnDisk(e.target.checked)}
              />
              Also permanently delete files at <span className="font-mono">{deleteTarget.rootPath}</span>
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteFilesOnDisk(false);
                }}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="rounded bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
