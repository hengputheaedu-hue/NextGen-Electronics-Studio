import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { z } from 'zod';
import {
  CapabilityStatusSchema,
  ComponentCategorySchema,
  MVP_COMPONENT_CATALOG,
  MVP_COMPONENT_MAP,
  SUPPORTED_BOARD_PRESETS,
  type BoardPreset,
  type ComponentDefinition,
  type PinDefinition,
} from '@nextgen/component-schema';
import {
  createInitialCircuitDocument,
  parseCircuitDocument,
  PinReferenceSchema,
  validateCircuit,
  Vec3Schema,
  type CircuitComponentInstance,
  type CircuitConnection,
  type CircuitDocument,
  type NetlistResult,
  type SignalType,
  type ValidationIssue,
} from '@nextgen/circuit-schema';
import { parseProjectDocument, type ProjectDocument } from '@nextgen/project-schema';
import {
  canonicalizeWorkspaceRoot,
  resolveSafeWorkspacePath,
  writeSafeWorkspaceFileUtf8,
} from './pathGuard.js';

export interface StudioMcpOptions {
  workspaceRoot: string;
  allowWrite?: boolean;
}

export const ListBoardsInputSchema = z.object({
  filterCapability: CapabilityStatusSchema.optional(),
});
export type ListBoardsInput = z.infer<typeof ListBoardsInputSchema>;

export const SearchComponentsInputSchema = z.object({
  query: z.string().trim().min(1).optional(),
  category: ComponentCategorySchema.optional(),
  capability: CapabilityStatusSchema.optional(),
});
export type SearchComponentsInput = z.infer<typeof SearchComponentsInputSchema>;

export const ValidateCircuitInputSchema = z.object({
  projectPath: z.string().min(1),
});
export type ValidateCircuitInput = z.infer<typeof ValidateCircuitInputSchema>;

export const CreateProjectInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  boardComponentId: z.string().min(1),
  description: z.string().max(2000).optional(),
  dryRun: z.boolean().optional(),
});
export type CreateProjectInput = z.infer<typeof CreateProjectInputSchema>;

export const AddComponentInputSchema = z.object({
  projectPath: z.string().min(1),
  componentId: z.string().min(1),
  label: z.string().trim().min(1).max(64).optional(),
  position3d: Vec3Schema.optional(),
  properties: z.record(z.union([z.string(), z.number(), z.boolean()])).optional(),
  dryRun: z.boolean().optional(),
});
export type AddComponentInput = z.infer<typeof AddComponentInputSchema>;

export const ConnectPinsInputSchema = z.object({
  projectPath: z.string().min(1),
  from: PinReferenceSchema,
  to: PinReferenceSchema,
  color: z.string().min(1).optional(),
  dryRun: z.boolean().optional(),
});
export type ConnectPinsInput = z.infer<typeof ConnectPinsInputSchema>;

export const GenerateCodeInputSchema = z.object({
  projectPath: z.string().min(1),
  goal: z.string().trim().min(1).max(2000),
  targetFile: z.string().min(1).optional(),
  apply: z.boolean().optional(),
});
export type GenerateCodeInput = z.infer<typeof GenerateCodeInputSchema>;

export interface ValidationSummary {
  valid: boolean;
  errorCount: number;
  warningCount: number;
  infoCount: number;
  netCount: number;
  issues: ValidationIssue[];
}

export interface DiscoveredPinAssignment {
  componentInstanceId: string;
  componentLabel: string;
  componentId: string;
  componentPinId: string;
  mcuInstanceId: string;
  mcuPinId: string;
  arduinoPinExpr: string;
  viaResistor?: string;
}

const RESERVED_WINDOWS_NAMES = new Set([
  'con',
  'prn',
  'aux',
  'nul',
  'com1',
  'com2',
  'com3',
  'com4',
  'com5',
  'com6',
  'com7',
  'com8',
  'com9',
  'lpt1',
  'lpt2',
  'lpt3',
  'lpt4',
  'lpt5',
  'lpt6',
  'lpt7',
  'lpt8',
  'lpt9',
]);

function slugifyProjectName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  const slug = base.length > 0 ? base : 'nextgen-project';
  return RESERVED_WINDOWS_NAMES.has(slug) ? `${slug}-project` : slug;
}

function normalizePosixRelative(relPath: string): string {
  return relPath
    .trim()
    .replace(/\\/g, '/')
    .replace(/^(\.\/)+/, '')
    .replace(/\/+$/g, '');
}

function joinProjectRelative(projectPath: string, ...subPaths: string[]): string {
  const cleanProject = normalizePosixRelative(projectPath);
  const cleanSubs = subPaths.map((part) => normalizePosixRelative(part));
  return [cleanProject, ...cleanSubs].filter((s) => s.length > 0).join('/');
}

function summarizeValidation(circuit: CircuitDocument): {
  summary: ValidationSummary;
  netlist: NetlistResult;
} {
  const { issues, netlist } = validateCircuit(circuit, MVP_COMPONENT_MAP);
  let errorCount = 0;
  let warningCount = 0;
  let infoCount = 0;

  for (const issue of issues) {
    if (issue.severity === 'error') errorCount++;
    else if (issue.severity === 'warning') warningCount++;
    else infoCount++;
  }

  return {
    summary: {
      valid: errorCount === 0,
      errorCount,
      warningCount,
      infoCount,
      netCount: netlist.nets.length,
      issues,
    },
    netlist,
  };
}

