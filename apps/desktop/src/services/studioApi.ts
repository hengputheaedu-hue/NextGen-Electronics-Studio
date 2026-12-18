import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import type { GpioPinState, PeripheralStateFrame, SimulationSessionState } from '@nextgen/simulation-protocol';
import type {
  AppInfo,
  CreateProjectRequest,
  LoadedProjectWorkspace,
  ProjectRecord,
  SaveProjectRequest,
} from '../types/studio';

export interface ToolchainStatus {
  found: boolean;
  binaryPath: string | null;
  version: string | null;
  avrCoreInstalled: boolean;
  installedCores: string[];
  message: string;
}

export interface FirmwareFileEntry {
  relativePath: string;
  name: string;
  sizeBytes: number;
}

export interface CompilerDiagnostic {
  file?: string | null;
  line?: number | null;
  column?: number | null;
  severity: string;
  message: string;
}

export interface CompileRequest {
  projectRoot: string;
  fqbn: string;
  entryFile: string;
  buildFlags: string[];
}

export interface CompileResult {
  success: boolean;
  exitCode: number;
  hexPath: string | null;
  elfPath: string | null;
  stdout: string;
  stderr: string;
  diagnostics: CompilerDiagnostic[];
  flashBytes: number | null;
  ramBytes: number | null;
  durationMs: number;
}

export interface StartSimulationRequest {
  sessionId: string;
  boardId: string;
  mcu: string;
  clockHz: number;
  firmwareHexPath: string;
  circuitJson: unknown;
  componentDefsJson: unknown[];
  serialBaudRate: number;
}

export interface SimStatusPayload {
  sessionId?: string;
  state: SimulationSessionState;
  simTimeUs?: number;
  cycles?: number;
}

export interface SimStateFramePayload {
  sessionId: string;
  simTimeUs: number;
  gpio: Record<string, GpioPinState>;
  peripherals: Record<string, PeripheralStateFrame>;
}

export interface SimSerialPayload {
  sessionId?: string;
  simTimeUs?: number;
  data: string;
}

export interface SimDiagnosticPayload {
  sessionId?: string;
  severity: 'info' | 'warning' | 'error';
  code?: string;
  message: string;
}

export interface AiKeyStatus {
  configured: boolean;
  provider: string;
  model: string;
  storageBackend: string;
}

export interface AiAssistRequest {
  taskKind: string;
  userPrompt: string;
  projectJson: unknown;
  circuitJson: unknown;
  firmwareCode: string;
  validationIssues: unknown[];
  compilerOutput: string;
  model?: string;
  userConsentedNetwork: boolean;
}

export interface AiAssistResponse {
  explanation: string;
  proposedFirmwareCode?: string | null;
  suggestedActions: string[];
  modelUsed: string;
  requiresUserConfirmation: boolean;
}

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

  // Phase 4: Firmware Toolchain & File APIs
  async detectToolchain(): Promise<ToolchainStatus> {
    if (!isTauriRuntime()) {
      return {
        found: false,
        binaryPath: null,
        version: null,
        avrCoreInstalled: false,
        installedCores: [],
        message: 'Toolchain detection requires the Tauri desktop runtime.',
      };
    }
    return callCommand<ToolchainStatus>('detect_toolchain');
  },

  async compileFirmware(request: CompileRequest): Promise<CompileResult> {
    return callCommand<CompileResult>('compile_firmware', { request });
  },

  async listFirmwareFiles(projectRoot: string): Promise<FirmwareFileEntry[]> {
    if (!isTauriRuntime()) return [];
    return callCommand<FirmwareFileEntry[]>('list_firmware_files', { projectRoot });
  },

  async readFirmwareFile(projectRoot: string, relativePath: string): Promise<string> {
    return callCommand<string>('read_firmware_file', { projectRoot, relativePath });
  },

  async writeFirmwareFile(
    projectRoot: string,
    relativePath: string,
    content: string
  ): Promise<void> {
    return callCommand<void>('write_firmware_file', { projectRoot, relativePath, content });
  },

  // Phase 5: Out-of-Process Simulation Supervisor APIs
  async startSimulation(request: StartSimulationRequest): Promise<void> {
    return callCommand<void>('start_simulation', { request });
  },

  async simulationControl(cmdType: 'pause' | 'resume' | 'stop' | 'reset'): Promise<void> {
    return callCommand<void>('simulation_control', { cmdType });
  },

  async simulationSerialRx(data: string): Promise<void> {
    return callCommand<void>('simulation_serial_rx', { data });
  },

  async simulationInjectInput(
    instanceId: string,
    inputType: 'button_press' | 'button_release' | 'potentiometer_set' | 'sensor_value',
    value: number | boolean
  ): Promise<void> {
    return callCommand<void>('simulation_inject_input', { instanceId, inputType, value });
  },

  async stopSimulation(): Promise<void> {
    if (!isTauriRuntime()) return;
    return callCommand<void>('stop_simulation');
  },

  async subscribeSimulationEvents(handlers: {
    onStatus: (payload: SimStatusPayload) => void;
    onStateFrame: (payload: SimStateFramePayload) => void;
    onSerial: (payload: SimSerialPayload) => void;
    onDiagnostic: (payload: SimDiagnosticPayload) => void;
  }): Promise<() => void> {
    if (!isTauriRuntime()) return () => {};
    const unlisteners: UnlistenFn[] = await Promise.all([
      listen<SimStatusPayload>('sim://status', (e) => handlers.onStatus(e.payload)),
      listen<SimStateFramePayload>('sim://state', (e) => handlers.onStateFrame(e.payload)),
      listen<SimSerialPayload>('sim://serial', (e) => handlers.onSerial(e.payload)),
      listen<SimDiagnosticPayload>('sim://diagnostic', (e) => handlers.onDiagnostic(e.payload)),
    ]);
    return () => {
      unlisteners.forEach((fn) => fn());
    };
  },

  // Phase 7: Optional Windows Credential Manager Keyring + Gemini Assistant
  async getAiStatus(): Promise<AiKeyStatus> {
    if (!isTauriRuntime()) {
      return {
        configured: false,
        provider: 'google-gemini',
        model: 'gemini-2.5-flash',
        storageBackend: 'Windows Credential Manager',
      };
    }
    return callCommand<AiKeyStatus>('get_ai_status');
  },

  async setAiApiKey(apiKey: string): Promise<void> {
    return callCommand<void>('set_ai_api_key', { apiKey });
  },

  async deleteAiApiKey(): Promise<void> {
    return callCommand<void>('delete_ai_api_key');
  },

  async requestAiAssistance(request: AiAssistRequest): Promise<AiAssistResponse> {
    return callCommand<AiAssistResponse>('request_ai_assistance', { request });
  },
};
