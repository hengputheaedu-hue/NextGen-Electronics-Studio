import { create } from 'zustand';
import { validateCircuitStructure, type ValidationIssue } from '@nextgen/circuit-schema';
import type { ProjectDocument } from '@nextgen/project-schema';
import { studioApi } from '../services/studioApi';
import {
  updaterService,
  type AvailableUpdateInfo,
  type UpdateDownloadProgress,
} from '../services/updaterService';
import type {
  AppInfo,
  BottomPanelTab,
  CreateProjectRequest,
  LoadedProjectWorkspace,
  ProjectRecord,
  StudioLogEntry,
  ThemeMode,
} from '../types/studio';

interface StudioStoreState {
  appInfo: AppInfo | null;
  isNativeRuntime: boolean;
  theme: ThemeMode;
  gridSnapMm: number;
  defaultProjectsDir: string;
  projects: ProjectRecord[];
  activeWorkspace: LoadedProjectWorkspace | null;
  isDirty: boolean;
  isBusy: boolean;
  errorBanner: string | null;
  statusMessage: string;
  bottomTab: BottomPanelTab;
  bottomPanelOpen: boolean;
  rightSidebarOpen: boolean;
  logs: StudioLogEntry[];
  validationIssues: ValidationIssue[];

  updateStatus: 'idle' | 'checking' | 'up-to-date' | 'available' | 'downloading' | 'error';
  availableUpdate: AvailableUpdateInfo | null;
  updateProgress: UpdateDownloadProgress | null;
  updateMessage: string | null;

  bootstrap: () => Promise<void>;
  refreshProjects: () => Promise<void>;
  createNewProject: (request: CreateProjectRequest) => Promise<LoadedProjectWorkspace>;
  openProjectAtPath: (rootPath: string) => Promise<LoadedProjectWorkspace>;
  saveActiveProject: () => Promise<void>;
  renameExistingProject: (projectId: string, newName: string) => Promise<void>;
  duplicateExistingProject: (projectId: string, newName: string) => Promise<void>;
  deleteExistingProject: (projectId: string, deleteFilesOnDisk: boolean) => Promise<void>;
  updateProjectMetadata: (patch: Partial<ProjectDocument>) => void;
  updateFirmwareEntryContent: (content: string) => void;
  setTheme: (theme: ThemeMode) => Promise<void>;
  setGridSnapMm: (mm: number) => Promise<void>;
  setDefaultProjectsDir: (dir: string) => Promise<void>;
  setBottomTab: (tab: BottomPanelTab) => void;
  toggleBottomPanel: () => void;
  toggleRightSidebar: () => void;
  clearError: () => void;
  appendLog: (level: StudioLogEntry['level'], source: string, message: string) => void;
  checkForUpdates: () => Promise<void>;
  installAvailableUpdate: () => Promise<void>;
}

function applyDocumentTheme(theme: ThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

function makeLog(
  level: StudioLogEntry['level'],
  source: string,
  message: string
): StudioLogEntry {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toLocaleTimeString(),
    level,
    source,
    message,
  };
}