function readJsonFileSafe(workspaceRoot: string, relativeFilePath: string): unknown {
  const absPath = resolveSafeWorkspacePath(workspaceRoot, relativeFilePath);
  if (!fs.existsSync(absPath)) {
    throw new Error(`Required file not found inside workspace: "${relativeFilePath}".`);
  }
  const raw = fs.readFileSync(absPath, 'utf8');
  return JSON.parse(raw) as unknown;
}

function loadCircuit(workspaceRoot: string, projectPath: string): {
  circuitRelPath: string;
  circuit: CircuitDocument;
} {
  // Validate project directory path itself before reading nested files
  resolveSafeWorkspacePath(workspaceRoot, projectPath);
  const circuitRelPath = joinProjectRelative(projectPath, 'circuit.json');
  const raw = readJsonFileSafe(workspaceRoot, circuitRelPath);
  return {
    circuitRelPath,
    circuit: parseCircuitDocument(raw),
  };
}

function loadProjectIfPresent(workspaceRoot: string, projectPath: string): {
  projectRelPath: string;
  project: ProjectDocument | null;
} {
  resolveSafeWorkspacePath(workspaceRoot, projectPath);
  const projectRelPath = joinProjectRelative(projectPath, 'project.json');
  const absPath = resolveSafeWorkspacePath(workspaceRoot, projectRelPath);
  if (!fs.existsSync(absPath)) {
    return { projectRelPath, project: null };
  }
  const raw = JSON.parse(fs.readFileSync(absPath, 'utf8')) as unknown;
  return { projectRelPath, project: parseProjectDocument(raw) };
}

function buildStarterFirmware(projectName: string, preset: BoardPreset): string {
  return [
    `// ${projectName}`,
    `// Target Board: ${preset.name} (${preset.fqbn})`,
    `// MCU: ${preset.mcu} @ ${preset.clockHz / 1_000_000} MHz (${preset.logicVoltage}V logic)`,
    '#include <Arduino.h>',
    '',
    'constexpr uint8_t STATUS_LED_PIN = LED_BUILTIN;',
    '',
    'void setup() {',
    '  Serial.begin(9600);',
    '  pinMode(STATUS_LED_PIN, OUTPUT);',
    `  Serial.println(F("NEXTGEN Studio ready: ${projectName.replace(/"/g, '\\"')}"));`,
    '}',
    '',
    'void loop() {',
    '  digitalWrite(STATUS_LED_PIN, HIGH);',
    '  delay(500);',
    '  digitalWrite(STATUS_LED_PIN, LOW);',
    '  delay(500);',
    '}',
    '',
  ].join('\n');
}

function buildSimulationConfig(preset: BoardPreset): string {
  const isSimulatable =
    preset.capabilityStatus === 'SIMULATABLE' ||
    preset.capabilityStatus === 'PARTIALLY_SIMULATABLE';
  const config = {
    schemaVersion: '1.0.0',
    boardComponentId: preset.componentId,
    engine: preset.preferredEngine,
    capabilityStatus: preset.capabilityStatus,
    mode: isSimulatable ? 'firmware' : 'visual',
    clockHz: preset.clockHz,
    serialBaudRate: 9600,
    stimuli: [],
  };
  return `${JSON.stringify(config, null, 2)}\n`;
}

function nextComponentIdentifiers(
  circuit: CircuitDocument,
  compDef: ComponentDefinition,
  customLabel?: string
): { instanceId: string; label: string } {
  const prefixMap: Record<string, { idPrefix: string; labelPrefix: string }> = {
    'mcu.arduino.uno_r3': { idPrefix: 'mcu', labelPrefix: 'U' },
    'breadboard.full_830': { idPrefix: 'bb', labelPrefix: 'BB' },
    'actuator.led.5mm': { idPrefix: 'led', labelPrefix: 'D' },
    'actuator.rgb_led.common_cathode': { idPrefix: 'rgb', labelPrefix: 'D' },
    'passive.resistor.through_hole': { idPrefix: 'res', labelPrefix: 'R' },
    'passive.pushbutton.tactile': { idPrefix: 'btn', labelPrefix: 'SW' },
    'passive.potentiometer.10k': { idPrefix: 'pot', labelPrefix: 'RV' },
    'actuators.servo.sg90': { idPrefix: 'servo', labelPrefix: 'M' },
    'actuator.buzzer.piezo': { idPrefix: 'buz', labelPrefix: 'BZ' },
    'sensors.ultrasonic.hc_sr04': { idPrefix: 'us', labelPrefix: 'U' },
  };

  const prefixes = prefixMap[compDef.id] ?? { idPrefix: 'comp', labelPrefix: 'C' };
  const existingIds = new Set(circuit.components.map((c) => c.instanceId));
  const existingLabels = new Set(circuit.components.map((c) => c.label));

  let idIndex = 1;
  while (existingIds.has(`${prefixes.idPrefix}-${idIndex}`)) {
    idIndex++;
  }
  const instanceId = `${prefixes.idPrefix}-${idIndex}`;

  let label = customLabel;
  if (!label) {
    let labelIndex = 1;
    while (existingLabels.has(`${prefixes.labelPrefix}${labelIndex}`)) {
      labelIndex++;
    }
    label = `${prefixes.labelPrefix}${labelIndex}`;
  }

  return { instanceId, label };
}

