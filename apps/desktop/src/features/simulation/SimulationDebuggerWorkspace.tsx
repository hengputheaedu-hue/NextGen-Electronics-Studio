import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Clock,
  Cpu,
  Eye,
  Gauge,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Square,
  Terminal,
  ToggleLeft,
  Trash2,
  Zap,
} from 'lucide-react';

export interface GpioPinSnapshotUI {
  direction: 'input' | 'output';
  level: 0 | 1;
  pwmDuty?: number;
  voltage: number;
}

export interface PeripheralSnapshotUI {
  state: Record<string, number | boolean | string>;
  warnings?: string[];
}

export interface SimulationComponentItemUI {
  instanceId: string;
  componentId: string;
  label: string;
}

export interface SimulationDebuggerWorkspaceProps {
  projectName: string;
  boardName: string;
  mcu: string;
  clockHz: number;
  engineId: string;
  mode: 'firmware' | 'visual';
  sessionState: 'idle' | 'initialized' | 'running' | 'paused' | 'stopped' | 'error';
  simTimeUs: number;
  cycles: number;
  gpio: Record<string, GpioPinSnapshotUI>;
  peripherals: Record<string, PeripheralSnapshotUI>;
  components: SimulationComponentItemUI[];
  serialOutput: string;
  serialBaudRate: number;
  onChangeMode: (mode: 'firmware' | 'visual') => void;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onReset: () => void;
  onSendSerial: (text: string) => void;
  onClearSerial: () => void;
  onInjectInput: (
    instanceId: string,
    inputType: 'button_press' | 'button_release' | 'potentiometer_set',
    value: number | boolean
  ) => void;
}

interface PinDescriptor {
  pinId: string;
  group: 'digital' | 'analog';
  avrPort: string;
  capabilities: string[];
}

const ATMEGA328P_PINS: readonly PinDescriptor[] = [
  { pinId: 'D0', group: 'digital', avrPort: 'PD0', capabilities: ['RX'] },
  { pinId: 'D1', group: 'digital', avrPort: 'PD1', capabilities: ['TX'] },
  { pinId: 'D2', group: 'digital', avrPort: 'PD2', capabilities: ['INT0'] },
  { pinId: 'D3', group: 'digital', avrPort: 'PD3', capabilities: ['PWM', 'INT1'] },
  { pinId: 'D4', group: 'digital', avrPort: 'PD4', capabilities: [] },
  { pinId: 'D5', group: 'digital', avrPort: 'PD5', capabilities: ['PWM'] },
  { pinId: 'D6', group: 'digital', avrPort: 'PD6', capabilities: ['PWM'] },
  { pinId: 'D7', group: 'digital', avrPort: 'PD7', capabilities: [] },
  { pinId: 'D8', group: 'digital', avrPort: 'PB0', capabilities: [] },
  { pinId: 'D9', group: 'digital', avrPort: 'PB1', capabilities: ['PWM'] },
  { pinId: 'D10', group: 'digital', avrPort: 'PB2', capabilities: ['PWM', 'SS'] },
  { pinId: 'D11', group: 'digital', avrPort: 'PB3', capabilities: ['PWM', 'MOSI'] },
  { pinId: 'D12', group: 'digital', avrPort: 'PB4', capabilities: ['MISO'] },
  { pinId: 'D13', group: 'digital', avrPort: 'PB5', capabilities: ['SCK', 'LED'] },
  { pinId: 'A0', group: 'analog', avrPort: 'PC0', capabilities: ['ADC0'] },
  { pinId: 'A1', group: 'analog', avrPort: 'PC1', capabilities: ['ADC1'] },
  { pinId: 'A2', group: 'analog', avrPort: 'PC2', capabilities: ['ADC2'] },
  { pinId: 'A3', group: 'analog', avrPort: 'PC3', capabilities: ['ADC3'] },
  { pinId: 'A4', group: 'analog', avrPort: 'PC4', capabilities: ['ADC4', 'SDA'] },
  { pinId: 'A5', group: 'analog', avrPort: 'PC5', capabilities: ['ADC5', 'SCL'] },
];

type GpioFilter = 'all' | 'digital' | 'analog' | 'high';

