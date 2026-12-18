import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Copy,
  Cpu,
  FolderOpen,
  FolderPlus,
  Pencil,
  Trash2,
  Clock,
  CheckCircle2,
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
    openProjectAtPath,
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

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Hero Header */}
      <section className="rounded-lg border border-slate-300 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              Offline-First Desktop Engineering Environment
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">
              NEXTGEN Electronics Studio
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Design 3D hardware assemblies, validate canonical circuits, compile real C/C++ firmware, and simulate microcontroller behavior locally.
            </p>
          </div>

          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() => navigate('/new-project')}
              className="inline-flex items-center gap-2 rounded-md bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 transition-colors"
            >
              <FolderPlus className="h-4 w-4" />
              New Project
            </button>
            <button
              type="button"
              disabled={!isNativeRuntime}
              onClick={handleOpenExternalFolder}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <FolderOpen className="h-4 w-4" />
              Open Folder
            </button>
          </div>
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
          <div className="rounded-lg border border-dashed border-slate-300 bg-white/60 p-10 text-center dark:border-slate-700 dark:bg-slate-900/50">
            <Cpu className="mx-auto h-8 w-8 text-slate-400" />
            <h3 className="mt-3 text-sm font-semibold">No Electronics Projects Yet</h3>
            <p className="mt-1 text-xs text-slate-500">
              Create your first portable Arduino Uno project to initialize canonical project, circuit, and firmware files on disk.
            </p>
            <button
              type="button"
              onClick={() => navigate('/new-project')}
              className="mt-4 inline-flex items-center gap-1.5 rounded bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              Create Arduino Uno Project
            </button>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {projects.map((proj) => (
              <div
                key={proj.id}
                className="flex flex-col justify-between rounded-lg border border-slate-300 bg-white p-4 transition-colors hover:border-cyan-500/60 dark:border-slate-800 dark:bg-slate-900"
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