function inferSignalType(fromPin?: PinDefinition, toPin?: PinDefinition): SignalType {
  const types = new Set<string>([...(fromPin?.types ?? []), ...(toPin?.types ?? [])]);
  if (types.has('ground')) return 'ground';
  if (types.has('power_out') || types.has('power_in')) return 'power';
  if (types.has('pwm')) return 'pwm';
  if (types.has('analog')) return 'analog';
  if (types.has('uart_tx') || types.has('uart_rx')) return 'uart';
  if (types.has('i2c_sda') || types.has('i2c_scl')) return 'i2c';
  if (types.has('spi_mosi') || types.has('spi_miso') || types.has('spi_sck') || types.has('spi_ss')) {
    return 'spi';
  }
  if (types.has('digital')) return 'digital';
  return 'passive';
}

function defaultWireColor(signalType: SignalType): string {
  switch (signalType) {
    case 'ground':
      return '#111827';
    case 'power':
      return '#ef4444';
    case 'pwm':
      return '#f59e0b';
    case 'analog':
      return '#10b981';
    case 'i2c':
      return '#8b5cf6';
    case 'spi':
      return '#ec4899';
    case 'uart':
      return '#06b6d4';
    case 'digital':
      return '#3b82f6';
    case 'passive':
    default:
      return '#f97316';
  }
}

function mcuPinToArduinoExpr(pinId: string): string {
  const digitalMatch = /^D(\d+)$/i.exec(pinId);
  if (digitalMatch) {
    return digitalMatch[1];
  }
  if (/^A\d+$/i.test(pinId)) {
    return pinId.toUpperCase();
  }
  return pinId;
}

function isMcuSignalPin(pinDef?: PinDefinition): boolean {
  if (!pinDef) return false;
  return (
    pinDef.types.includes('digital') ||
    pinDef.types.includes('pwm') ||
    pinDef.types.includes('analog')
  );
}

function discoverPinAssignments(
  circuit: CircuitDocument,
  netlist: NetlistResult
): DiscoveredPinAssignment[] {
  const netById = new Map(netlist.nets.map((net) => [net.netId, net]));
  const compById = new Map(circuit.components.map((comp) => [comp.instanceId, comp]));
  const assignments: DiscoveredPinAssignment[] = [];

  const findMcuForPin = (
    instanceId: string,
    pinId: string
  ): { mcuInstanceId: string; mcuPinId: string; viaResistor?: string } | null => {
    const startNetId = netlist.pinToNetId.get(`${instanceId}::${pinId}`);
    if (!startNetId) return null;
    const startNet = netById.get(startNetId);
    if (!startNet) return null;

    // 1. Direct MCU signal connection
    const directMcu = startNet.nodes.find(
      (n) => n.componentId.startsWith('mcu.') && isMcuSignalPin(n.pinDef)
    );
    if (directMcu) {
      return { mcuInstanceId: directMcu.instanceId, mcuPinId: directMcu.pinId };
    }

    // 2. Through a series resistor (e.g. MCU D13 -> R1 -> LED ANODE)
    for (const node of startNet.nodes) {
      if (node.componentId !== 'passive.resistor.through_hole') continue;
      const otherPin = node.pinId === 'A' ? 'B' : 'A';
      const otherNetId = netlist.pinToNetId.get(`${node.instanceId}::${otherPin}`);
      if (!otherNetId || otherNetId === startNetId) continue;
      const otherNet = netById.get(otherNetId);
      if (!otherNet) continue;

      const mcuViaRes = otherNet.nodes.find(
        (n) => n.componentId.startsWith('mcu.') && isMcuSignalPin(n.pinDef)
      );
      if (mcuViaRes) {
        const resComp = compById.get(node.instanceId);
        return {
          mcuInstanceId: mcuViaRes.instanceId,
          mcuPinId: mcuViaRes.pinId,
          viaResistor: resComp?.label ?? node.instanceId,
        };
      }
    }

    return null;
  };

  const inspectTargets: Array<{ componentId: string; pins: string[] }> = [
    { componentId: 'actuator.led.5mm', pins: ['ANODE'] },
    { componentId: 'actuator.rgb_led.common_cathode', pins: ['R', 'G', 'B'] },
    { componentId: 'passive.pushbutton.tactile', pins: ['1A', '2A'] },
    { componentId: 'passive.potentiometer.10k', pins: ['WIPER'] },
    { componentId: 'actuators.servo.sg90', pins: ['SIG'] },
    { componentId: 'actuator.buzzer.piezo', pins: ['POS'] },
    { componentId: 'sensors.ultrasonic.hc_sr04', pins: ['TRIG', 'ECHO'] },
  ];

  for (const comp of circuit.components) {
    const spec = inspectTargets.find((t) => t.componentId === comp.componentId);
    if (!spec) continue;
    for (const pinId of spec.pins) {
      const mcuLink = findMcuForPin(comp.instanceId, pinId);
      if (!mcuLink) continue;
      // Avoid duplicate entries for paired pushbutton legs pointing to the same MCU pin
      const duplicate = assignments.some(
        (a) =>
          a.componentInstanceId === comp.instanceId &&
          a.mcuInstanceId === mcuLink.mcuInstanceId &&
          a.mcuPinId === mcuLink.mcuPinId
      );
      if (duplicate) continue;

      assignments.push({
        componentInstanceId: comp.instanceId,
        componentLabel: comp.label,
        componentId: comp.componentId,
        componentPinId: pinId,
        mcuInstanceId: mcuLink.mcuInstanceId,
        mcuPinId: mcuLink.mcuPinId,
        arduinoPinExpr: mcuPinToArduinoExpr(mcuLink.mcuPinId),
        ...(mcuLink.viaResistor ? { viaResistor: mcuLink.viaResistor } : {}),
      });
    }
  }

  return assignments;
}

