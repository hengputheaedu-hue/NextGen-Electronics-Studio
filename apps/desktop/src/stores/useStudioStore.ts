import { create } from 'zustand';
import {
  validateCircuit,
  type CircuitComponentInstance,
  type CircuitDocument,
  type PinReference,
  type SignalType,
  type ValidationIssue,
  type Vec3,
} from '@nextgen/circuit-schema';
import {
  MVP_COMPONENT_CATALOG,
  MVP_COMPONENT_MAP,
  getComponentDefinition,
  type PinType,
} from '@nextgen/component-schema';
import type { ProjectDocument } from '@nextgen/project-schema';
import type {
  GpioPinState,
  PeripheralStateFrame,
  SimulationSessionState,
} from '@nextgen/simulation-protocol';
import {
  studioApi,
  type CompilerDiagnostic,
  type FirmwareFileEntry,
  type SimDiagnosticPayload,
  type SimSerialPayload,
  type SimStateFramePayload,
  type SimStatusPayload,
  type ToolchainStatus,
} from '../services/studioApi';
import {
  updaterService,
  type AvailableUpdateInfo,
  type UpdateDownloadProgress,
} from '../services/updaterService';
import { getDefaultWireColor, snapToGrid } from '../scene3d/sceneMath';
import type {
  AppInfo,
  BottomPanelTab,
  CreateProjectRequest,
  LoadedProjectWorkspace,
  ProjectRecord,
  StudioLogEntry,
  StudioToast,
  ThemeMode,
} from '../types/studio';

const MAX_UNDO_HISTORY = 50;

export interface StudioStoreState {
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
  leftSidebarCollapsed: boolean;
  rightSidebarOpen: boolean;
  logs: StudioLogEntry[];
  toasts: StudioToast[];
  validationIssues: ValidationIssue[];
  netCount: number;

  // 3D / 2D Interactive Selection, Wiring & Undo/Redo
  selectedInstanceId: string | null;
  selectedConnectionId: string | null;
  wiringFromPin: PinReference | null;
  wireToolActive: boolean;
  wireColor: string;
  showPinMarkers: boolean;
  undoStack: CircuitDocument[];
  redoStack: CircuitDocument[];

  // Signed One-Click Updater State
  updateStatus: 'idle' | 'checking' | 'up-to-date' | 'available' | 'downloading' | 'error';
  availableUpdate: AvailableUpdateInfo | null;
  updateProgress: UpdateDownloadProgress | null;
  updateMessage: string | null;

  // Phase 4: Toolchain & Firmware Build State
  toolchainStatus: ToolchainStatus | null;
  firmwareFiles: FirmwareFileEntry[];
  activeFirmwareFile: string;
  isCompiling: boolean;
  compileSucceeded: boolean | null;
  buildOutput: string;
  compilerDiagnostics: CompilerDiagnostic[];
  lastCompiledHexPath: string | null;
  lastFlashBytes: number | null;
  lastRamBytes: number | null;

  // Phase 5: Out-of-Process Simulation State
  simMode: 'firmware' | 'visual';
  simState: SimulationSessionState;
  simTimeUs: number;
  simCycles: number;
  simGpio: Record<string, GpioPinState>;
  simPeripherals: Record<string, PeripheralStateFrame>;
  serialOutput: string;

  bootstrap: () => Promise<void>;
  refreshProjects: () => Promise<void>;
  createNewProject: (request: CreateProjectRequest) => Promise<LoadedProjectWorkspace>;
  openProjectAtPath: (rootPath: string) => Promise<LoadedProjectWorkspace>;
  loadSandboxWorkspace: () => void;
  saveActiveProject: () => Promise<void>;
  renameExistingProject: (projectId: string, newName: string) => Promise<void>;
  duplicateExistingProject: (projectId: string, newName: string) => Promise<void>;
  deleteExistingProject: (projectId: string, deleteFilesOnDisk: boolean) => Promise<void>;
  updateProjectMetadata: (patch: Partial<ProjectDocument>) => void;
  updateFirmwareEntryContent: (content: string) => void;

  // Canonical Circuit Mutations (shared by 3D Lab & 2D Circuit Editor)
  selectComponent: (instanceId: string | null) => void;
  selectConnection: (connectionId: string | null) => void;
  togglePinMarkers: () => void;
  toggleWireTool: (force?: boolean) => void;
  setWireColor: (color: string) => void;
  applyFirmwareTemplate: (name: string, code: string, circuit?: CircuitDocument) => void;
  addComponentToCircuit: (componentId: string, position3d?: Vec3) => CircuitComponentInstance | null;
  moveComponent3d: (instanceId: string, position3d: Vec3, recordUndo?: boolean) => void;
  moveComponent2d: (instanceId: string, position2d: { x: number; y: number }) => void;
  commitCircuitSnapshotForUndo: (snapshotBeforeDrag: CircuitDocument) => void;
  rotateComponentY: (instanceId: string, deltaDeg?: number) => void;
  updateComponentProperty: (
    instanceId: string,
    key: string,
    value: string | number | boolean
  ) => void;
  updateComponentLabel: (instanceId: string, label: string) => void;
  toggleComponentLock: (instanceId: string) => void;
  removeComponent: (instanceId: string) => void;
  handlePinClick: (pinRef: PinReference) => void;
  connectPinsDirect: (from: PinReference, to: PinReference, overrideColor?: string) => void;
  cancelWiring: () => void;
  removeConnection: (connectionId: string) => void;
  undoCircuit: () => void;
  redoCircuit: () => void;

