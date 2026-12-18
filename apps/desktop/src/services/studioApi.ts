import { invoke } from '@tauri-apps/api/core';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import type {
  AppInfo,
  CreateProjectRequest,
  LoadedProjectWorkspace,
  ProjectRecord,
  SaveProjectRequest,
} from '../types/studio';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function formatInvokeError(err: unknown): Error {
  if (err && typeof err === 'object' && 'message' in err) {
    const code = 'code' in err ? `[${String((err as { code: unknown }).code)}] ` : '';
    return new Error(`${code}${String((err as { message: unknown }).message)}`);
  }
  return err instanceof Error ? err : new Error(String(err));
}

async function callCommand<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauriRuntime()) {
    throw new Error(
      `Desktop native command "${command}" requires the Tauri desktop runtime (launch via "npm run tauri:dev").`
    );
  }
  try {
    return await invoke<T>(command, args);
  } catch (err) {
    throw formatInvokeError(err);
  }
}

export const studioApi = {
  isNativeRuntime: isTauriRuntime,

  async getAppInfo(): Promise<AppInfo> {
    if (!isTauriRuntime()) {
      return {
        appName: 'NEXTGEN Electronics Studio',
        version: '0.1.0',
        platform: 'web-preview',
        defaultProjectsDir: 'NEXTGEN-Electronics-Projects',
        offlineMode: true,
      };
    }
    return callCommand<AppInfo>('get_app_info');
  },

  async listProjects(): Promise<ProjectRecord[]> {
    if (!isTauriRuntime()) return [];
    return callCommand<ProjectRecord[]>('list_projects');
  },

  async createProject(request: CreateProjectRequest): Promise<LoadedProjectWorkspace> {
    return callCommand<LoadedProjectWorkspace>('create_project', { request });
  },

  async openProject(rootPath: string): Promise<LoadedProjectWorkspace> {
    return callCommand<LoadedProjectWorkspace>('open_project', { rootPath });
  },

  async saveProject(request: SaveProjectRequest): Promise<LoadedProjectWorkspace> {
    return callCommand<LoadedProjectWorkspace>('save_project', { request });
  },

  async renameProject(projectId: string, newName: string): Promise<ProjectRecord> {
    return callCommand<ProjectRecord>('rename_project', { projectId, newName });
  },

  async duplicateProject(projectId: string, newName: string): Promise<LoadedProjectWorkspace> {
    return callCommand<LoadedProjectWorkspace>('duplicate_project', { projectId, newName });
  },

  async deleteProject(projectId: string, deleteFilesOnDisk: boolean): Promise<void> {
    return callCommand<void>('delete_project', { projectId, deleteFilesOnDisk });
  },

  async getSettings(): Promise<Record<string, unknown>> {
    if (!isTauriRuntime()) return {};
    return callCommand<Record<string, unknown>>('get_settings');
  },

  async setSetting(key: string, value: unknown): Promise<void> {
    if (!isTauriRuntime()) return;
    return callCommand<void>('set_setting', { key, value });
  },

  async pickDirectory(title: string, defaultPath?: string): Promise<string | null> {
    if (!isTauriRuntime()) return null;
    const selected = await openDialog({
      title,
      directory: true,
      multiple: false,
      defaultPath,
    });
    return typeof selected === 'string' ? selected : null;
  },
};