function formatSimClock(simTimeUs: number): { primary: string; secondary: string } {
  const safeUs = Math.max(0, simTimeUs);
  const ms = safeUs / 1000;
  const seconds = safeUs / 1_000_000;

  if (safeUs < 1_000_000) {
    return {
      primary: `${ms.toFixed(2)} ms`,
      secondary: `${seconds.toFixed(3)} s`,
    };
  }
  return {
    primary: `${seconds.toFixed(3)} s`,
    secondary: `${ms.toFixed(1)} ms`,
  };
}

function formatClockMhz(clockHz: number): string {
  if (clockHz <= 0) return '0 MHz';
  const mhz = clockHz / 1_000_000;
  return Number.isInteger(mhz) ? `${mhz} MHz` : `${mhz.toFixed(2)} MHz`;
}

function normalizeDutyPercent(pwmDuty: number | undefined): number | null {
  if (typeof pwmDuty !== 'number' || Number.isNaN(pwmDuty)) return null;
  const normalized = pwmDuty <= 1 ? pwmDuty * 100 : pwmDuty;
  return Math.max(0, Math.min(100, normalized));
}

function getNumericState(
  state: Record<string, number | boolean | string> | undefined,
  keys: readonly string[],
  fallback = 0
): number {
  if (!state) return fallback;
  for (const key of keys) {
    const val = state[key];
    if (typeof val === 'number' && !Number.isNaN(val)) return val;
  }
  return fallback;
}

function getBooleanState(
  state: Record<string, number | boolean | string> | undefined,
  keys: readonly string[],
  fallback = false
): boolean {
  if (!state) return fallback;
  for (const key of keys) {
    const val = state[key];
    if (typeof val === 'boolean') return val;
    if (typeof val === 'number') return val > 0;
  }
  return fallback;
}

function classifyComponent(
  componentId: string
): 'led' | 'button' | 'potentiometer' | 'infrastructure' | 'other' {
  const id = componentId.toLowerCase();
  if (id.includes('led')) return 'led';
  if (id.includes('pushbutton') || id.includes('button') || id.includes('switch')) return 'button';
  if (id.includes('potentiometer') || id.includes('pot')) return 'potentiometer';
  if (id.includes('mcu.') || id.includes('breadboard')) return 'infrastructure';
  return 'other';
}

function getSessionBadgeStyle(
  state: SimulationDebuggerWorkspaceProps['sessionState']
): { label: string; badgeClass: string; dotClass: string } {
  switch (state) {
    case 'running':
      return {
        label: 'RUNNING',
        badgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
        dotClass: 'animate-pulse bg-emerald-500',
      };
    case 'paused':
      return {
        label: 'PAUSED',
        badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300',
        dotClass: 'bg-amber-500',
      };
    case 'initialized':
      return {
        label: 'READY',
        badgeClass: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300',
        dotClass: 'bg-cyan-500',
      };
    case 'error':
      return {
        label: 'ERROR',
        badgeClass: 'border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300',
        dotClass: 'bg-rose-500',
      };
    case 'stopped':
      return {
        label: 'STOPPED',
        badgeClass: 'border-slate-400/40 bg-slate-500/10 text-slate-600 dark:text-slate-300',
        dotClass: 'bg-slate-400',
      };
    case 'idle':
    default:
      return {
        label: 'IDLE',
        badgeClass: 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400',
        dotClass: 'bg-slate-400',
      };
  }
}