  setTheme: (theme: ThemeMode) => Promise<void>;
  setGridSnapMm: (mm: number) => Promise<void>;
  setDefaultProjectsDir: (dir: string) => Promise<void>;
  setBottomTab: (tab: BottomPanelTab) => void;
  toggleBottomPanel: () => void;
  toggleLeftSidebar: () => void;
  toggleRightSidebar: () => void;
  pushToast: (toast: Omit<StudioToast, 'id'>) => void;
  dismissToast: (id: string) => void;
  clearError: () => void;
  appendLog: (level: StudioLogEntry['level'], source: string, message: string) => void;
  checkForUpdates: () => Promise<void>;
  installAvailableUpdate: () => Promise<void>;
  dismissUpdateBanner: () => void;

  // Phase 4 & 5 Actions
  refreshToolchainStatus: () => Promise<void>;
  refreshFirmwareFiles: () => Promise<void>;
  selectFirmwareFile: (relativePath: string) => Promise<void>;
  createFirmwareFile: (fileName: string) => Promise<void>;
  compileActiveFirmware: () => Promise<string | null>;
  setSimMode: (mode: 'firmware' | 'visual') => void;
  startActiveSimulation: () => Promise<void>;
  pauseSimulation: () => Promise<void>;
  resumeSimulation: () => Promise<void>;
  stopSimulation: () => Promise<void>;
  resetSimulation: () => Promise<void>;
  sendSerialInput: (data: string) => Promise<void>;
  clearSerialOutput: () => void;
  injectPeripheralInput: (
    instanceId: string,
    inputType: 'button_press' | 'button_release' | 'potentiometer_set',
    value: number | boolean
  ) => Promise<void>;
  applySimStatus: (payload: SimStatusPayload) => void;
  applySimStateFrame: (payload: SimStateFramePayload) => void;
  appendSerialTx: (payload: SimSerialPayload) => void;
  applySimDiagnostic: (payload: SimDiagnosticPayload) => void;
}

