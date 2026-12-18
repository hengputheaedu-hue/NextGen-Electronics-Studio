import type { CircuitDocument } from '@nextgen/circuit-schema';
import type { BoardConfiguration, ProjectDocument } from '@nextgen/project-schema';

export type WorkspaceScreenId =
  | 'dashboard'
  | 'new-project'
  | 'lab-3d'
  | 'circuit-2d'
  | 'firmware'
  | 'simulation'
  | 'components'
  | 'ai-assistant'
  | 'project-settings'
  | 'app-settings'
  | 'hardware-manager'
  | 'about';

export type BottomPanelTab = 'build' | 'serial' | 'logs' | 'diagnostics';

export type ThemeMode = 'dark' | 'blueprint' | 'light';

export interface StudioToast {
  id: string;
  level: 'info' | 'success' | 'warning' | 'error';
  title: string;
  detail?: string;
}

export interface AppInfo {
  appName: string;
  version: string;
  platform: string;
  defaultProjectsDir: string;
  offlineMode: boolean;
}

export interface ProjectRecord {
  id: string;
  name: string;
  description: string;
  rootPath: string;
  boardComponentId: string;
  schemaVersion: string;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string | null;
  pinned: boolean;
}

export interface CreateProjectRequest {
  name: string;
  description: string;
  parentDir: string;
  board: BoardConfiguration;
  preferredEngine: string;
  firmwareExecutionSupported: boolean;
  tags: string[];
}

export interface LoadedProjectWorkspace {
  rootPath: string;
  project: ProjectDocument;
  circuit: CircuitDocument;
  firmwareEntryContent: string;
}

export interface SaveProjectRequest {
  rootPath: string;
  project: ProjectDocument;
  circuit: CircuitDocument;
  firmwareEntryContent: string;
}

export interface StudioErrorPayload {
  code: string;
  message: string;
  recoverable: boolean;
}

export interface StudioLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warning' | 'error';
  source: string;
  message: string;
}