export const useStudioStore = create<StudioStoreState>((set, get) => ({
  appInfo: null,
  isNativeRuntime: studioApi.isNativeRuntime(),
  theme: 'dark',
  gridSnapMm: 2.54,
  defaultProjectsDir: '',
  projects: [],
  activeWorkspace: null,
  isDirty: false,
  isBusy: false,
  errorBanner: null,
  statusMessage: 'Ready — Offline Mode',
  bottomTab: 'diagnostics',
  bottomPanelOpen: true,
  rightSidebarOpen: true,
  logs: [
    makeLog(
      'info',
      'StudioCore',
      'NEXTGEN Electronics Studio initialized (Phase 1 Desktop Foundation — Offline-First).'
    ),
  ],
  validationIssues: [],

  updateStatus: 'idle',
  availableUpdate: null,
  updateProgress: null,
  updateMessage: null,

  bootstrap: async () => {
    set({ isBusy: true, errorBanner: null });
    try {
      const [appInfo, settings, projects] = await Promise.all([
        studioApi.getAppInfo(),
        studioApi.getSettings(),
        studioApi.listProjects(),
      ]);

      const savedTheme = settings.theme === 'light' ? 'light' : 'dark';
      const savedGrid =
        typeof settings.gridSnapMm === 'number' && settings.gridSnapMm > 0
          ? settings.gridSnapMm
          : 2.54;
      const savedDir =
        typeof settings.defaultProjectsDir === 'string' && settings.defaultProjectsDir.length > 0
          ? settings.defaultProjectsDir
          : appInfo.defaultProjectsDir;

      applyDocumentTheme(savedTheme);

      set((state) => ({
        appInfo,
        theme: savedTheme,
        gridSnapMm: savedGrid,
        defaultProjectsDir: savedDir,
        projects,
        isBusy: false,
        statusMessage: `Loaded ${projects.length} indexed project${projects.length === 1 ? '' : 's'}`,
        logs: [
          ...state.logs,
          makeLog(
            'info',
            'Database',
            `SQLite ready. Indexed projects: ${projects.length}. Runtime: ${appInfo.platform}.`
          ),
        ],
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      set((state) => ({
        isBusy: false,
        errorBanner: msg,
        logs: [...state.logs, makeLog('error', 'Bootstrap', msg)],
      }));
    }
  },

  refreshProjects: async () => {
    try {
      const projects = await studioApi.listProjects();
      set({ projects });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      set({ errorBanner: msg });
    }
  },

  createNewProject: async (request) => {
    set({ isBusy: true, errorBanner: null });
    try {
      const workspace = await studioApi.createProject(request);
      const projects = await studioApi.listProjects();
      const validationIssues = validateCircuitStructure(workspace.circuit);
      set((state) => ({
        activeWorkspace: workspace,
        projects,
        isDirty: false,
        isBusy: false,
        validationIssues,
        statusMessage: `Created "${workspace.project.name}"`,
        logs: [
          ...state.logs,
          makeLog(
            'info',
            'ProjectService',
            `Created portable project "${workspace.project.name}" at ${workspace.rootPath}`
          ),
        ],
      }));
      return workspace;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      set((state) => ({
        isBusy: false,
        errorBanner: msg,
        logs: [...state.logs, makeLog('error', 'ProjectService', msg)],
      }));
      throw err;
    }
  },

  openProjectAtPath: async (rootPath) => {
    set({ isBusy: true, errorBanner: null });
    try {
      const workspace = await studioApi.openProject(rootPath);
      const projects = await studioApi.listProjects();
      const validationIssues = validateCircuitStructure(workspace.circuit);
      set((state) => ({
        activeWorkspace: workspace,
        projects,
        isDirty: false,
        isBusy: false,
        validationIssues,
        statusMessage: `Opened "${workspace.project.name}"`,
        logs: [
          ...state.logs,
          makeLog('info', 'ProjectService', `Opened "${workspace.project.name}" (${workspace.rootPath})`),
        ],
      }));
      return workspace;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      set((state) => ({
        isBusy: false,
        errorBanner: msg,
        logs: [...state.logs, makeLog('error', 'ProjectService', msg)],
      }));
      throw err;
    }
  },

  saveActiveProject: async () => {
    const current = get().activeWorkspace;
    if (!current) return;
    set({ isBusy: true, errorBanner: null });
    try {
      const saved = await studioApi.saveProject({
        rootPath: current.rootPath,
        project: current.project,
        circuit: current.circuit,
        firmwareEntryContent: current.firmwareEntryContent,
      });
      const projects = await studioApi.listProjects();
      set((state) => ({
        activeWorkspace: saved,
        projects,
        isDirty: false,
        isBusy: false,
        statusMessage: `Saved "${saved.project.name}"`,
        logs: [
          ...state.logs,
          makeLog('info', 'ProjectService', `Atomically saved "${saved.project.name}" to disk & SQLite.`),
        ],
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      set((state) => ({
        isBusy: false,
        errorBanner: msg,
        logs: [...state.logs, makeLog('error', 'ProjectService', msg)],
      }));
    }
  },

  renameExistingProject: async (projectId, newName) => {
    set({ isBusy: true, errorBanner: null });
    try {
      const updated = await studioApi.renameProject(projectId, newName);
      const projects = await studioApi.listProjects();
      set((state) => ({
        projects,
        isBusy: false,
        activeWorkspace:
          state.activeWorkspace?.project.projectId === projectId
            ? {
                ...state.activeWorkspace,
                project: {
                  ...state.activeWorkspace.project,
                  name: updated.name,
                  updatedAt: updated.updatedAt,
                },
              }
            : state.activeWorkspace,
        statusMessage: `Renamed project to "${updated.name}"`,
        logs: [...state.logs, makeLog('info', 'ProjectService', `Renamed project to "${updated.name}"`)],
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      set({ isBusy: false, errorBanner: msg });
    }
  },

  duplicateExistingProject: async (projectId, newName) => {
    set({ isBusy: true, errorBanner: null });
    try {
      const duplicated = await studioApi.duplicateProject(projectId, newName);
      const projects = await studioApi.listProjects();
      set((state) => ({
        projects,
        isBusy: false,
        statusMessage: `Duplicated as "${duplicated.project.name}"`,
        logs: [
          ...state.logs,
          makeLog('info', 'ProjectService', `Duplicated project to ${duplicated.rootPath}`),
        ],
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      set({ isBusy: false, errorBanner: msg });
    }
  },

  deleteExistingProject: async (projectId, deleteFilesOnDisk) => {
    set({ isBusy: true, errorBanner: null });
    try {
      await studioApi.deleteProject(projectId, deleteFilesOnDisk);
      const projects = await studioApi.listProjects();
      set((state) => ({
        projects,
        isBusy: false,
        activeWorkspace:
          state.activeWorkspace?.project.projectId === projectId ? null : state.activeWorkspace,
        isDirty: state.activeWorkspace?.project.projectId === projectId ? false : state.isDirty,
        statusMessage: deleteFilesOnDisk
          ? 'Deleted project from index and disk'
          : 'Removed project from recent index',
        logs: [
          ...state.logs,
          makeLog(
            'warning',
            'ProjectService',
            deleteFilesOnDisk
              ? `Deleted project ${projectId} from SQLite and disk.`
              : `Removed project ${projectId} from SQLite index (files kept on disk).`
          ),
        ],
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      set({ isBusy: false, errorBanner: msg });
    }
  },

  updateProjectMetadata: (patch) => {
    set((state) => {
      if (!state.activeWorkspace) return state;
      return {
        activeWorkspace: {
          ...state.activeWorkspace,
          project: {
            ...state.activeWorkspace.project,
            ...patch,
          },
        },
        isDirty: true,
      };
    });
  },

  updateFirmwareEntryContent: (content) => {
    set((state) => {
      if (!state.activeWorkspace) return state;
      return {
        activeWorkspace: {
          ...state.activeWorkspace,
          firmwareEntryContent: content,
        },
        isDirty: true,
      };
    });
  },

  setTheme: async (theme) => {
    applyDocumentTheme(theme);
    set({ theme });
    try {
      await studioApi.setSetting('theme', theme);
    } catch {
      // Ignore in non-native preview
    }
  },

  setGridSnapMm: async (gridSnapMm) => {
    set({ gridSnapMm });
    try {
      await studioApi.setSetting('gridSnapMm', gridSnapMm);
    } catch {
      // Ignore in non-native preview
    }
  },

  setDefaultProjectsDir: async (defaultProjectsDir) => {
    set({ defaultProjectsDir });
    try {
      await studioApi.setSetting('defaultProjectsDir', defaultProjectsDir);
    } catch {
      // Ignore in non-native preview
    }
  },

  setBottomTab: (bottomTab) => set({ bottomTab, bottomPanelOpen: true }),
  toggleBottomPanel: () => set((s) => ({ bottomPanelOpen: !s.bottomPanelOpen })),
  toggleRightSidebar: () => set((s) => ({ rightSidebarOpen: !s.rightSidebarOpen })),
  clearError: () => set({ errorBanner: null }),
  appendLog: (level, source, message) =>
    set((s) => ({ logs: [...s.logs, makeLog(level, source, message)] })),

  checkForUpdates: async () => {
    set({
      updateStatus: 'checking',
      updateMessage: 'Checking signed release feed for updates...',
      updateProgress: null,
    });
    try {
      const update = await updaterService.checkForUpdate();
      if (update) {
        set((state) => ({
          updateStatus: 'available',
          availableUpdate: update,
          updateMessage: `Version v${update.version} is available (installed: v${update.currentVersion}).`,
          statusMessage: `Update v${update.version} ready to install`,
          logs: [
            ...state.logs,
            makeLog('info', 'Updater', `Update available: v${update.version}`),
          ],
        }));
      } else {
        set((state) => ({
          updateStatus: 'up-to-date',
          availableUpdate: null,
          updateMessage: `You are on the latest version (v${state.appInfo?.version ?? '0.1.0'}).`,
          statusMessage: 'Application is up to date',
          logs: [...state.logs, makeLog('info', 'Updater', 'No newer version found.')],
        }));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      set((state) => ({
        updateStatus: 'error',
        updateMessage: msg,
        logs: [...state.logs, makeLog('warning', 'Updater', `Update check failed: ${msg}`)],
      }));
    }
  },

  installAvailableUpdate: async () => {
    const pending = get().availableUpdate;
    set({
      updateStatus: 'downloading',
      updateMessage: pending
        ? `Downloading and verifying v${pending.version}...`
        : 'Downloading and verifying update...',
      updateProgress: { downloadedBytes: 0, totalBytes: null, percent: 0 },
    });
    try {
      await updaterService.installPendingUpdateAndRestart((progress) => {
        set({
          updateProgress: progress,
          updateMessage:
            progress.percent !== null
              ? `Downloading update... ${progress.percent}%`
              : `Downloading update (${Math.round(progress.downloadedBytes / 1024)} KB)...`,
        });
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      set((state) => ({
        updateStatus: 'error',
        updateMessage: msg,
        logs: [...state.logs, makeLog('error', 'Updater', `Update install failed: ${msg}`)],
      }));
    }
  },
}));