function applyDocumentTheme(theme: ThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'light') {
    root.classList.remove('dark', 'theme-blueprint');
  } else if (theme === 'blueprint') {
    root.classList.add('dark', 'theme-blueprint');
  } else {
    root.classList.add('dark');
    root.classList.remove('theme-blueprint');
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

function cloneCircuit(doc: CircuitDocument): CircuitDocument {
  return structuredClone(doc);
}

function nextDesignator(components: CircuitComponentInstance[], componentId: string): string {
  let prefix = 'C';
  if (componentId.startsWith('mcu.')) prefix = 'U';
  else if (componentId.startsWith('breadboard.')) prefix = 'BB';
  else if (componentId.includes('.led.')) prefix = 'D';
  else if (componentId.includes('resistor')) prefix = 'R';
  else if (componentId.includes('pushbutton')) prefix = 'SW';
  else if (componentId.includes('potentiometer')) prefix = 'RV';

  let idx = 1;
  const existing = new Set(components.map((c) => c.label));
  while (existing.has(`${prefix}${idx}`)) idx++;
  return `${prefix}${idx}`;
}

function inferSignalType(types: PinType[]): SignalType {
  if (types.includes('power_out') || types.includes('power_in')) return 'power';
  if (types.includes('ground')) return 'ground';
  if (types.includes('pwm')) return 'pwm';
  if (types.includes('analog')) return 'analog';
  if (types.includes('uart_tx') || types.includes('uart_rx')) return 'uart';
  if (types.includes('i2c_sda') || types.includes('i2c_scl')) return 'i2c';
  if (types.includes('spi_mosi') || types.includes('spi_miso') || types.includes('spi_sck')) {
    return 'spi';
  }
  if (types.includes('digital')) return 'digital';
  return 'passive';
}

function validateWithRegistry(circuit: CircuitDocument): {
  issues: ValidationIssue[];
  netCount: number;
} {
  const { issues, netlist } = validateCircuit(circuit, MVP_COMPONENT_MAP);
  return { issues, netCount: netlist.nets.length };
}

function applyCircuitMutation(
  state: StudioStoreState,
  mutator: (draft: CircuitDocument) => CircuitDocument,
  options?: { recordUndo?: boolean; statusMessage?: string }
): Partial<StudioStoreState> {
  if (!state.activeWorkspace) return {};
  const prevCircuit = state.activeWorkspace.circuit;
  const nextCircuit = mutator(cloneCircuit(prevCircuit));
  const recordUndo = options?.recordUndo ?? true;

  const undoStack = recordUndo
    ? [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), cloneCircuit(prevCircuit)]
    : state.undoStack;
  const validation = validateWithRegistry(nextCircuit);

  return {
    activeWorkspace: {
      ...state.activeWorkspace,
      circuit: nextCircuit,
    },
    isDirty: true,
    undoStack,
    redoStack: recordUndo ? [] : state.redoStack,
    validationIssues: validation.issues,
    netCount: validation.netCount,
    ...(options?.statusMessage ? { statusMessage: options.statusMessage } : {}),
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
  leftSidebarCollapsed: false,
  rightSidebarOpen: true,
  logs: [
    makeLog(
      'info',
      'StudioCore',
      'NEXTGEN Electronics Studio initialized (v1.1.0 — Split Studio Workbench & Multi-Theme IDE).'
    ),
  ],
  toasts: [],
  validationIssues: [],
  netCount: 0,

  selectedInstanceId: null,
  selectedConnectionId: null,
  wiringFromPin: null,
  wireToolActive: false,
  wireColor: 'auto',
  showPinMarkers: true,
  undoStack: [],
  redoStack: [],

  updateStatus: 'idle',
  availableUpdate: null,
  updateProgress: null,
  updateMessage: null,

  toolchainStatus: null,
  firmwareFiles: [],
  activeFirmwareFile: 'firmware/src/main.cpp',
  isCompiling: false,
  compileSucceeded: null,
  buildOutput: '',
  compilerDiagnostics: [],
  lastCompiledHexPath: null,
  lastFlashBytes: null,
  lastRamBytes: null,

  simMode: 'firmware',
  simState: 'stopped',
  simTimeUs: 0,
  simCycles: 0,
  simGpio: {},
  simPeripherals: {},
  serialOutput: '',

  bootstrap: async () => {
    set({ isBusy: true, errorBanner: null });
    try {
      const [appInfo, settings, projects, toolchainStatus] = await Promise.all([
        studioApi.getAppInfo(),
        studioApi.getSettings(),
        studioApi.listProjects(),
        studioApi.detectToolchain(),
      ]);

      const savedTheme: ThemeMode =
        settings.theme === 'light'
          ? 'light'
          : settings.theme === 'blueprint'
            ? 'blueprint'
            : 'dark';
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
        toolchainStatus,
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
      const validation = validateWithRegistry(workspace.circuit);
      set((state) => ({
        activeWorkspace: workspace,
        projects,
        isDirty: false,
        isBusy: false,
        validationIssues: validation.issues,
        netCount: validation.netCount,
        selectedInstanceId: workspace.circuit.components[0]?.instanceId ?? null,
        selectedConnectionId: null,
        wiringFromPin: null,
        undoStack: [],
        redoStack: [],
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
      const validation = validateWithRegistry(workspace.circuit);
      set((state) => ({
        activeWorkspace: workspace,
        projects,
        isDirty: false,
        isBusy: false,
        validationIssues: validation.issues,
        netCount: validation.netCount,
        selectedInstanceId: workspace.circuit.components[0]?.instanceId ?? null,
        selectedConnectionId: null,
        wiringFromPin: null,
        undoStack: [],
        redoStack: [],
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

  loadSandboxWorkspace: () => {
    const now = new Date().toISOString();
    const circuit: CircuitDocument = {
      schemaVersion: '1.0.0',
      units: 'mm',
      components: [
        {
          instanceId: 'mcu-1',
          componentId: 'mcu.arduino.uno_r3',
          label: 'U1',
          transform3d: { position: [-60.96, 0, 0], rotation: [0, 0, 0] },
          position2d: { x: 100, y: 160 },
          properties: {},
          locked: false,
        },
        {
          instanceId: 'bb-1',
          componentId: 'breadboard.full_830',
          label: 'BB1',
          transform3d: { position: [76.2, 0, 0], rotation: [0, 0, 0] },
          position2d: { x: 380, y: 160 },
          properties: {},
          locked: false,
        },
        {
          instanceId: 'res-1',
          componentId: 'passive.resistor.through_hole',
          label: 'R1',
          transform3d: { position: [44.45, 9.5, -8.89], rotation: [0, 0, 0] },
          position2d: { x: 420, y: 100 },
          properties: { resistanceOhms: 220, tolerancePercent: 5, powerRatingWatts: 0.25 },
          locked: false,
        },
        {
          instanceId: 'led-1',
          componentId: 'actuator.led.5mm',
          label: 'D1',
          transform3d: { position: [63.5, 9.5, -8.89], rotation: [0, 0, 0] },
          position2d: { x: 520, y: 100 },
          properties: { color: 'red', forwardVoltage: 2.0, maxCurrentMa: 20 },
          locked: false,
        },
      ],
      connections: [
        {
          connectionId: 'wire-1',
          from: { instanceId: 'mcu-1', pinId: 'D13' },
          to: { instanceId: 'bb-1', pinId: 'T15_A' },
          netName: 'NET_D13',
          color: '#06b6d4',
          waypoints3d: [],
          signalType: 'digital',
        },
        {
          connectionId: 'wire-2',
          from: { instanceId: 'bb-1', pinId: 'T15' },
          to: { instanceId: 'res-1', pinId: 'A' },
          netName: 'NET_D13',
          color: '#06b6d4',
          waypoints3d: [],
          signalType: 'digital',
        },
        {
          connectionId: 'wire-3',
          from: { instanceId: 'res-1', pinId: 'B' },
          to: { instanceId: 'bb-1', pinId: 'T25' },
          netName: 'NET_LED_A',
          color: '#f97316',
          waypoints3d: [],
          signalType: 'passive',
        },
        {
          connectionId: 'wire-4',
          from: { instanceId: 'bb-1', pinId: 'T25_A' },
          to: { instanceId: 'led-1', pinId: 'ANODE' },
          netName: 'NET_LED_A',
          color: '#f97316',
          waypoints3d: [],
          signalType: 'passive',
        },
        {
          connectionId: 'wire-5',
          from: { instanceId: 'led-1', pinId: 'CATHODE' },
          to: { instanceId: 'bb-1', pinId: 'RAIL_TOP_NEG_3' },
          netName: 'GND',
          color: '#1e293b',
          waypoints3d: [],
          signalType: 'ground',
        },
        {
          connectionId: 'wire-6',
          from: { instanceId: 'bb-1', pinId: 'RAIL_TOP_NEG_1' },
          to: { instanceId: 'mcu-1', pinId: 'GND_TOP' },
          netName: 'GND',
          color: '#1e293b',
          waypoints3d: [],
          signalType: 'ground',
        },
      ],
    };

    const workspace: LoadedProjectWorkspace = {
      rootPath: '(In-Memory Sandbox — Create a project to save to disk)',
      project: {
        schemaVersion: '1.0.0',
        projectId: 'sandbox-uno-blink',
        name: 'Arduino Uno LED Blink (Sandbox)',
        description: 'Interactive 3D sandbox demonstrating Arduino Uno R3 + Breadboard + 220 Ω Resistor + 5mm Red LED.',
        createdAt: now,
        updatedAt: now,
        appVersion: '0.1.0',
        board: {
          componentId: 'mcu.arduino.uno_r3',
          fqbn: 'arduino:avr:uno',
          architecture: 'avr',
          mcu: 'atmega328p',
          clockHz: 16_000_000,
          logicVoltage: 5.0,
        },
        firmware: {
          toolchain: 'arduino-cli',
          entryFile: 'firmware/src/main.cpp',
          sourceFiles: ['firmware/src/main.cpp'],
          includeDirs: ['firmware/include'],
          libraries: [],
          buildFlags: [],
        },
        simulation: {
          defaultMode: 'firmware',
          preferredEngine: 'avr8js',
          capabilities: {
            firmwareExecution: true,
            gpio: true,
            uartSerial: true,
            pwm: true,
            adc: true,
            analogSpice: false,
          },
          serialBaudRate: 9600,
          configFile: 'simulation/configuration.json',
        },
        circuitFile: 'circuit.json',
        tags: ['sandbox', 'arduino', 'uno'],
      },
      circuit,
      firmwareEntryContent: `#include <Arduino.h>\n\nvoid setup() {\n    pinMode(13, OUTPUT);\n    Serial.begin(9600);\n}\n\nvoid loop() {\n    digitalWrite(13, HIGH);\n    Serial.println("LED ON");\n    delay(1000);\n    digitalWrite(13, LOW);\n    Serial.println("LED OFF");\n    delay(1000);\n}\n`,
    };

    const validation = validateWithRegistry(circuit);
    set((state) => ({
      activeWorkspace: workspace,
      isDirty: false,
      selectedInstanceId: 'mcu-1',
      selectedConnectionId: null,
      wiringFromPin: null,
      undoStack: [],
      redoStack: [],
      validationIssues: validation.issues,
      netCount: validation.netCount,
      statusMessage: 'Loaded 3D Arduino Uno LED Blink Sandbox',
      logs: [
        ...state.logs,
        makeLog('info', 'Lab3D', 'Loaded in-memory Arduino Uno + Breadboard + LED + Resistor sandbox.'),
      ],
    }));
  },

  saveActiveProject: async () => {
    const current = get().activeWorkspace;
    if (!current) return;
    if (current.project.projectId === 'sandbox-uno-blink') {
      set({
        errorBanner: 'In-memory sandbox cannot be saved directly. Create a portable project via New Project to save on disk.',
      });
      return;
    }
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
      get().pushToast({
        level: 'success',
        title: `Saved "${saved.project.name}"`,
        detail: 'project.json, circuit.json & firmware persisted atomically',
      });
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

  selectComponent: (selectedInstanceId) =>
    set({ selectedInstanceId, selectedConnectionId: null }),

  selectConnection: (selectedConnectionId) =>
    set({ selectedConnectionId, selectedInstanceId: null }),

  togglePinMarkers: () => set((s) => ({ showPinMarkers: !s.showPinMarkers })),

  toggleWireTool: (force) =>
    set((s) => {
      const next = typeof force === 'boolean' ? force : !s.wireToolActive;
      return {
        wireToolActive: next,
        showPinMarkers: next ? true : s.showPinMarkers,
        wiringFromPin: next ? s.wiringFromPin : null,
        statusMessage: next
          ? 'Wire Tool Active — click any pin to start a jumper wire, or use Quick Connect'
          : 'Select / Move mode active',
      };
    }),

  setWireColor: (wireColor) => set({ wireColor }),

  applyFirmwareTemplate: (name, code, circuit) => {
    const state = get();
    if (!state.activeWorkspace) return;
    if (circuit) {
      const nextCircuit = cloneCircuit(circuit);
      const validation = validateWithRegistry(nextCircuit);
      const prevCircuit = cloneCircuit(state.activeWorkspace.circuit);
      set((s) => ({
        activeWorkspace: s.activeWorkspace
          ? {
              ...s.activeWorkspace,
              circuit: nextCircuit,
              firmwareEntryContent: code,
            }
          : null,
        isDirty: true,
        undoStack: [...s.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), prevCircuit],
        redoStack: [],
        validationIssues: validation.issues,
        netCount: validation.netCount,
        selectedInstanceId: nextCircuit.components[0]?.instanceId ?? null,
        selectedConnectionId: null,
        wiringFromPin: null,
        statusMessage: `Loaded template "${name}" (code + ${nextCircuit.components.length} parts, ${nextCircuit.connections.length} wires)`,
        logs: [
          ...s.logs,
          makeLog(
            'info',
            'Templates',
            `Applied template "${name}" with firmware + canonical circuit (${nextCircuit.components.length} parts, ${nextCircuit.connections.length} wires).`
          ),
        ],
      }));
      get().pushToast({
        level: 'success',
        title: `Loaded "${name}"`,
        detail: `${nextCircuit.components.length} devices & ${nextCircuit.connections.length} wires synced to 3D/2D + firmware`,
      });
    } else {
      set((s) => ({
        activeWorkspace: s.activeWorkspace
          ? { ...s.activeWorkspace, firmwareEntryContent: code }
          : null,
        isDirty: true,
        statusMessage: `Loaded code template "${name}"`,
      }));
      get().pushToast({
        level: 'info',
        title: `Inserted code from "${name}"`,
        detail: 'Existing circuit wiring preserved',
      });
    }
  },

  addComponentToCircuit: (componentId, position3d) => {
    const state = get();
    if (!state.activeWorkspace) return null;
    const def = getComponentDefinition(componentId);
    if (!def) return null;

    const existingCount = state.activeWorkspace.circuit.components.length;
    const snap = state.gridSnapMm;
    const defaultPos: Vec3 = position3d ?? [
      snapToGrid(30 + (existingCount % 5) * 20.32, snap),
      0,
      snapToGrid(-25.4 + Math.floor(existingCount / 5) * 25.4, snap),
    ];

    const instance: CircuitComponentInstance = {
      instanceId: `${componentId.split('.').pop() ?? 'comp'}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      componentId: def.id,
      label: nextDesignator(state.activeWorkspace.circuit.components, def.id),
      transform3d: {
        position: [
          snapToGrid(defaultPos[0], snap),
          Math.round(defaultPos[1] * 100) / 100,
          snapToGrid(defaultPos[2], snap),
        ],
        rotation: [0, 0, 0],
      },
      position2d: {
        x: 160 + (existingCount % 4) * 160,
        y: 120 + Math.floor(existingCount / 4) * 140,
      },
      properties: { ...def.defaultProperties },
      locked: false,
    };

    set((s) => ({
      ...applyCircuitMutation(
        s,
        (draft) => {
          draft.components.push(instance);
          return draft;
        },
        { statusMessage: `Placed ${def.name} (${instance.label})` }
      ),
      selectedInstanceId: instance.instanceId,
      selectedConnectionId: null,
      logs: [...s.logs, makeLog('info', 'Lab3D', `Added ${def.name} as ${instance.label}.`)],
    }));

    return instance;
  },

  moveComponent3d: (instanceId, position3d, recordUndo = false) => {
    const snap = get().gridSnapMm;
    set((s) =>
      applyCircuitMutation(
        s,
        (draft) => {
          const target = draft.components.find((c) => c.instanceId === instanceId);
          if (target && !target.locked) {
            target.transform3d.position = [
              snapToGrid(position3d[0], snap),
              Math.round(position3d[1] * 100) / 100,
              snapToGrid(position3d[2], snap),
            ];
          }
          return draft;
        },
        { recordUndo }
      )
    );
  },

  moveComponent2d: (instanceId, position2d) => {
    set((s) =>
      applyCircuitMutation(s, (draft) => {
        const target = draft.components.find((c) => c.instanceId === instanceId);
        if (target && !target.locked) {
          target.position2d = { x: position2d.x, y: position2d.y };
        }
        return draft;
      })
    );
  },

  commitCircuitSnapshotForUndo: (snapshotBeforeDrag) => {
    set((s) => ({
      undoStack: [...s.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), cloneCircuit(snapshotBeforeDrag)],
      redoStack: [],
    }));
  },

  rotateComponentY: (instanceId, deltaDeg = 90) => {
    set((s) =>
      applyCircuitMutation(
        s,
        (draft) => {
          const target = draft.components.find((c) => c.instanceId === instanceId);
          if (target && !target.locked) {
            const nextY = (((target.transform3d.rotation[1] + deltaDeg) % 360) + 360) % 360;
            target.transform3d.rotation = [
              target.transform3d.rotation[0],
              nextY,
              target.transform3d.rotation[2],
            ];
          }
          return draft;
        },
        { statusMessage: `Rotated component by ${deltaDeg}°` }
      )
    );
  },

  updateComponentProperty: (instanceId, key, value) => {
    set((s) =>
      applyCircuitMutation(s, (draft) => {
        const target = draft.components.find((c) => c.instanceId === instanceId);
        if (target) {
          target.properties[key] = value;
        }
        return draft;
      })
    );
  },

  updateComponentLabel: (instanceId, label) => {
    const trimmed = label.trim();
    if (!trimmed) return;
    set((s) =>
      applyCircuitMutation(s, (draft) => {
        const target = draft.components.find((c) => c.instanceId === instanceId);
        if (target) target.label = trimmed;
        return draft;
      })
    );
  },

  toggleComponentLock: (instanceId) => {
    set((s) =>
      applyCircuitMutation(s, (draft) => {
        const target = draft.components.find((c) => c.instanceId === instanceId);
        if (target) target.locked = !target.locked;
        return draft;
      })
    );
  },

  removeComponent: (instanceId) => {
    set((s) => ({
      ...applyCircuitMutation(
        s,
        (draft) => {
          draft.components = draft.components.filter((c) => c.instanceId !== instanceId);
          draft.connections = draft.connections.filter(
            (w) => w.from.instanceId !== instanceId && w.to.instanceId !== instanceId
          );
          return draft;
        },
        { statusMessage: `Removed component ${instanceId}` }
      ),
      selectedInstanceId: s.selectedInstanceId === instanceId ? null : s.selectedInstanceId,
      wiringFromPin: s.wiringFromPin?.instanceId === instanceId ? null : s.wiringFromPin,
    }));
  },

  handlePinClick: (pinRef) => {
    const state = get();
    if (!state.activeWorkspace) return;

    if (!state.wiringFromPin) {
      set({
        wiringFromPin: pinRef,
        statusMessage: `Wiring from ${pinRef.instanceId}.${pinRef.pinId} — click target pin or press Esc`,
      });
      return;
    }

    const from = state.wiringFromPin;
    if (from.instanceId === pinRef.instanceId && from.pinId === pinRef.pinId) {
      set({ wiringFromPin: null, statusMessage: 'Wire cancelled' });
      return;
    }

    get().connectPinsDirect(from, pinRef);
  },

  connectPinsDirect: (from, to, overrideColor) => {
    const state = get();
    if (!state.activeWorkspace) return;
    if (from.instanceId === to.instanceId && from.pinId === to.pinId) return;

    const fromInst = state.activeWorkspace.circuit.components.find(
      (c) => c.instanceId === from.instanceId
    );
    const fromDef = fromInst ? getComponentDefinition(fromInst.componentId) : undefined;
    const fromPinDef = fromDef?.pins.find((p) => p.pinId === from.pinId);
    const pinTypes = fromPinDef?.types ?? ['passive'];
    const resolvedColor =
      overrideColor ??
      (state.wireColor && state.wireColor !== 'auto'
        ? state.wireColor
        : getDefaultWireColor(pinTypes));

    const connectionId = `wire-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

    set((s) => ({
      ...applyCircuitMutation(
        s,
        (draft) => {
          draft.connections.push({
            connectionId,
            from,
            to,
            color: resolvedColor,
            waypoints3d: [],
            signalType: inferSignalType(pinTypes),
          });
          return draft;
        },
        {
          statusMessage: `Connected ${from.instanceId}.${from.pinId} → ${to.instanceId}.${to.pinId}`,
        }
      ),
      wiringFromPin: null,
      selectedConnectionId: connectionId,
      selectedInstanceId: null,
      logs: [
        ...s.logs,
        makeLog('info', 'Circuit', `Created wire ${from.instanceId}.${from.pinId} -> ${to.instanceId}.${to.pinId}`),
      ],
    }));
  },

  cancelWiring: () => set({ wiringFromPin: null, wireToolActive: false, statusMessage: 'Wire mode cancelled' }),

  removeConnection: (connectionId) => {
    set((s) => ({
      ...applyCircuitMutation(
        s,
        (draft) => {
          draft.connections = draft.connections.filter((c) => c.connectionId !== connectionId);
          return draft;
        },
        { statusMessage: `Removed wire ${connectionId}` }
      ),
      selectedConnectionId:
        s.selectedConnectionId === connectionId ? null : s.selectedConnectionId,
    }));
  },

  undoCircuit: () => {
    set((s) => {
      if (!s.activeWorkspace || s.undoStack.length === 0) return s;
      const previous = s.undoStack[s.undoStack.length - 1];
      const nextUndo = s.undoStack.slice(0, -1);
      const nextRedo = [...s.redoStack, cloneCircuit(s.activeWorkspace.circuit)];
      const validation = validateWithRegistry(previous);
      return {
        activeWorkspace: {
          ...s.activeWorkspace,
          circuit: previous,
        },
        undoStack: nextUndo,
        redoStack: nextRedo,
        isDirty: true,
        validationIssues: validation.issues,
        netCount: validation.netCount,
        statusMessage: 'Undo circuit action',
      };
    });
  },

  redoCircuit: () => {
    set((s) => {
      if (!s.activeWorkspace || s.redoStack.length === 0) return s;
      const next = s.redoStack[s.redoStack.length - 1];
      const nextRedo = s.redoStack.slice(0, -1);
      const nextUndo = [...s.undoStack, cloneCircuit(s.activeWorkspace.circuit)];
      const validation = validateWithRegistry(next);
      return {
        activeWorkspace: {
          ...s.activeWorkspace,
          circuit: next,
        },
        undoStack: nextUndo,
        redoStack: nextRedo,
        isDirty: true,
        validationIssues: validation.issues,
        netCount: validation.netCount,
        statusMessage: 'Redo circuit action',
      };
    });
  },

  setTheme: async (theme) => {
    applyDocumentTheme(theme);
    set({ theme });
    const label =
      theme === 'blueprint'
        ? 'Blueprint Midnight'
        : theme === 'light'
          ? 'Studio Light'
          : 'Lab Dark';
    get().pushToast({ level: 'info', title: `Theme: ${label}` });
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
  toggleLeftSidebar: () => set((s) => ({ leftSidebarCollapsed: !s.leftSidebarCollapsed })),
  toggleRightSidebar: () => set((s) => ({ rightSidebarOpen: !s.rightSidebarOpen })),
  pushToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }));
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
      }, 3600);
    }
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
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
      const rawMsg = err instanceof Error ? err.message : String(err);
      const friendlyMsg = rawMsg.includes('404') || rawMsg.toLowerCase().includes('fetch')
        ? `No published update release found yet (or offline). Release feed returned: ${rawMsg}`
        : rawMsg;
      set((state) => ({
        updateStatus: 'error',
        updateMessage: friendlyMsg,
        statusMessage: 'Update check did not find a published release',
        logs: [...state.logs, makeLog('warning', 'Updater', `Update check failed: ${rawMsg}`)],
      }));
    }
  },

  dismissUpdateBanner: () =>
    set((s) =>
      s.updateStatus === 'downloading'
        ? s
        : { updateStatus: 'idle', updateMessage: null, updateProgress: null }
    ),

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

  refreshToolchainStatus: async () => {
    try {
      const toolchainStatus = await studioApi.detectToolchain();
      set({ toolchainStatus });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      set((s) => ({ logs: [...s.logs, makeLog('warning', 'Toolchain', msg)] }));
    }
  },

  refreshFirmwareFiles: async () => {
    const ws = get().activeWorkspace;
    if (!ws || ws.project.projectId === 'sandbox-uno-blink' || !studioApi.isNativeRuntime()) {
      set({
        firmwareFiles: ws
          ? [
              {
                relativePath: ws.project.firmware.entryFile,
                name: ws.project.firmware.entryFile.split('/').pop() ?? 'main.cpp',
                sizeBytes: ws.firmwareEntryContent.length,
              },
            ]
          : [],
      });
      return;
    }
    try {
      const files = await studioApi.listFirmwareFiles(ws.rootPath);
      set({
        firmwareFiles: files,
        activeFirmwareFile: ws.project.firmware.entryFile,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      set((s) => ({ logs: [...s.logs, makeLog('warning', 'Firmware', msg)] }));
    }
  },

  selectFirmwareFile: async (relativePath) => {
    const ws = get().activeWorkspace;
    if (!ws) return;
    if (ws.project.projectId === 'sandbox-uno-blink' || !studioApi.isNativeRuntime()) {
      set({ activeFirmwareFile: relativePath });
      return;
    }
    try {
      const content = await studioApi.readFirmwareFile(ws.rootPath, relativePath);
      set((s) => ({
        activeFirmwareFile: relativePath,
        activeWorkspace: s.activeWorkspace
          ? { ...s.activeWorkspace, firmwareEntryContent: content }
          : null,
        isDirty: false,
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      set({ errorBanner: msg });
    }
  },

  createFirmwareFile: async (fileName) => {
    const ws = get().activeWorkspace;
    if (!ws || ws.project.projectId === 'sandbox-uno-blink' || !studioApi.isNativeRuntime()) {
      set({ errorBanner: 'Create a portable project on disk to add extra firmware files.' });
      return;
    }
    const clean = fileName.trim().replace(/^\/+/, '');
    if (!clean) return;
    const relativePath =
      clean.endsWith('.h') || clean.endsWith('.hpp')
        ? `firmware/include/${clean}`
        : `firmware/src/${clean}`;
    try {
      const headerGuard = clean.toUpperCase().replace(/[^A-Z0-9]/g, '_');
      const starter =
        clean.endsWith('.h') || clean.endsWith('.hpp')
          ? `#pragma once\n#ifndef ${headerGuard}\n#define ${headerGuard}\n\n// Declarations\n\n#endif\n`
          : `#include <Arduino.h>\n\n`;
      await studioApi.writeFirmwareFile(ws.rootPath, relativePath, starter);
      await get().refreshFirmwareFiles();
      await get().selectFirmwareFile(relativePath);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      set({ errorBanner: msg });
    }
  },

  compileActiveFirmware: async () => {
    const ws = get().activeWorkspace;
    if (!ws) return null;
    if (ws.project.projectId === 'sandbox-uno-blink') {
      const msg =
        'Create a portable project via New Project to compile C++ firmware with arduino-cli on disk.';
      set({ errorBanner: msg, compileSucceeded: false, buildOutput: msg });
      return null;
    }

    if (get().isDirty) {
      await get().saveActiveProject();
    }

    set({
      isCompiling: true,
      compileSucceeded: null,
      compilerDiagnostics: [],
      buildOutput: `Compiling ${ws.project.name} for ${ws.project.board.fqbn} via external arduino-cli...\n`,
      bottomTab: 'build',
      bottomPanelOpen: true,
      statusMessage: `Compiling ${ws.project.board.fqbn}...`,
    });

    try {
      const res = await studioApi.compileFirmware({
        projectRoot: ws.rootPath,
        fqbn: ws.project.board.fqbn,
        entryFile: ws.project.firmware.entryFile,
        buildFlags: ws.project.firmware.buildFlags,
      });

      const summary = res.success
        ? `\n[BUILD SUCCEEDED in ${res.durationMs} ms] Flash: ${res.flashBytes ?? '?'} bytes | RAM: ${res.ramBytes ?? '?'} bytes\nHEX: ${res.hexPath ?? 'none'}`
        : `\n[BUILD FAILED (exit ${res.exitCode}) in ${res.durationMs} ms]`;
      const combined = [res.stdout, res.stderr, summary].filter(Boolean).join('\n');

      set((s) => ({
        isCompiling: false,
        compileSucceeded: res.success,
        buildOutput: combined,
        compilerDiagnostics: res.diagnostics,
        lastCompiledHexPath: res.success ? res.hexPath : null,
        lastFlashBytes: res.flashBytes,
        lastRamBytes: res.ramBytes,
        statusMessage: res.success
          ? `Compiled cleanly (${res.durationMs} ms)`
          : `Compilation failed (${res.diagnostics.length} diagnostic${res.diagnostics.length === 1 ? '' : 's'})`,
        logs: [
          ...s.logs,
          makeLog(
            res.success ? 'info' : 'error',
            'ArduinoCLI',
            res.success
              ? `Compiled ${ws.project.board.fqbn} -> ${res.hexPath ?? 'ok'}`
              : `Compile failed with ${res.diagnostics.length} diagnostics.`
          ),
        ],
      }));
      get().pushToast(
        res.success
          ? {
              level: 'success',
              title: `Compiled cleanly in ${res.durationMs} ms`,
              detail: `Flash: ${res.flashBytes ?? '?'} B · RAM: ${res.ramBytes ?? '?'} B`,
            }
          : {
              level: 'error',
              title: 'Firmware compilation failed',
              detail: `${res.diagnostics.length} diagnostic(s) — check Build Output`,
            }
      );
      return res.success ? res.hexPath : null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      set((s) => ({
        isCompiling: false,
        compileSucceeded: false,
        buildOutput: `Compilation error:\n${msg}`,
        statusMessage: 'Compilation error',
        errorBanner: msg,
        logs: [...s.logs, makeLog('error', 'ArduinoCLI', msg)],
      }));
      return null;
    }
  },

  setSimMode: (simMode) => set({ simMode }),

  startActiveSimulation: async () => {
    const state = get();
    const ws = state.activeWorkspace;
    if (!ws) return;

    const blockingErrors = state.validationIssues.filter((i) => i.severity === 'error');
    if (blockingErrors.length > 0) {
      set({
        errorBanner: `Cannot start simulation: ${blockingErrors.length} electrical error(s) detected (${blockingErrors[0].code}). Fix in 2D/3D editor first.`,
        bottomTab: 'diagnostics',
        bottomPanelOpen: true,
      });
      return;
    }

    if (state.simMode === 'visual') {
      set((s) => ({
        simState: 'running',
        statusMessage: 'VISUAL MODE — Demonstration only (not executing firmware)',
        logs: [
          ...s.logs,
          makeLog(
            'warning',
            'Simulation',
            'Started VISUAL MODE (demonstration only — no microcontroller firmware is executing).'
          ),
        ],
      }));
      return;
    }

    const hexPath = await get().compileActiveFirmware();
    if (!hexPath) return;

    set({
      serialOutput: '',
      simGpio: {},
      simPeripherals: {},
      simTimeUs: 0,
      simCycles: 0,
      simState: 'initialized',
      bottomTab: 'serial',
      bottomPanelOpen: true,
      statusMessage: 'Starting isolated avr8js firmware simulation worker...',
    });

    try {
      await studioApi.startSimulation({
        sessionId: `sim-${Date.now().toString(36)}`,
        boardId: ws.project.board.componentId,
        mcu: ws.project.board.mcu,
        clockHz: ws.project.board.clockHz,
        firmwareHexPath: hexPath,
        circuitJson: ws.circuit,
        componentDefsJson: [...MVP_COMPONENT_CATALOG],
        serialBaudRate: ws.project.simulation.serialBaudRate,
      });
      set((s) => ({
        simState: 'running',
        statusMessage: `Firmware Simulation Running (${ws.project.board.mcu} via avr8js)`,
        logs: [
          ...s.logs,
          makeLog('info', 'Simulation', `Spawned isolated avr8js worker for ${hexPath}`),
        ],
      }));
      get().pushToast({
        level: 'success',
        title: 'Firmware simulation running',
        detail: `${ws.project.board.mcu.toUpperCase()} executing compiled .hex via avr8js`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      set((s) => ({
        simState: 'error',
        errorBanner: msg,
        statusMessage: 'Simulation start failed',
        logs: [...s.logs, makeLog('error', 'Simulation', msg)],
      }));
    }
  },

  pauseSimulation: async () => {
    if (get().simMode === 'visual') {
      set({ simState: 'paused', statusMessage: 'Visual mode paused' });
      return;
    }
    try {
      await studioApi.simulationControl('pause');
      set({ simState: 'paused', statusMessage: 'Simulation paused' });
    } catch (err) {
      set({ errorBanner: err instanceof Error ? err.message : String(err) });
    }
  },

  resumeSimulation: async () => {
    if (get().simMode === 'visual') {
      set({ simState: 'running', statusMessage: 'Visual mode resumed' });
      return;
    }
    try {
      await studioApi.simulationControl('resume');
      set({ simState: 'running', statusMessage: 'Simulation running' });
    } catch (err) {
      set({ errorBanner: err instanceof Error ? err.message : String(err) });
    }
  },

  stopSimulation: async () => {
    try {
      await studioApi.stopSimulation();
    } catch {
      // Best-effort clean stop
    }
    set({
      simState: 'stopped',
      simGpio: {},
      simPeripherals: {},
      statusMessage: 'Simulation stopped',
    });
    get().pushToast({
      level: 'info',
      title: 'Simulation stopped',
      detail: 'MCU worker terminated cleanly',
    });
  },

  resetSimulation: async () => {
    if (get().simMode === 'visual') {
      set({ simTimeUs: 0, simCycles: 0, statusMessage: 'Visual mode reset' });
      return;
    }
    try {
      await studioApi.simulationControl('reset');
      set({ serialOutput: '', simTimeUs: 0, simCycles: 0, statusMessage: 'MCU reset' });
    } catch (err) {
      set({ errorBanner: err instanceof Error ? err.message : String(err) });
    }
  },

  sendSerialInput: async (data) => {
    if (!data) return;
    try {
      await studioApi.simulationSerialRx(data);
    } catch (err) {
      set({ errorBanner: err instanceof Error ? err.message : String(err) });
    }
  },

  clearSerialOutput: () => set({ serialOutput: '' }),

  injectPeripheralInput: async (instanceId, inputType, value) => {
    if (inputType === 'button_press' || inputType === 'button_release') {
      get().updateComponentProperty(instanceId, 'pressed', inputType === 'button_press');
    } else if (inputType === 'potentiometer_set' && typeof value === 'number') {
      get().updateComponentProperty(instanceId, 'position', value);
    }
    if (get().simState === 'running' || get().simState === 'paused') {
      try {
        await studioApi.simulationInjectInput(instanceId, inputType, value);
      } catch {
        // Non-fatal in visual mode
      }
    }
  },

  applySimStatus: (payload) =>
    set((s) => ({
      simState: payload.state,
      simTimeUs: payload.simTimeUs ?? s.simTimeUs,
      simCycles: payload.cycles ?? s.simCycles,
    })),

  applySimStateFrame: (payload) =>
    set({
      simTimeUs: payload.simTimeUs,
      simGpio: payload.gpio,
      simPeripherals: payload.peripherals,
    }),

  appendSerialTx: (payload) =>
    set((s) => {
      const next = s.serialOutput + payload.data;
      return {
        serialOutput: next.length > 65536 ? next.slice(-65536) : next,
      };
    }),

  applySimDiagnostic: (payload) =>
    set((s) => ({
      logs: [
        ...s.logs,
        makeLog(payload.severity, payload.code ?? 'SimWorker', payload.message),
      ],
    })),
}));