export function SimulationDebuggerWorkspace({
  projectName,
  boardName,
  mcu,
  clockHz,
  engineId,
  mode,
  sessionState,
  simTimeUs,
  cycles,
  gpio,
  peripherals,
  components,
  serialOutput,
  serialBaudRate,
  onChangeMode,
  onStart,
  onPause,
  onResume,
  onStop,
  onReset,
  onSendSerial,
  onClearSerial,
  onInjectInput,
}: SimulationDebuggerWorkspaceProps) {
  const [gpioFilter, setGpioFilter] = useState<GpioFilter>('all');
  const [serialInput, setSerialInput] = useState('');
  const [appendNewline, setAppendNewline] = useState(false);
  const [autoScrollSerial, setAutoScrollSerial] = useState(true);

  // Local optimistic slider values for potentiometers so dragging feels immediate even before next state_frame
  const [localPotPositions, setLocalPotPositions] = useState<Record<string, number>>({});

  const serialLogRef = useRef<HTMLPreElement | null>(null);

  useEffect(() => {
    if (autoScrollSerial && serialLogRef.current) {
      serialLogRef.current.scrollTop = serialLogRef.current.scrollHeight;
    }
  }, [serialOutput, autoScrollSerial]);

  const clockDisplay = useMemo(() => formatSimClock(simTimeUs), [simTimeUs]);
  const sessionBadge = useMemo(() => getSessionBadgeStyle(sessionState), [sessionState]);

  // Combine canonical ATmega328P pins + any unexpected extra pins reported by the worker
  const allPinRows = useMemo(() => {
    const knownSet = new Set(ATMEGA328P_PINS.map((p) => p.pinId));
    const extraPins: PinDescriptor[] = Object.keys(gpio)
      .filter((key) => !knownSet.has(key))
      .map((pinId) => ({
        pinId,
        group: pinId.startsWith('A') ? 'analog' : 'digital',
        avrPort: 'IO',
        capabilities: [],
      }));

    return [...ATMEGA328P_PINS, ...extraPins].map((descriptor) => {
      const live = gpio[descriptor.pinId];
      return {
        descriptor,
        hasLiveState: Boolean(live),
        state: live ?? {
          direction: 'input' as const,
          level: 0 as const,
          voltage: 0,
        },
      };
    });
  }, [gpio]);

  const filteredPinRows = useMemo(() => {
    switch (gpioFilter) {
      case 'digital':
        return allPinRows.filter((row) => row.descriptor.group === 'digital');
      case 'analog':
        return allPinRows.filter((row) => row.descriptor.group === 'analog');
      case 'high':
        return allPinRows.filter((row) => row.state.level === 1);
      case 'all':
      default:
        return allPinRows;
    }
  }, [allPinRows, gpioFilter]);

  const highPinCount = useMemo(
    () => allPinRows.filter((row) => row.state.level === 1).length,
    [allPinRows]
  );

  // Peripheral items: interactive & observable components + any component with peripheral telemetry
  const peripheralItems = useMemo(() => {
    const items = components.filter((comp) => {
      const kind = classifyComponent(comp.componentId);
      if (kind === 'led' || kind === 'button' || kind === 'potentiometer') return true;
      return Boolean(peripherals[comp.instanceId]);
    });
    return items;
  }, [components, peripherals]);

  const totalPeripheralWarnings = useMemo(() => {
    let count = 0;
    for (const p of Object.values(peripherals)) {
      if (p.warnings) count += p.warnings.length;
    }
    return count;
  }, [peripherals]);

  const isRunning = sessionState === 'running';
  const isPaused = sessionState === 'paused';
  const canStop = isRunning || isPaused || sessionState === 'initialized';

  const handleSerialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (serialInput.length === 0) return;
    onSendSerial(appendNewline ? `${serialInput}\n` : serialInput);
    setSerialInput('');
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      {/* Prominent Honest Simulation Mode Banner */}
      <section
        className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-2.5 ${
          mode === 'firmware'
            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-950 dark:border-emerald-500/35 dark:bg-emerald-950/40 dark:text-emerald-100'
            : 'border-amber-500/50 bg-amber-500/15 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-100'
        }`}
      >
        <div className="flex items-start gap-2.5">
          {mode === 'firmware' ? (
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-emerald-600 text-white">
              <Cpu className="h-4 w-4" />
            </div>
          ) : (
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-amber-500 text-slate-950">
              <Eye className="h-4 w-4" />
            </div>
          )}

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider">
                {mode === 'firmware'
                  ? 'FIRMWARE SIMULATION'
                  : 'VISUAL SIMULATION'}
              </span>
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                  mode === 'firmware'
                    ? 'bg-emerald-600/20 text-emerald-800 dark:text-emerald-200'
                    : 'bg-amber-500/25 text-amber-900 dark:text-amber-200'
                }`}
              >
                {mode === 'firmware'
                  ? `Real Compiled ${mcu.toUpperCase()} Execution via ${engineId}`
                  : 'Demonstration Only — NOT Executing Firmware'}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] opacity-85">
              {mode === 'firmware'
                ? `${projectName} • ${boardName} (${mcu.toUpperCase()} @ ${formatClockMhz(clockHz)}). Executes compiled Intel HEX instructions in an isolated ${engineId} worker.`
                : `${projectName} • Visual demonstration mode previews component states only. No compiled MCU firmware instructions are being executed.`}
            </p>
          </div>
        </div>

        {/* Mode Switch Segmented Toggle */}
        <div
          role="group"
          aria-label="Simulation execution mode"
          className="inline-flex shrink-0 rounded-md border border-slate-300 bg-white/80 p-0.5 dark:border-slate-700 dark:bg-slate-900/90"
        >
          <button
            type="button"
            onClick={() => onChangeMode('firmware')}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold transition ${
              mode === 'firmware'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <Cpu className="h-3.5 w-3.5" />
            Firmware
          </button>
          <button
            type="button"
            onClick={() => onChangeMode('visual')}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold transition ${
              mode === 'visual'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            Visual Only
          </button>
        </div>
      </section>

      {/* Transport Controls & Live Telemetry Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onStart}
            disabled={isRunning}
            className="inline-flex items-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Play className="h-3.5 w-3.5" />
            Run
          </button>

          {isPaused ? (
            <button
              type="button"
              onClick={onResume}
              className="inline-flex items-center gap-1.5 rounded bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-cyan-500"
            >
              <Play className="h-3.5 w-3.5" />
              Resume
            </button>
          ) : (
            <button
              type="button"
              onClick={onPause}
              disabled={!isRunning}
              className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <Pause className="h-3.5 w-3.5" />
              Pause
            </button>
          )}

          <button
            type="button"
            onClick={onStop}
            disabled={!canStop}
            className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-rose-500/10 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:text-rose-300"
          >
            <Square className="h-3.5 w-3.5" />
            Stop
          </button>

          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>

          <span
            className={`ml-1 inline-flex items-center gap-1.5 rounded border px-2 py-1 font-mono text-[10px] font-bold tracking-wider ${sessionBadge.badgeClass}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${sessionBadge.dotClass}`} />
            {sessionBadge.label}
          </span>
        </div>

        {/* Live Clock & Cycle Counters */}
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-cyan-500" />
            <span className="text-[11px] text-slate-500">Sim Time:</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              {clockDisplay.primary}
            </span>
            <span className="font-mono text-[10px] text-slate-400">
              ({clockDisplay.secondary})
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-emerald-500" />
            <span className="text-[11px] text-slate-500">Cycles:</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              {cycles.toLocaleString()}
            </span>
          </div>

          <div className="hidden items-center gap-1.5 font-mono text-[11px] text-slate-500 xl:flex">
            <Zap className="h-3.5 w-3.5 text-amber-500" />
            <span>
              {mcu.toUpperCase()} • {formatClockMhz(clockHz)}
            </span>
          </div>
        </div>
      </section>

      {/* Main 2-Column Workspace: Left GPIO Table | Right Peripherals + Serial Monitor */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden lg:grid-cols-12">
        {/* Left Column: Real-Time ATmega328P GPIO State Table */}
        <section className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-slate-300 bg-white lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/90">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-cyan-500" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                ATmega328P GPIO Pins
              </h2>
              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                {highPinCount} HIGH
              </span>
            </div>

            <div className="flex items-center gap-1 text-[10px]">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'digital', label: 'D0–D13' },
                  { id: 'analog', label: 'A0–A5' },
                  { id: 'high', label: 'HIGH' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setGpioFilter(tab.id)}
                  className={`rounded px-2 py-0.5 font-mono font-semibold transition ${
                    gpioFilter === tab.id
                      ? 'bg-cyan-600 text-white'
                      : 'bg-slate-200/70 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                <tr>
                  <th className="px-3 py-2 font-semibold">Pin</th>
                  <th className="px-2 py-2 font-semibold">Dir</th>
                  <th className="px-2 py-2 font-semibold">Logic</th>
                  <th className="px-2 py-2 text-right font-semibold">Voltage</th>
                  <th className="px-3 py-2 text-right font-semibold">PWM Duty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 font-mono text-[11px] dark:divide-slate-800/80">
                {filteredPinRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center font-sans text-xs text-slate-500">
                      No pins match the selected filter.
                    </td>
                  </tr>
                ) : (
                  filteredPinRows.map(({ descriptor, state, hasLiveState }) => {
                    const isHigh = state.level === 1;
                    const isOutput = state.direction === 'output';
                    const pwmPct = normalizeDutyPercent(state.pwmDuty);

                    return (
                      <tr
                        key={descriptor.pinId}
                        className={`transition ${
                          isHigh
                            ? 'bg-emerald-500/5 dark:bg-emerald-500/10'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="px-3 py-1.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`font-bold ${
                                hasLiveState
                                  ? 'text-slate-900 dark:text-slate-100'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {descriptor.pinId}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {descriptor.avrPort}
                            </span>
                            {descriptor.capabilities.slice(0, 1).map((cap) => (
                              <span
                                key={cap}
                                className="rounded bg-slate-100 px-1 py-0.2 text-[9px] text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                              >
                                {cap}
                              </span>
                            ))}
                          </div>
                        </td>

                        <td className="px-2 py-1.5">
                          <span
                            className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              isOutput
                                ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                                : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                            }`}
                          >
                            {isOutput ? 'OUT' : 'IN'}
                          </span>
                        </td>

                        <td className="px-2 py-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              isHigh
                                ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-500 dark:bg-slate-800/80 dark:text-slate-400'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                isHigh ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-600'
                              }`}
                            />
                            {isHigh ? 'HIGH' : 'LOW'}
                          </span>
                        </td>

                        <td className="px-2 py-1.5 text-right text-slate-700 dark:text-slate-200">
                          {state.voltage.toFixed(2)}V
                        </td>

                        <td className="px-3 py-1.5 text-right">
                          {pwmPct !== null ? (
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <div className="h-1.5 w-12 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                                <div
                                  className="h-full rounded-full bg-cyan-500"
                                  style={{ width: `${pwmPct.toFixed(0)}%` }}
                                />
                              </div>
                              <span className="w-8 text-right text-[10px] text-cyan-700 dark:text-cyan-300">
                                {pwmPct.toFixed(0)}%
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right Column: Peripheral States & Interactive Inputs + Live UART Serial Monitor */}
        <div className="flex min-h-0 flex-col gap-3 overflow-hidden lg:col-span-7">
          {/* Live Peripheral States & Interactive Inputs */}
          <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-300 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/90">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-cyan-500" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Live Peripherals & Interactive Inputs
                </h2>
                <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                  {peripheralItems.length}
                </span>
              </div>

              {totalPeripheralWarnings > 0 && (
                <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="h-3 w-3" />
                  {totalPeripheralWarnings} Warning{totalPeripheralWarnings === 1 ? '' : 's'}
                </span>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {peripheralItems.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center rounded border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
                  <Lightbulb className="mb-2 h-5 w-5 text-slate-400" />
                  <p className="font-medium text-slate-600 dark:text-slate-300">
                    No interactive peripherals placed in this circuit.
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Add an LED, Push Button, or Potentiometer in the 3D Lab or 2D Circuit editor to inspect telemetry and inject live inputs here.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {peripheralItems.map((comp) => {
                    const kind = classifyComponent(comp.componentId);
                    const snapshot = peripherals[comp.instanceId];
                    const state = snapshot?.state;
                    const warnings = snapshot?.warnings ?? [];

                    if (kind === 'led') {
                      const rawBrightness = getNumericState(state, ['brightness', 'intensity'], 0);
                      const brightnessPct =
                        rawBrightness <= 1 ? rawBrightness * 100 : Math.min(100, rawBrightness);
                      const isLit =
                        getBooleanState(state, ['lit', 'on', 'active'], false) ||
                        brightnessPct > 0;
                      const currentMa = getNumericState(state, ['currentMa', 'current_ma'], 0);

                      return (
                        <div
                          key={comp.instanceId}
                          className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition ${
                                  isLit
                                    ? 'bg-emerald-500 text-white shadow-[0_0_12px_rgba(16,185,129,0.75)]'
                                    : 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-500'
                                }`}
                              >
                                <Lightbulb className="h-3.5 w-3.5" />
                              </span>
                              <div className="min-w-0">
                                <div className="truncate text-xs font-bold text-slate-800 dark:text-slate-100">
                                  {comp.label}
                                </div>
                                <div className="truncate font-mono text-[10px] text-slate-400">
                                  {comp.instanceId}
                                </div>
                              </div>
                            </div>
                            <span
                              className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                                isLit
                                  ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                              }`}
                            >
                              {isLit ? 'ON' : 'OFF'}
                            </span>
                          </div>

                          <div className="mt-2.5 grid grid-cols-2 gap-2 font-mono text-[11px]">
                            <div className="rounded bg-white px-2 py-1 dark:bg-slate-900">
                              <div className="text-[9px] uppercase text-slate-400">Current</div>
                              <div className="font-semibold text-slate-800 dark:text-slate-100">
                                {currentMa.toFixed(1)} mA
                              </div>
                            </div>
                            <div className="rounded bg-white px-2 py-1 dark:bg-slate-900">
                              <div className="text-[9px] uppercase text-slate-400">Brightness</div>
                              <div className="font-semibold text-slate-800 dark:text-slate-100">
                                {brightnessPct.toFixed(0)}%
                              </div>
                            </div>
                          </div>

                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                            <div
                              className="h-full rounded-full bg-emerald-500 transition-all"
                              style={{ width: `${Math.max(0, Math.min(100, brightnessPct))}%` }}
                            />
                          </div>

                          {warnings.length > 0 && <PeripheralWarnings warnings={warnings} />}
                        </div>
                      );
                    }

                    if (kind === 'button') {
                      const isPressed = getBooleanState(state, ['pressed', 'closed', 'active'], false);

                      return (
                        <div
                          key={comp.instanceId}
                          className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${
                                  isPressed
                                    ? 'bg-cyan-600 text-white'
                                    : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                }`}
                              >
                                <ToggleLeft className="h-3.5 w-3.5" />
                              </span>
                              <div className="min-w-0">
                                <div className="truncate text-xs font-bold text-slate-800 dark:text-slate-100">
                                  {comp.label}
                                </div>
                                <div className="truncate font-mono text-[10px] text-slate-400">
                                  {comp.instanceId}
                                </div>
                              </div>
                            </div>
                            <span
                              className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                                isPressed
                                  ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300'
                                  : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                              }`}
                            >
                              {isPressed ? 'PRESSED' : 'RELEASED'}
                            </span>
                          </div>

                          <div className="mt-3 flex items-center gap-1.5">
                            <button
                              type="button"
                              onMouseDown={() =>
                                onInjectInput(comp.instanceId, 'button_press', true)
                              }
                              onMouseUp={() =>
                                onInjectInput(comp.instanceId, 'button_release', false)
                              }
                              onMouseLeave={() => {
                                if (isPressed) {
                                  onInjectInput(comp.instanceId, 'button_release', false);
                                }
                              }}
                              className="flex-1 rounded bg-cyan-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-cyan-500 active:scale-[0.99]"
                            >
                              Hold to Press
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onInjectInput(
                                  comp.instanceId,
                                  isPressed ? 'button_release' : 'button_press',
                                  !isPressed
                                )
                              }
                              className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              {isPressed ? 'Release' : 'Latch'}
                            </button>
                          </div>

                          {warnings.length > 0 && <PeripheralWarnings warnings={warnings} />}
                        </div>
                      );
                    }

                    if (kind === 'potentiometer') {
                      const simPos = getNumericState(
                        state,
                        ['position', 'wiper', 'ratio', 'value'],
                        localPotPositions[comp.instanceId] ?? 0.5
                      );
                      const clampedPos = Math.max(0, Math.min(1, simPos > 1 ? simPos / 100 : simPos));
                      const voltage = getNumericState(
                        state,
                        ['voltage', 'wiperVoltage'],
                        clampedPos * 5.0
                      );
                      const adcEstimate = Math.round((voltage / 5.0) * 1023);

                      return (
                        <div
                          key={comp.instanceId}
                          className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-cyan-500/15 text-cyan-600 dark:text-cyan-400">
                                <Gauge className="h-3.5 w-3.5" />
                              </span>
                              <div className="min-w-0">
                                <div className="truncate text-xs font-bold text-slate-800 dark:text-slate-100">
                                  {comp.label}
                                </div>
                                <div className="truncate font-mono text-[10px] text-slate-400">
                                  {comp.instanceId}
                                </div>
                              </div>
                            </div>
                            <span className="font-mono text-xs font-bold text-cyan-700 dark:text-cyan-300">
                              {voltage.toFixed(2)}V
                            </span>
                          </div>

                          <div className="mt-2.5">
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              value={Math.round(clampedPos * 100)}
                              aria-label={`${comp.label} wiper position`}
                              onChange={(e) => {
                                const normalized = Number(e.target.value) / 100;
                                setLocalPotPositions((prev) => ({
                                  ...prev,
                                  [comp.instanceId]: normalized,
                                }));
                                onInjectInput(comp.instanceId, 'potentiometer_set', normalized);
                              }}
                              className="w-full cursor-pointer accent-cyan-600"
                            />
                            <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-slate-500">
                              <span>0V</span>
                              <span>
                                {Math.round(clampedPos * 100)}% • ADC ~{adcEstimate}
                              </span>
                              <span>5.00V</span>
                            </div>
                          </div>

                          {warnings.length > 0 && <PeripheralWarnings warnings={warnings} />}
                        </div>
                      );
                    }

                    // Generic peripheral telemetry card
                    const entries = Object.entries(state ?? {});
                    return (
                      <div
                        key={comp.instanceId}
                        className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                      >
                        <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          {comp.label}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400">
                          {comp.instanceId}
                        </div>
                        {entries.length > 0 && (
                          <dl className="mt-2 space-y-1 font-mono text-[11px]">
                            {entries.map(([k, v]) => (
                              <div key={k} className="flex justify-between gap-2">
                                <dt className="text-slate-500">{k}</dt>
                                <dd className="font-semibold text-slate-800 dark:text-slate-200">
                                  {String(v)}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        )}
                        {warnings.length > 0 && <PeripheralWarnings warnings={warnings} />}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Live UART Serial Monitor */}
          <section className="flex h-56 shrink-0 flex-col overflow-hidden rounded-lg border border-slate-300 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-900/90">
              <div className="flex items-center gap-2">
                <Terminal className="h-3.5 w-3.5 text-cyan-500" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  UART Serial Monitor
                </h2>
                <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                  {serialBaudRate} baud
                </span>
              </div>

              <div className="flex items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <input
                    type="checkbox"
                    checked={autoScrollSerial}
                    onChange={(e) => setAutoScrollSerial(e.target.checked)}
                    className="accent-cyan-600"
                  />
                  Auto-scroll
                </label>
                <button
                  type="button"
                  onClick={onClearSerial}
                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear
                </button>
              </div>
            </div>

            <pre
              ref={serialLogRef}
              className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words bg-slate-950 p-2.5 font-mono text-xs leading-relaxed text-emerald-300"
            >
              {serialOutput.length > 0
                ? serialOutput
                : mode === 'firmware'
                  ? 'Waiting for UART TX output from compiled firmware...'
                  : 'Visual-only mode active: UART TX stream requires Firmware Simulation mode.'}
            </pre>

            <form
              onSubmit={handleSerialSubmit}
              className="flex shrink-0 items-center gap-1.5 border-t border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-900"
            >
              <input
                type="text"
                value={serialInput}
                onChange={(e) => setSerialInput(e.target.value)}
                placeholder="Type UART RX data to send to microcontroller..."
                aria-label="UART Serial RX input"
                className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => setAppendNewline((v) => !v)}
                title="Toggle appending LF newline (\\n) when sending"
                className={`rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
                  appendNewline
                    ? 'border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                    : 'border-slate-300 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800'
                }`}
              >
                +NL
              </button>
              <button
                type="submit"
                disabled={serialInput.length === 0}
                className="inline-flex items-center gap-1 rounded bg-cyan-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-cyan-500 disabled:opacity-45"
              >
                <Send className="h-3 w-3" />
                Send
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}

function PeripheralWarnings({ warnings }: { warnings: string[] }) {
  return (
    <div className="mt-2 space-y-1">
      {warnings.map((warning, idx) => (
        <div
          key={`${warning}-${idx}`}
          className="flex items-start gap-1.5 rounded border border-rose-500/35 bg-rose-500/10 px-2 py-1 text-[11px] text-rose-700 dark:text-rose-300"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
          <span>{warning}</span>
        </div>
      ))}
    </div>
  );
}