function sanitizeIdentifier(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

function generateBoardAwareFirmware(
  project: ProjectDocument,
  goal: string,
  assignments: DiscoveredPinAssignment[]
): string {
  const hasServo = assignments.some((a) => a.componentId === 'actuators.servo.sg90');
  const leds = assignments.filter((a) => a.componentId === 'actuator.led.5mm');
  const rgbPins = assignments.filter((a) => a.componentId === 'actuator.rgb_led.common_cathode');
  const buttons = assignments.filter((a) => a.componentId === 'passive.pushbutton.tactile');
  const pots = assignments.filter((a) => a.componentId === 'passive.potentiometer.10k');
  const servos = assignments.filter((a) => a.componentId === 'actuators.servo.sg90');
  const buzzers = assignments.filter((a) => a.componentId === 'actuator.buzzer.piezo');
  const ultrasonics = assignments.filter((a) => a.componentId === 'sensors.ultrasonic.hc_sr04');

  const lines: string[] = [
    `// Generated proposal for "${project.name}"`,
    `// Goal: ${goal.replace(/\r?\n/g, ' ')}`,
    `// Board: ${project.board.componentId} (${project.board.fqbn}, ${project.board.mcu} @ ${project.board.clockHz / 1_000_000} MHz, ${project.board.logicVoltage}V)`,
    '#include <Arduino.h>',
  ];

  if (hasServo) {
    lines.push('#include <Servo.h>');
  }
  lines.push('');

  if (assignments.length === 0) {
    lines.push('// No peripheral signal pins wired in circuit.json yet; defaulting to LED_BUILTIN.');
    lines.push('constexpr uint8_t PIN_STATUS_LED = LED_BUILTIN;');
  } else {
    lines.push('// Pin assignments derived directly from canonical circuit.json');
    for (const a of assignments) {
      const constName = `PIN_${sanitizeIdentifier(a.componentLabel)}_${sanitizeIdentifier(a.componentPinId)}`;
      const viaNote = a.viaResistor ? ` (via ${a.viaResistor})` : '';
      lines.push(
        `constexpr uint8_t ${constName} = ${a.arduinoPinExpr}; // ${a.mcuPinId} -> ${a.componentLabel}.${a.componentPinId}${viaNote}`
      );
    }
  }

  if (servos.length > 0) {
    lines.push('');
    servos.forEach((s) => {
      lines.push(`Servo servo_${sanitizeIdentifier(s.componentLabel).toLowerCase()};`);
    });
  }

  lines.push('');
  lines.push('void setup() {');
  lines.push(`  Serial.begin(${project.simulation.serialBaudRate});`);

  if (assignments.length === 0) {
    lines.push('  pinMode(PIN_STATUS_LED, OUTPUT);');
  } else {
    for (const a of leds) {
      lines.push(
        `  pinMode(PIN_${sanitizeIdentifier(a.componentLabel)}_${sanitizeIdentifier(a.componentPinId)}, OUTPUT);`
      );
    }
    for (const a of rgbPins) {
      lines.push(
        `  pinMode(PIN_${sanitizeIdentifier(a.componentLabel)}_${sanitizeIdentifier(a.componentPinId)}, OUTPUT);`
      );
    }
    for (const a of buttons) {
      lines.push(
        `  pinMode(PIN_${sanitizeIdentifier(a.componentLabel)}_${sanitizeIdentifier(a.componentPinId)}, INPUT_PULLUP);`
      );
    }
    for (const a of pots) {
      lines.push(
        `  pinMode(PIN_${sanitizeIdentifier(a.componentLabel)}_${sanitizeIdentifier(a.componentPinId)}, INPUT);`
      );
    }
    for (const a of buzzers) {
      lines.push(
        `  pinMode(PIN_${sanitizeIdentifier(a.componentLabel)}_${sanitizeIdentifier(a.componentPinId)}, OUTPUT);`
      );
    }
    for (const a of servos) {
      const varName = `servo_${sanitizeIdentifier(a.componentLabel).toLowerCase()}`;
      const pinConst = `PIN_${sanitizeIdentifier(a.componentLabel)}_${sanitizeIdentifier(a.componentPinId)}`;
      lines.push(`  ${varName}.attach(${pinConst});`);
    }
    for (const a of ultrasonics) {
      const pinConst = `PIN_${sanitizeIdentifier(a.componentLabel)}_${sanitizeIdentifier(a.componentPinId)}`;
      const mode = a.componentPinId === 'TRIG' ? 'OUTPUT' : 'INPUT';
      lines.push(`  pinMode(${pinConst}, ${mode});`);
    }
  }

  lines.push(`  Serial.println(F("Firmware initialized for ${project.board.fqbn}"));`);
  lines.push('}');
  lines.push('');
  lines.push('void loop() {');

  if (assignments.length === 0) {
    lines.push('  digitalWrite(PIN_STATUS_LED, HIGH);');
    lines.push('  delay(500);');
    lines.push('  digitalWrite(PIN_STATUS_LED, LOW);');
    lines.push('  delay(500);');
  } else {
    if (pots.length > 0) {
      const potConst = `PIN_${sanitizeIdentifier(pots[0].componentLabel)}_${sanitizeIdentifier(pots[0].componentPinId)}`;
      lines.push(`  const int analogValue = analogRead(${potConst});`);
      lines.push('  Serial.print(F("ADC="));');
      lines.push('  Serial.println(analogValue);');
    }

    if (buttons.length > 0) {
      const btnConst = `PIN_${sanitizeIdentifier(buttons[0].componentLabel)}_${sanitizeIdentifier(buttons[0].componentPinId)}`;
      lines.push(`  const bool buttonPressed = (digitalRead(${btnConst}) == LOW);`);
      lines.push('  Serial.print(F("BTN="));');
      lines.push('  Serial.println(buttonPressed ? 1 : 0);');
    }

    if (ultrasonics.length >= 2) {
      const trig = ultrasonics.find((u) => u.componentPinId === 'TRIG');
      const echo = ultrasonics.find((u) => u.componentPinId === 'ECHO');
      if (trig && echo) {
        const trigConst = `PIN_${sanitizeIdentifier(trig.componentLabel)}_TRIG`;
        const echoConst = `PIN_${sanitizeIdentifier(echo.componentLabel)}_ECHO`;
        lines.push(`  digitalWrite(${trigConst}, LOW);`);
        lines.push('  delayMicroseconds(2);');
        lines.push(`  digitalWrite(${trigConst}, HIGH);`);
        lines.push('  delayMicroseconds(10);');
        lines.push(`  digitalWrite(${trigConst}, LOW);`);
        lines.push(`  const unsigned long durationUs = pulseIn(${echoConst}, HIGH, 30000UL);`);
        lines.push('  const unsigned long distanceCm = durationUs / 58UL;');
        lines.push('  Serial.print(F("DIST_CM="));');
        lines.push('  Serial.println(distanceCm);');
      }
    }

    if (servos.length > 0) {
      const varName = `servo_${sanitizeIdentifier(servos[0].componentLabel).toLowerCase()}`;
      if (pots.length > 0) {
        lines.push(`  ${varName}.write(map(analogValue, 0, 1023, 0, 180));`);
      } else {
        lines.push(`  ${varName}.write(90);`);
      }
    }

    if (leds.length > 0) {
      const ledConsts = leds.map(
        (l) => `PIN_${sanitizeIdentifier(l.componentLabel)}_${sanitizeIdentifier(l.componentPinId)}`
      );
      if (buttons.length > 0) {
        for (const c of ledConsts) {
          lines.push(`  digitalWrite(${c}, buttonPressed ? HIGH : LOW);`);
        }
        lines.push('  delay(50);');
      } else {
        for (const c of ledConsts) {
          lines.push(`  digitalWrite(${c}, HIGH);`);
        }
        lines.push('  delay(500);');
        for (const c of ledConsts) {
          lines.push(`  digitalWrite(${c}, LOW);`);
        }
        lines.push('  delay(500);');
      }
    } else if (rgbPins.length > 0) {
      for (const c of rgbPins) {
        const pinConst = `PIN_${sanitizeIdentifier(c.componentLabel)}_${sanitizeIdentifier(c.componentPinId)}`;
        lines.push(`  digitalWrite(${pinConst}, HIGH);`);
        lines.push('  delay(250);');
        lines.push(`  digitalWrite(${pinConst}, LOW);`);
      }
    } else if (buzzers.length > 0) {
      const buzConst = `PIN_${sanitizeIdentifier(buzzers[0].componentLabel)}_${sanitizeIdentifier(buzzers[0].componentPinId)}`;
      lines.push(`  tone(${buzConst}, 440, 200);`);
      lines.push('  delay(1000);');
    } else {
      lines.push('  delay(250);');
    }
  }

  lines.push('}');
  lines.push('');

  return lines.join('\n');
}

function buildUnifiedDiff(filePath: string, before: string, after: string): string {
  const beforeLines = before.length === 0 ? [] : before.replace(/\r\n/g, '\n').split('\n');
  const afterLines = after.length === 0 ? [] : after.replace(/\r\n/g, '\n').split('\n');

  // Remove trailing empty element introduced by trailing newline split for clean line counts
  if (beforeLines.length > 0 && beforeLines[beforeLines.length - 1] === '') beforeLines.pop();
  if (afterLines.length > 0 && afterLines[afterLines.length - 1] === '') afterLines.pop();

  if (before === after) {
    return `--- a/${filePath}\n+++ b/${filePath}\n@@ -0,0 +0,0 @@\n (no changes)\n`;
  }

  // Compute LCS-based line diff for concise, readable hunks
  const m = beforeLines.length;
  const n = afterLines.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (beforeLines[i] === afterLines[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const diffBody: string[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (beforeLines[i] === afterLines[j]) {
      diffBody.push(` ${beforeLines[i]}`);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      diffBody.push(`-${beforeLines[i]}`);
      i++;
    } else {
      diffBody.push(`+${afterLines[j]}`);
      j++;
    }
  }
  while (i < m) {
    diffBody.push(`-${beforeLines[i++]}`);
  }
  while (j < n) {
    diffBody.push(`+${afterLines[j++]}`);
  }

  return [
    `--- a/${filePath}`,
    `+++ b/${filePath}`,
    `@@ -1,${m} +1,${n} @@`,
    ...diffBody,
    '',
  ].join('\n');
}

/**
 * Creates all 7 Phase 7A Studio MCP tool handlers with strict workspace confinement,
 * canonical schema/validator reuse, and dry-run / `--allow-write` mutation gating.
 *
 * SECURITY INVARIANT: Never exposes any shell or arbitrary process execution tool.
 */
export function createStudioMcpHandlers(options: StudioMcpOptions) {
  const workspaceRoot = canonicalizeWorkspaceRoot(options.workspaceRoot);
  const allowWrite = options.allowWrite === true;

  return {
    list_boards(rawInput: ListBoardsInput = {}) {
      const input = ListBoardsInputSchema.parse(rawInput);
      const filtered = input.filterCapability
        ? SUPPORTED_BOARD_PRESETS.filter((b) => b.capabilityStatus === input.filterCapability)
        : SUPPORTED_BOARD_PRESETS;

      const boards = filtered.map((preset) => {
        const def = MVP_COMPONENT_MAP.get(preset.componentId);
        return {
          ...preset,
          pinCount: def?.pins.length ?? 0,
          pins: def
            ? def.pins.map((p) => ({
                pinId: p.pinId,
                label: p.label,
                types: p.types,
                nominalVoltage: p.nominalVoltage,
              }))
            : [],
        };
      });

      return {
        count: boards.length,
        boards,
      };
    },

    search_components(rawInput: SearchComponentsInput = {}) {
      const input = SearchComponentsInputSchema.parse(rawInput);
      const q = input.query?.toLowerCase();

      const matches = MVP_COMPONENT_CATALOG.filter((comp) => {
        if (input.category && comp.category !== input.category) return false;
        if (input.capability && comp.capabilityStatus !== input.capability) return false;
        if (q) {
          const haystack = [
            comp.id,
            comp.name,
            comp.category,
            comp.description,
            comp.modelNumber ?? '',
            comp.manufacturer ?? '',
            comp.documentation,
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      });

      const components = matches.map((comp) => ({
        id: comp.id,
        name: comp.name,
        category: comp.category,
        description: comp.description,
        capabilityStatus: comp.capabilityStatus,
        supportedEngines: comp.supportedEngines,
        electrical: comp.electrical,
        defaultProperties: comp.defaultProperties,
        pins: comp.pins.map((p) => ({
          pinId: p.pinId,
          label: p.label,
          types: p.types,
          nominalVoltage: p.nominalVoltage,
          maxVoltage: p.maxVoltage,
        })),
        documentation: comp.documentation,
      }));

      return {
        count: components.length,
        components,
      };
    },

    validate_circuit(rawInput: ValidateCircuitInput) {
      const input = ValidateCircuitInputSchema.parse(rawInput);
      const { circuit } = loadCircuit(workspaceRoot, input.projectPath);
      const { summary, netlist } = summarizeValidation(circuit);

      return {
        projectPath: normalizePosixRelative(input.projectPath),
        valid: summary.valid,
        errorCount: summary.errorCount,
        warningCount: summary.warningCount,
        infoCount: summary.infoCount,
        netCount: summary.netCount,
        issues: summary.issues,
        nets: netlist.nets.map((net) => ({
          netId: net.netId,
          nominalVoltage: net.nominalVoltage,
          hasGround: net.hasGround,
          hasGpioDriver: net.hasGpioDriver,
          nodes: net.nodes.map((n) => ({
            instanceId: n.instanceId,
            label: n.label,
            pinId: n.pinId,
          })),
        })),
      };
    },

    create_project(rawInput: CreateProjectInput) {
      const input = CreateProjectInputSchema.parse(rawInput);
      const preset = SUPPORTED_BOARD_PRESETS.find((b) => b.componentId === input.boardComponentId);
      if (!preset) {
        const supported = SUPPORTED_BOARD_PRESETS.map((b) => b.componentId).join(', ');
        throw new Error(
          `Unknown boardComponentId "${input.boardComponentId}". Supported boards: ${supported}.`
        );
      }

      const relProjectPath = slugifyProjectName(input.name);
      // Verify project directory path is strictly inside workspace
      resolveSafeWorkspacePath(workspaceRoot, relProjectPath);

      const now = new Date().toISOString();
      const isSimulatable =
        preset.capabilityStatus === 'SIMULATABLE' ||
        preset.capabilityStatus === 'PARTIALLY_SIMULATABLE';

      const project: ProjectDocument = parseProjectDocument({
        schemaVersion: '1.0.0',
        projectId: randomUUID(),
        name: input.name,
        description: input.description ?? '',
        createdAt: now,
        updatedAt: now,
        appVersion: '0.1.0',
        board: {
          componentId: preset.componentId,
          fqbn: preset.fqbn,
          architecture: preset.architecture,
          mcu: preset.mcu,
          clockHz: preset.clockHz,
          logicVoltage: preset.logicVoltage,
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
          defaultMode: isSimulatable ? 'firmware' : 'visual',
          preferredEngine: preset.preferredEngine,
          capabilities: {
            firmwareExecution: isSimulatable,
            gpio: isSimulatable,
            uartSerial: isSimulatable,
            pwm: isSimulatable,
            adc: isSimulatable,
            analogSpice: false,
          },
          serialBaudRate: 9600,
          configFile: 'simulation/configuration.json',
        },
        circuitFile: 'circuit.json',
        tags: [preset.architecture, preset.mcu],
      });

      const circuit: CircuitDocument = parseCircuitDocument(
        createInitialCircuitDocument(preset.componentId)
      );

      const plannedFiles = [
        {
          path: joinProjectRelative(relProjectPath, 'project.json'),
          content: `${JSON.stringify(project, null, 2)}\n`,
        },
        {
          path: joinProjectRelative(relProjectPath, 'circuit.json'),
          content: `${JSON.stringify(circuit, null, 2)}\n`,
        },
        {
          path: joinProjectRelative(relProjectPath, 'firmware/src/main.cpp'),
          content: buildStarterFirmware(project.name, preset),
        },
        {
          path: joinProjectRelative(relProjectPath, 'simulation/configuration.json'),
          content: buildSimulationConfig(preset),
        },
      ];

      // Defaults to dryRun: true unless allowWrite === true && dryRun === false
      const shouldWrite = allowWrite && input.dryRun === false;
      const writeBlockedReason =
        !allowWrite && input.dryRun === false
          ? 'Server is running in read-only mode (restart with --allow-write to apply mutations).'
          : undefined;

      if (shouldWrite) {
        const projectJsonAbs = resolveSafeWorkspacePath(
          workspaceRoot,
          joinProjectRelative(relProjectPath, 'project.json')
        );
        if (fs.existsSync(projectJsonAbs)) {
          throw new Error(`Project already exists at "${relProjectPath}".`);
        }

        for (const file of plannedFiles) {
          writeSafeWorkspaceFileUtf8(workspaceRoot, file.path, file.content);
        }
      }

      return {
        dryRun: !shouldWrite,
        applied: shouldWrite,
        writeAllowed: allowWrite,
        ...(writeBlockedReason ? { writeBlockedReason } : {}),
        projectPath: relProjectPath,
        project,
        circuit,
        files: plannedFiles,
      };
    },

    add_component(rawInput: AddComponentInput) {
      const input = AddComponentInputSchema.parse(rawInput);
      const compDef = MVP_COMPONENT_MAP.get(input.componentId);
      if (!compDef) {
        const available = MVP_COMPONENT_CATALOG.map((c) => c.id).join(', ');
        throw new Error(
          `Unknown componentId "${input.componentId}". Available components: ${available}.`
        );
      }

      const { circuitRelPath, circuit } = loadCircuit(workspaceRoot, input.projectPath);
      const { instanceId, label } = nextComponentIdentifiers(circuit, compDef, input.label);
      const idx = circuit.components.length;

      const addedComponent: CircuitComponentInstance = {
        instanceId,
        componentId: compDef.id,
        label,
        transform3d: {
          position: input.position3d ?? [80 + (idx - 1) * 28, 10, 0],
          rotation: [0, 0, 0],
        },
        position2d: {
          x: 160 + idx * 180,
          y: 180,
        },
        properties: {
          ...compDef.defaultProperties,
          ...(input.properties ?? {}),
        },
        locked: false,
      };

      const updatedCircuit = parseCircuitDocument({
        ...circuit,
        components: [...circuit.components, addedComponent],
      });

      const { summary } = summarizeValidation(updatedCircuit);
      const shouldWrite = allowWrite && input.dryRun === false;
      const writeBlockedReason =
        !allowWrite && input.dryRun === false
          ? 'Server is running in read-only mode (restart with --allow-write to apply mutations).'
          : undefined;

      if (shouldWrite) {
        writeSafeWorkspaceFileUtf8(
          workspaceRoot,
          circuitRelPath,
          `${JSON.stringify(updatedCircuit, null, 2)}\n`
        );
      }

      return {
        dryRun: !shouldWrite,
        applied: shouldWrite,
        writeAllowed: allowWrite,
        ...(writeBlockedReason ? { writeBlockedReason } : {}),
        projectPath: normalizePosixRelative(input.projectPath),
        addedComponent,
        componentCount: updatedCircuit.components.length,
        validation: summary,
      };
    },

    connect_pins(rawInput: ConnectPinsInput) {
      const input = ConnectPinsInputSchema.parse(rawInput);
      const { circuitRelPath, circuit } = loadCircuit(workspaceRoot, input.projectPath);

      const fromInst = circuit.components.find((c) => c.instanceId === input.from.instanceId);
      if (!fromInst) {
        throw new Error(`Source component instance "${input.from.instanceId}" does not exist.`);
      }
      const toInst = circuit.components.find((c) => c.instanceId === input.to.instanceId);
      if (!toInst) {
        throw new Error(`Target component instance "${input.to.instanceId}" does not exist.`);
      }

      const fromDef = MVP_COMPONENT_MAP.get(fromInst.componentId);
      const toDef = MVP_COMPONENT_MAP.get(toInst.componentId);

      const fromPin = fromDef?.pins.find((p) => p.pinId === input.from.pinId);
      if (fromDef && !fromPin) {
        const validPins = fromDef.pins.map((p) => p.pinId).join(', ');
        throw new Error(
          `Pin "${input.from.pinId}" does not exist on ${fromInst.label} (${fromDef.name}). Valid pins: ${validPins}.`
        );
      }

      const toPin = toDef?.pins.find((p) => p.pinId === input.to.pinId);
      if (toDef && !toPin) {
        const validPins = toDef.pins.map((p) => p.pinId).join(', ');
        throw new Error(
          `Pin "${input.to.pinId}" does not exist on ${toInst.label} (${toDef.name}). Valid pins: ${validPins}.`
        );
      }

      const existingWireIds = new Set(circuit.connections.map((c) => c.connectionId));
      let wireIndex = circuit.connections.length + 1;
      while (existingWireIds.has(`wire-${wireIndex}`)) {
        wireIndex++;
      }

      const signalType = inferSignalType(fromPin, toPin);
      const addedConnection: CircuitConnection = {
        connectionId: `wire-${wireIndex}`,
        from: input.from,
        to: input.to,
        color: input.color ?? defaultWireColor(signalType),
        waypoints3d: [],
        signalType,
      };

      const updatedCircuit = parseCircuitDocument({
        ...circuit,
        connections: [...circuit.connections, addedConnection],
      });

      // Immediately run canonical circuit validator on updated circuit
      const { summary } = summarizeValidation(updatedCircuit);
      const shouldWrite = allowWrite && input.dryRun === false;
      const writeBlockedReason =
        !allowWrite && input.dryRun === false
          ? 'Server is running in read-only mode (restart with --allow-write to apply mutations).'
          : undefined;

      if (shouldWrite) {
        writeSafeWorkspaceFileUtf8(
          workspaceRoot,
          circuitRelPath,
          `${JSON.stringify(updatedCircuit, null, 2)}\n`
        );
      }

      return {
        dryRun: !shouldWrite,
        applied: shouldWrite,
        writeAllowed: allowWrite,
        ...(writeBlockedReason ? { writeBlockedReason } : {}),
        projectPath: normalizePosixRelative(input.projectPath),
        addedConnection,
        connectionCount: updatedCircuit.connections.length,
        validation: summary,
      };
    },

    generate_code(rawInput: GenerateCodeInput) {
      const input = GenerateCodeInputSchema.parse(rawInput);
      const projectAbsDir = resolveSafeWorkspacePath(workspaceRoot, input.projectPath);
      const { project } = loadProjectIfPresent(workspaceRoot, input.projectPath);
      if (!project) {
        throw new Error(`Project metadata not found at "${joinProjectRelative(input.projectPath, 'project.json')}".`);
      }

      const { circuit } = loadCircuit(workspaceRoot, input.projectPath);
      const targetRelativeInProject = input.targetFile ?? project.firmware.entryFile;

      // Confine targetFile strictly inside the project directory AND workspace root
      const safeTargetAbs = resolveSafeWorkspacePath(projectAbsDir, targetRelativeInProject);
      const normalizedTargetInProject = normalizePosixRelative(targetRelativeInProject);
      const workspaceRelativeTarget = joinProjectRelative(
        input.projectPath,
        normalizedTargetInProject
      );
      resolveSafeWorkspacePath(workspaceRoot, workspaceRelativeTarget);

      const existingCode = fs.existsSync(safeTargetAbs)
        ? fs.readFileSync(safeTargetAbs, 'utf8')
        : '';

      const { summary, netlist } = summarizeValidation(circuit);
      const pinAssignments = discoverPinAssignments(circuit, netlist);
      const proposedCode = generateBoardAwareFirmware(project, input.goal, pinAssignments);
      const diff = buildUnifiedDiff(normalizedTargetInProject, existingCode, proposedCode);

      // Proposal-only by default: never overwrites unless allowWrite === true && apply === true
      const applyRequested = input.apply === true;
      const applied = allowWrite && applyRequested;
      const writeBlockedReason =
        !allowWrite && applyRequested
          ? 'Server is running in read-only mode (restart with --allow-write to apply code changes).'
          : undefined;

      if (applied) {
        writeSafeWorkspaceFileUtf8(workspaceRoot, workspaceRelativeTarget, proposedCode);
      }

      return {
        applied,
        applyRequested,
        requiresApproval: !applied,
        writeAllowed: allowWrite,
        ...(writeBlockedReason ? { writeBlockedReason } : {}),
        projectPath: normalizePosixRelative(input.projectPath),
        targetFile: normalizedTargetInProject,
        board: project.board,
        goal: input.goal,
        pinAssignments,
        proposedCode,
        diff,
        validation: summary,
      };
    },
  };
}
