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
  MVP_COMPONENT_MAP,
  getComponentDefinition,
  type PinType,
} from '@nextgen/component-schema';
import type { ProjectDocument } from '@nextgen/project-schema';
import { studioApi } from '../services/studioApi';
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
  rightSidebarOpen: boolean;
  logs: StudioLogEntry[];
  validationIssues: ValidationIssue[];
  netCount: number;

  // 3D / 2D Interactive Selection, Wiring & Undo/Redo
  selectedInstanceId: string | null;
  selectedConnectionId: string | null;
  wiringFromPin: PinReference | null;
  showPinMarkers: boolean;
  undoStack: CircuitDocument[];
  redoStack: CircuitDocument[];

  // Signed One-Click Updater State
  updateStatus: 'idle' | 'checking' | 'up-to-date' | 'available' | 'downloading' | 'error';
  availableUpdate: AvailableUpdateInfo | null;
  updateProgress: UpdateDownloadProgress | null;
  updateMessage: string | null;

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
  connectPinsDirect: (from: PinReference, to: PinReference) => void;
  cancelWiring: () => void;
  removeConnection: (connectionId: string) => void;
  undoCircuit: () => void;
  redoCircuit: () => void;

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
  dismissUpdateBanner: () => void;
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
  rightSidebarOpen: true,
  logs: [
    makeLog(
      'info',
      'StudioCore',
      'NEXTGEN Electronics Studio initialized (Phase 3 — Hybrid 2D/3D Circuit Engine & Electrical Validator).'
    ),
  ],
  validationIssues: [],
  netCount: 0,

  selectedInstanceId: null,
  selectedConnectionId: null,
  wiringFromPin: null,
  showPinMarkers: true,
  undoStack: [],
  redoStack: [],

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
          transform3d: { position: [38.1, 9.5, -10.16], rotation: [0, 0, 0] },
          position2d: { x: 420, y: 100 },
          properties: { resistanceOhms: 220, tolerancePercent: 5, powerRatingWatts: 0.25 },
          locked: false,
        },
        {
          instanceId: 'led-1',
          componentId: 'actuator.led.5mm',
          label: 'D1',
          transform3d: { position: [55.88, 9.5, -10.16], rotation: [0, 0, 0] },
          position2d: { x: 520, y: 100 },
          properties: { color: 'red', forwardVoltage: 2.0, maxCurrentMa: 20 },
          locked: false,
        },
      ],
      connections: [
        {
          connectionId: 'wire-1',
          from: { instanceId: 'mcu-1', pinId: 'D13' },
          to: { instanceId: 'res-1', pinId: 'A' },
          netName: 'NET_D13',
          color: '#06b6d4',
          waypoints3d: [],
          signalType: 'digital',
        },
        {
          connectionId: 'wire-2',
          from: { instanceId: 'res-1', pinId: 'B' },
          to: { instanceId: 'led-1', pinId: 'ANODE' },
          netName: 'NET_LED_A',
          color: '#f97316',
          waypoints3d: [],
          signalType: 'passive',
        },
        {
          connectionId: 'wire-3',
          from: { instanceId: 'led-1', pinId: 'CATHODE' },
          to: { instanceId: 'mcu-1', pinId: 'GND_TOP' },
          netName: 'GND',
          color: '#111827',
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

  connectPinsDirect: (from, to) => {
    const state = get();
    if (!state.activeWorkspace) return;
    if (from.instanceId === to.instanceId && from.pinId === to.pinId) return;

    const fromInst = state.activeWorkspace.circuit.components.find(
      (c) => c.instanceId === from.instanceId
    );
    const fromDef = fromInst ? getComponentDefinition(fromInst.componentId) : undefined;
    const fromPinDef = fromDef?.pins.find((p) => p.pinId === from.pinId);
    const pinTypes = fromPinDef?.types ?? ['passive'];

    const connectionId = `wire-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

    set((s) => ({
      ...applyCircuitMutation(
        s,
        (draft) => {
          draft.connections.push({
            connectionId,
            from,
            to,
            color: getDefaultWireColor(pinTypes),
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

  cancelWiring: () => set({ wiringFromPin: null, statusMessage: 'Wire mode cancelled' }),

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
}));
