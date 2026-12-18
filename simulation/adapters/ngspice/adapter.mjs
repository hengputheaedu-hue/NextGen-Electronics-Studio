/**
 * ngspice Analog SPICE Engine Adapter (Modified BSD License) + Pure-JS MNA DC Resistive Solver.
 *
 * Consumes the canonical `CircuitDocument` and `ComponentDefinition[]` directly:
 * - `generateSpiceNetlist(circuit, defs)` builds a standard SPICE deck (`.op`, `.end`).
 * - `solveDcResistiveNetwork(circuit, defs, options)` executes genuine Modified Nodal Analysis
 *   (MNA) with Gaussian elimination and partial pivoting for instant DC resistive/divider solving.
 * - `NgspiceAdapter.start()` invokes external `ngspice` (`shell: false`) when installed,
 *   or throws `EXTERNAL_BINARY_MISSING` honestly when absent.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createExternalBinaryMissingError,
  detectExternalBinary,
  sanitizeArgString,
} from '../../core/src/binaryDetect.mjs';

export const NGSPICE_CAPABILITIES = Object.freeze({
  engineId: 'ngspice',
  displayName: 'ngspice Analog SPICE & MNA DC Solver',
  license: 'BSD-3-Clause (Modified BSD)',
  supportedTargets: Object.freeze([
    'analog.spice',
    'passive.resistor.through_hole',
    'passive.potentiometer.10k',
    'actuator.led.5mm',
    'actuator.rgb_led.common_cathode',
  ]),
  supportsFirmwareExecution: false,
  supportsGpio: false,
  supportsPwm: false,
  supportsAdc: false,
  supportsUart: false,
  supportsI2c: false,
  supportsSpi: false,
  supportsAnalogSpice: true,
  requiresExternalBinary: true,
});

const DEFAULT_GROUND_PIN_IDS = new Set(['GND', 'GND_TOP', 'GND_1', 'GND_2', 'NEG']);
const DEFAULT_POWER_PIN_VOLTAGES = new Map([
  ['5V', 5.0],
  ['3V3', 3.3],
]);
const BREADBOARD_RAIL_PREFIXES = [
  'RAIL_TOP_POS_',
  'RAIL_TOP_NEG_',
  'RAIL_BOT_POS_',
  'RAIL_BOT_NEG_',
];

function pinKey(instanceId, pinId) {
  return `${instanceId}::${pinId}`;
}

function sanitizeSpiceIdentifier(raw, fallback = 'X') {
  const cleaned = String(raw ?? fallback).replace(/[^a-zA-Z0-9_]/g, '_');
  return cleaned.length > 0 ? cleaned : fallback;
}

function roundTo(value, decimals = 6) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Extracts canonical electrical nets and SPICE node names from a `CircuitDocument`.
 *
 * @param {any} circuit
 * @param {any[]} [defs]
 */
function extractCircuitNets(circuit, defs = []) {
  const components = Array.isArray(circuit?.components) ? circuit.components : [];
  const connections = Array.isArray(circuit?.connections) ? circuit.connections : [];

  const defsMap = new Map();
  if (Array.isArray(defs)) {
    for (const def of defs) {
      if (def && typeof def.id === 'string') {
        defsMap.set(def.id, def);
      }
    }
  }

  const compsById = new Map();
  for (const comp of components) {
    if (comp && typeof comp.instanceId === 'string') {
      compsById.set(comp.instanceId, comp);
    }
  }

  const parent = new Map();
  const pinRecords = new Map();

  const ensurePin = (instanceId, pinId, comp, pinDef) => {
    const key = pinKey(instanceId, pinId);
    if (!parent.has(key)) {
      parent.set(key, key);
      pinRecords.set(key, {
        key,
        instanceId,
        pinId,
        componentId: comp?.componentId ?? '',
        label: comp?.label ?? instanceId,
        pinDef: pinDef ?? null,
      });
    }
    return key;
  };

  const find = (x) => {
    let root = x;
    while (parent.get(root) !== root) {
      root = parent.get(root);
    }
    let curr = x;
    while (curr !== root) {
      const next = parent.get(curr);
      parent.set(curr, root);
      curr = next;
    }
    return root;
  };

  const union = (a, b) => {
    if (!parent.has(a) || !parent.has(b)) return;
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      parent.set(rb, ra);
    }
  };

  // Register component pins
  for (const comp of components) {
    if (!comp || typeof comp.instanceId !== 'string') continue;
    const def = defsMap.get(comp.componentId);
    const pinDefs = Array.isArray(def?.pins) ? def.pins : [];
    for (const p of pinDefs) {
      ensurePin(comp.instanceId, p.pinId, comp, p);
    }

    if (comp.componentId === 'passive.resistor.through_hole') {
      ensurePin(comp.instanceId, 'A', comp, null);
      ensurePin(comp.instanceId, 'B', comp, null);
    } else if (comp.componentId === 'passive.potentiometer.10k') {
      ensurePin(comp.instanceId, 'VCC', comp, null);
      ensurePin(comp.instanceId, 'WIPER', comp, null);
      ensurePin(comp.instanceId, 'GND', comp, null);
    } else if (comp.componentId === 'actuator.led.5mm') {
      ensurePin(comp.instanceId, 'ANODE', comp, null);
      ensurePin(comp.instanceId, 'CATHODE', comp, null);
    } else if (comp.componentId === 'actuator.rgb_led.common_cathode') {
      ensurePin(comp.instanceId, 'R', comp, null);
      ensurePin(comp.instanceId, 'CATHODE', comp, null);
      ensurePin(comp.instanceId, 'G', comp, null);
      ensurePin(comp.instanceId, 'B', comp, null);
    } else if (comp.componentId === 'passive.pushbutton.tactile') {
      for (const pid of ['1A', '1B', '2A', '2B']) {
        ensurePin(comp.instanceId, pid, comp, null);
      }
    } else if (comp.componentId === 'breadboard.full_830') {
      for (const prefix of BREADBOARD_RAIL_PREFIXES) {
        for (let tap = 1; tap <= 3; tap++) {
          ensurePin(comp.instanceId, `${prefix}${tap}`, comp, null);
        }
      }
    } else if (comp.componentId?.startsWith('mcu.')) {
      for (const pid of ['5V', '3V3', 'GND', 'GND_TOP', 'GND_1', 'GND_2']) {
        ensurePin(comp.instanceId, pid, comp, null);
      }
    }
  }

  // Register explicit connection pins
  for (const conn of connections) {
    if (!conn?.from || !conn?.to) continue;
    const fromComp = compsById.get(conn.from.instanceId);
    const toComp = compsById.get(conn.to.instanceId);
    const fromDef = fromComp ? defsMap.get(fromComp.componentId) : null;
    const toDef = toComp ? defsMap.get(toComp.componentId) : null;
    ensurePin(
      conn.from.instanceId,
      conn.from.pinId,
      fromComp,
      fromDef?.pins?.find((p) => p.pinId === conn.from.pinId) ?? null
    );
    ensurePin(
      conn.to.instanceId,
      conn.to.pinId,
      toComp,
      toDef?.pins?.find((p) => p.pinId === conn.to.pinId) ?? null
    );
  }

  // Internal breadboard rails and closed buttons
  for (const comp of components) {
    if (!comp || typeof comp.instanceId !== 'string') continue;
    if (comp.componentId === 'breadboard.full_830') {
      const compPins = [];
      for (const rec of pinRecords.values()) {
        if (rec.instanceId === comp.instanceId) compPins.push(rec.pinId);
      }
      for (const prefix of BREADBOARD_RAIL_PREFIXES) {
        const matching = compPins.filter((pid) => pid.startsWith(prefix));
        for (let i = 1; i < matching.length; i++) {
          union(pinKey(comp.instanceId, matching[0]), pinKey(comp.instanceId, matching[i]));
        }
      }
    } else if (comp.componentId === 'passive.pushbutton.tactile') {
      union(pinKey(comp.instanceId, '1A'), pinKey(comp.instanceId, '1B'));
      union(pinKey(comp.instanceId, '2A'), pinKey(comp.instanceId, '2B'));
      if (comp.properties?.pressed === true) {
        union(pinKey(comp.instanceId, '1A'), pinKey(comp.instanceId, '2A'));
      }
    }
  }

  // Union all ground pins belonging to the same MCU / power source so GND_1, GND_2, GND_TOP share node 0
  let canonicalGroundKey = null;
  const hasExplicitPowerOrMcu = components.some(
    (c) => c?.componentId?.startsWith('mcu.') || c?.componentId?.startsWith('power.')
  );
  for (const rec of pinRecords.values()) {
    const types = Array.isArray(rec.pinDef?.types) ? rec.pinDef.types : [];
    const isSourceComp =
      rec.componentId.startsWith('mcu.') || rec.componentId.startsWith('power.');
    const isGround = hasExplicitPowerOrMcu
      ? isSourceComp && (types.includes('ground') || DEFAULT_GROUND_PIN_IDS.has(rec.pinId))
      : types.includes('ground') || DEFAULT_GROUND_PIN_IDS.has(rec.pinId);
    if (isGround) {
      if (canonicalGroundKey === null) {
        canonicalGroundKey = rec.key;
      } else {
        union(canonicalGroundKey, rec.key);
      }
    }
  }

  // Apply explicit wires
  for (const conn of connections) {
    if (!conn?.from || !conn?.to) continue;
    union(
      pinKey(conn.from.instanceId, conn.from.pinId),
      pinKey(conn.to.instanceId, conn.to.pinId)
    );
  }

  // Assign deterministic SPICE node names ('0' for ground, 'N1', 'N2', ... for other nets)
  const groundRoot = canonicalGroundKey ? find(canonicalGroundKey) : null;
  const rootToNode = new Map();
  let nextNodeNum = 1;

  const pinToNode = new Map();
  const nodes = new Map();

  for (const [key, rec] of pinRecords.entries()) {
    const root = find(key);
    let nodeName = rootToNode.get(root);
    if (!nodeName) {
      if (groundRoot !== null && root === groundRoot) {
        nodeName = '0';
      } else {
        nodeName = `N${nextNodeNum++}`;
      }
      rootToNode.set(root, nodeName);
    }

    pinToNode.set(key, nodeName);
    if (!nodes.has(nodeName)) {
      nodes.set(nodeName, {
        nodeName,
        pins: [],
        fixedVoltage: null,
      });
    }
    const nodeObj = nodes.get(nodeName);
    nodeObj.pins.push(rec);

    const types = Array.isArray(rec.pinDef?.types) ? rec.pinDef.types : [];
    const isMcu = rec.componentId.startsWith('mcu.');
    if (types.includes('power_out') && typeof rec.pinDef?.nominalVoltage === 'number') {
      nodeObj.fixedVoltage = rec.pinDef.nominalVoltage;
    } else if (isMcu && DEFAULT_POWER_PIN_VOLTAGES.has(rec.pinId)) {
      nodeObj.fixedVoltage = DEFAULT_POWER_PIN_VOLTAGES.get(rec.pinId);
    }
  }

  return {
    components,
    defsMap,
    pinToNode,
    nodes,
  };
}

/**
 * Generates a standard SPICE netlist string from the canonical circuit model.
 *
 * @param {any} circuit Canonical CircuitDocument
 * @param {any[]} [defs] Canonical ComponentDefinition[]
 * @returns {string}
 */
export function generateSpiceNetlist(circuit, defs = []) {
  const { components, defsMap, pinToNode, nodes } = extractCircuitNets(circuit, defs);

  const lines = ['* NEXTGEN Electronics Studio — Generated SPICE Netlist'];
  let needsLedModel = false;
  let sourceIdx = 1;

  // 1. Emit fixed DC rail sources (e.g. MCU 5V / 3V3 rails referenced to ground 0)
  for (const nodeObj of nodes.values()) {
    if (nodeObj.nodeName !== '0' && typeof nodeObj.fixedVoltage === 'number') {
      lines.push(`VRAIL_${sourceIdx++} ${nodeObj.nodeName} 0 DC ${nodeObj.fixedVoltage}`);
    }
  }

  // 2. Emit explicit power.* voltage sources & passive/diode elements
  for (const comp of components) {
    if (!comp || typeof comp.instanceId !== 'string') continue;
    const def = defsMap.get(comp.componentId);
    const name = sanitizeSpiceIdentifier(comp.label ?? comp.instanceId, comp.instanceId);

    if (comp.componentId?.startsWith('power.')) {
      const posNode =
        pinToNode.get(pinKey(comp.instanceId, 'POS')) ??
        pinToNode.get(pinKey(comp.instanceId, 'VCC'));
      const negNode =
        pinToNode.get(pinKey(comp.instanceId, 'NEG')) ??
        pinToNode.get(pinKey(comp.instanceId, 'GND')) ??
        '0';
      const voltage = Number(
        comp.properties?.voltage ?? def?.defaultProperties?.voltage ?? def?.electrical?.operatingVoltage ?? 5.0
      );
      if (posNode && posNode !== negNode) {
        lines.push(`V_${name} ${posNode} ${negNode} DC ${voltage}`);
      }
      continue;
    }

    switch (comp.componentId) {
      case 'passive.resistor.through_hole': {
        const nA = pinToNode.get(pinKey(comp.instanceId, 'A'));
        const nB = pinToNode.get(pinKey(comp.instanceId, 'B'));
        const resistance = Math.max(
          1e-6,
          Number(
            comp.properties?.resistanceOhms ??
              def?.defaultProperties?.resistanceOhms ??
              def?.electrical?.defaultResistanceOhms ??
              220
          ) || 220
        );
        if (nA && nB) {
          lines.push(`R_${name} ${nA} ${nB} ${resistance}`);
        }
        break;
      }

      case 'passive.potentiometer.10k': {
        const nVcc = pinToNode.get(pinKey(comp.instanceId, 'VCC'));
        const nWiper = pinToNode.get(pinKey(comp.instanceId, 'WIPER'));
        const nGnd = pinToNode.get(pinKey(comp.instanceId, 'GND'));
        const totalR = Math.max(
          1,
          Number(
            comp.properties?.resistanceOhms ??
              def?.defaultProperties?.resistanceOhms ??
              10000
          ) || 10000
        );
        const rawPos = Number(comp.properties?.position ?? def?.defaultProperties?.position ?? 0.5);
        const pos = Math.min(1, Math.max(0, Number.isFinite(rawPos) ? rawPos : 0.5));
        const rTop = roundTo(Math.max(1e-3, totalR * (1 - pos)), 4);
        const rBot = roundTo(Math.max(1e-3, totalR * pos), 4);
        if (nVcc && nWiper) {
          lines.push(`R_${name}_TOP ${nVcc} ${nWiper} ${rTop}`);
        }
        if (nWiper && nGnd) {
          lines.push(`R_${name}_BOT ${nWiper} ${nGnd} ${rBot}`);
        }
        break;
      }

      case 'actuator.led.5mm': {
        const nAnode = pinToNode.get(pinKey(comp.instanceId, 'ANODE'));
        const nCathode = pinToNode.get(pinKey(comp.instanceId, 'CATHODE'));
        if (nAnode && nCathode) {
          lines.push(`D_${name} ${nAnode} ${nCathode} DLED_RED`);
          needsLedModel = true;
        }
        break;
      }

      case 'actuator.rgb_led.common_cathode': {
        const nCathode = pinToNode.get(pinKey(comp.instanceId, 'CATHODE'));
        const nR = pinToNode.get(pinKey(comp.instanceId, 'R'));
        const nG = pinToNode.get(pinKey(comp.instanceId, 'G'));
        const nB = pinToNode.get(pinKey(comp.instanceId, 'B'));
        if (nCathode) {
          if (nR) lines.push(`D_${name}_R ${nR} ${nCathode} DLED_RED`);
          if (nG) lines.push(`D_${name}_G ${nG} ${nCathode} DLED_GREEN`);
          if (nB) lines.push(`D_${name}_B ${nB} ${nCathode} DLED_BLUE`);
          needsLedModel = true;
        }
        break;
      }

      default:
        break;
    }
  }

  if (needsLedModel) {
    lines.push('.model DLED_RED D(IS=1e-18 N=2.0 RS=10)');
    lines.push('.model DLED_GREEN D(IS=1e-24 N=2.2 RS=12)');
    lines.push('.model DLED_BLUE D(IS=1e-26 N=2.3 RS=12)');
  }

  lines.push('.op');
  lines.push('.end');
  return `${lines.join('\n')}\n`;
}

/**
 * Solves a dense linear system A * x = b using Gaussian elimination with partial pivoting.
 *
 * @param {number[][]} A
 * @param {number[]} b
 * @returns {number[] | null}
 */
function solveLinearSystem(A, b) {
  const n = b.length;
  if (n === 0) return [];

  const M = A.map((row, idx) => [...row, b[idx]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r][col]);
      if (val > maxAbs) {
        maxAbs = val;
        pivotRow = r;
      }
    }

    if (maxAbs < 1e-18) {
      return null;
    }

    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / pivot;
      if (factor === 0) continue;
      M[r][col] = 0;
      for (let c = col + 1; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = M[r][n];
    for (let c = r + 1; c < n; c++) {
      sum -= M[r][c] * x[c];
    }
    x[r] = sum / M[r][r];
  }
  return x;
}

/**
 * Pure-JS Modified Nodal Analysis (MNA) DC resistive network solver.
 *
 * Solves arbitrary resistor networks, voltage dividers, Wheatstone bridges,
 * potentiometers, and DC rails directly from the canonical `CircuitDocument`.
 *
 * @param {any} circuit Canonical CircuitDocument
 * @param {any[]} [defs] Canonical ComponentDefinition[]
 * @param {{ gpioVoltages?: Record<string, number> }} [options]
 * @returns {{
 *   converged: boolean,
 *   groundNode: string,
 *   nodeVoltages: Record<string, number>,
 *   pinVoltages: Record<string, number>,
 *   branchCurrentsMa: Record<string, number>,
 *   netByPin: Record<string, string>,
 * }}
 */
export function solveDcResistiveNetwork(circuit, defs = [], options = {}) {
  const { components, defsMap, pinToNode, nodes } = extractCircuitNets(circuit, defs);

  // Index non-ground nodes: '0' -> -1, others -> 0..N-1
  const nonGroundNodes = [];
  const nodeIndex = new Map();
  nodeIndex.set('0', -1);

  for (const nodeName of nodes.keys()) {
    if (nodeName === '0') continue;
    nodeIndex.set(nodeName, nonGroundNodes.length);
    nonGroundNodes.push(nodeName);
  }

  // Collect linear resistors
  const resistors = [];
  for (const comp of components) {
    if (!comp || typeof comp.instanceId !== 'string') continue;
    const def = defsMap.get(comp.componentId);

    if (comp.componentId === 'passive.resistor.through_hole') {
      const nA = pinToNode.get(pinKey(comp.instanceId, 'A'));
      const nB = pinToNode.get(pinKey(comp.instanceId, 'B'));
      const rVal = Math.max(
        1e-6,
        Number(
          comp.properties?.resistanceOhms ??
            def?.defaultProperties?.resistanceOhms ??
            def?.electrical?.defaultResistanceOhms ??
            220
        ) || 220
      );
      if (nA && nB && nA !== nB) {
        resistors.push({ id: comp.instanceId, nodeA: nA, nodeB: nB, resistanceOhms: rVal });
      }
    } else if (comp.componentId === 'passive.potentiometer.10k') {
      const nVcc = pinToNode.get(pinKey(comp.instanceId, 'VCC'));
      const nWiper = pinToNode.get(pinKey(comp.instanceId, 'WIPER'));
      const nGnd = pinToNode.get(pinKey(comp.instanceId, 'GND'));
      const totalR = Math.max(
        1,
        Number(
          comp.properties?.resistanceOhms ?? def?.defaultProperties?.resistanceOhms ?? 10000
        ) || 10000
      );
      const rawPos = Number(comp.properties?.position ?? def?.defaultProperties?.position ?? 0.5);
      const pos = Math.min(1, Math.max(0, Number.isFinite(rawPos) ? rawPos : 0.5));
      const rTop = Math.max(1e-3, totalR * (1 - pos));
      const rBot = Math.max(1e-3, totalR * pos);
      if (nVcc && nWiper && nVcc !== nWiper) {
        resistors.push({
          id: `${comp.instanceId}:top`,
          nodeA: nVcc,
          nodeB: nWiper,
          resistanceOhms: rTop,
        });
      }
      if (nWiper && nGnd && nWiper !== nGnd) {
        resistors.push({
          id: `${comp.instanceId}:bot`,
          nodeA: nWiper,
          nodeB: nGnd,
          resistanceOhms: rBot,
        });
      }
    }
  }

  // Collect independent DC voltage sources (deduplicated per node pair)
  const voltageSources = [];
  const seenSourceKeys = new Set();

  const addVoltageSource = (id, posNode, negNode, voltage) => {
    if (!posNode || !negNode || posNode === negNode) return;
    const dedupKey = `${posNode}|${negNode}`;
    if (seenSourceKeys.has(dedupKey)) return;
    seenSourceKeys.add(dedupKey);
    voltageSources.push({ id, posNode, negNode, voltage });
  };

  for (const nodeObj of nodes.values()) {
    if (nodeObj.nodeName !== '0' && typeof nodeObj.fixedVoltage === 'number') {
      addVoltageSource(`VRAIL_${nodeObj.nodeName}`, nodeObj.nodeName, '0', nodeObj.fixedVoltage);
    }
  }

  for (const comp of components) {
    if (!comp?.componentId?.startsWith('power.')) continue;
    const def = defsMap.get(comp.componentId);
    const posNode =
      pinToNode.get(pinKey(comp.instanceId, 'POS')) ??
      pinToNode.get(pinKey(comp.instanceId, 'VCC'));
    const negNode =
      pinToNode.get(pinKey(comp.instanceId, 'NEG')) ??
      pinToNode.get(pinKey(comp.instanceId, 'GND')) ??
      '0';
    const voltage = Number(
      comp.properties?.voltage ?? def?.defaultProperties?.voltage ?? def?.electrical?.operatingVoltage ?? 5.0
    );
    addVoltageSource(`V_${comp.instanceId}`, posNode, negNode, voltage);
  }

  if (options?.gpioVoltages && typeof options.gpioVoltages === 'object') {
    for (const [keyOrPin, v] of Object.entries(options.gpioVoltages)) {
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      let targetNode = pinToNode.get(keyOrPin);
      if (!targetNode) {
        for (const comp of components) {
          if (comp?.componentId?.startsWith('mcu.')) {
            const candidate = pinToNode.get(pinKey(comp.instanceId, keyOrPin));
            if (candidate) {
              targetNode = candidate;
              break;
            }
          }
        }
      }
      if (targetNode && targetNode !== '0') {
        addVoltageSource(`VGPIO_${keyOrPin}`, targetNode, '0', v);
      }
    }
  }

  const N = nonGroundNodes.length;
  const M = voltageSources.length;
  const dim = N + M;

  const A = Array.from({ length: dim }, () => new Array(dim).fill(0));
  const b = new Array(dim).fill(0);

  // SPICE-standard GMIN shunt (1e-12 S) prevents singular matrices on floating unconnected nets
  const GMIN = 1e-12;
  for (let i = 0; i < N; i++) {
    A[i][i] += GMIN;
  }

  // Stamp resistors into conductance matrix G
  for (const res of resistors) {
    const i = nodeIndex.get(res.nodeA) ?? -1;
    const j = nodeIndex.get(res.nodeB) ?? -1;
    const g = 1 / res.resistanceOhms;
    if (i >= 0) A[i][i] += g;
    if (j >= 0) A[j][j] += g;
    if (i >= 0 && j >= 0) {
      A[i][j] -= g;
      A[j][i] -= g;
    }
  }

  // Stamp independent voltage sources into B, C, and RHS vector
  for (let k = 0; k < M; k++) {
    const vs = voltageSources[k];
    const row = N + k;
    const p = nodeIndex.get(vs.posNode) ?? -1;
    const n = nodeIndex.get(vs.negNode) ?? -1;
    if (p >= 0) {
      A[p][row] += 1;
      A[row][p] += 1;
    }
    if (n >= 0) {
      A[n][row] -= 1;
      A[row][n] -= 1;
    }
    b[row] = vs.voltage;
  }

  const solution = solveLinearSystem(A, b);
  const netByPin = Object.fromEntries(pinToNode.entries());

  if (solution === null) {
    return {
      converged: false,
      groundNode: '0',
      nodeVoltages: { '0': 0 },
      pinVoltages: {},
      branchCurrentsMa: {},
      netByPin,
    };
  }

  const nodeVoltages = { '0': 0 };
  for (let i = 0; i < N; i++) {
    nodeVoltages[nonGroundNodes[i]] = roundTo(solution[i], 6);
  }

  const pinVoltages = {};
  for (const [pKey, nodeName] of pinToNode.entries()) {
    pinVoltages[pKey] = nodeVoltages[nodeName] ?? 0;
  }

  const branchCurrentsMa = {};
  for (const res of resistors) {
    const vA = nodeVoltages[res.nodeA] ?? 0;
    const vB = nodeVoltages[res.nodeB] ?? 0;
    branchCurrentsMa[res.id] = roundTo(((vA - vB) / res.resistanceOhms) * 1000, 4);
  }

  return {
    converged: true,
    groundNode: '0',
    nodeVoltages,
    pinVoltages,
    branchCurrentsMa,
    netByPin,
  };
}

export class NgspiceAdapter {
  static capabilities = NGSPICE_CAPABILITIES;
  static generateSpiceNetlist = generateSpiceNetlist;
  static solveDcResistiveNetwork = solveDcResistiveNetwork;

  /**
   * @param {{ binaryPath?: string | null, searchPaths?: string[] | null }} [options]
   */
  constructor(options = {}) {
    this.binaryPath = options.binaryPath ?? null;
    this.searchPaths = options.searchPaths ?? null;
    this.netlist = '';
    this.tempNetlistPath = null;
    this.child = null;
    this.state = 'idle';
  }

  getCapabilities() {
    return NGSPICE_CAPABILITIES;
  }

  /**
   * Honestly detects whether external `ngspice` binary is installed on this host.
   */
  detectBinary() {
    return detectExternalBinary('ngspice', {
      binaryPath: this.binaryPath,
      searchPaths: this.searchPaths,
      versionArgs: ['--version'],
    });
  }

  generateSpiceNetlist(circuit, defs = []) {
    return generateSpiceNetlist(circuit, defs);
  }

  solveDcResistiveNetwork(circuit, defs = [], options = {}) {
    return solveDcResistiveNetwork(circuit, defs, options);
  }

  buildArgs(netlistPath) {
    const safeNetlist = sanitizeArgString(netlistPath, 'netlistPath');
    return ['-b', safeNetlist];
  }

  initialize(config) {
    if (!config || typeof config !== 'object') {
      throw new Error('NgspiceAdapter.initialize requires a configuration object.');
    }
    this.netlist =
      typeof config.netlist === 'string' && config.netlist.trim().length > 0
        ? config.netlist
        : this.generateSpiceNetlist(config.circuitJson ?? config.circuit, config.componentDefsJson ?? []);
    this.state = 'initialized';
    return {
      netlist: this.netlist,
      state: this.state,
    };
  }

  /**
   * Spawns external `ngspice -b <netlist>` batch process when installed;
   * throws EXTERNAL_BINARY_MISSING honestly when absent.
   */
  start() {
    const detection = this.detectBinary();
    if (!detection.available || !detection.path) {
      this.state = 'error';
      throw createExternalBinaryMissingError(
        NGSPICE_CAPABILITIES.engineId,
        'ngspice',
        'Install ngspice (Modified BSD, https://ngspice.sourceforge.io) and ensure `ngspice` is on PATH. Note: pure-JS DC resistive solving remains available offline via solveDcResistiveNetwork().'
      );
    }

    if (!this.netlist) {
      throw new Error('NgspiceAdapter must be initialized with a circuit or netlist before start().');
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nextgen-ngspice-'));
    this.tempNetlistPath = path.join(tmpDir, 'circuit.cir');
    fs.writeFileSync(this.tempNetlistPath, this.netlist, 'utf8');

    const args = this.buildArgs(this.tempNetlistPath);
    this.child = spawn(detection.path, args, {
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.state = 'running';

    this.child.once('exit', () => {
      this.child = null;
      if (this.state === 'running') {
        this.state = 'stopped';
      }
    });

    return this.child;
  }

  stop() {
    if (this.child && !this.child.killed) {
      this.child.kill();
    }
    this.child = null;
    this.state = 'stopped';
  }

  getState() {
    return this.state;
  }

  dispose() {
    this.stop();
    if (this.tempNetlistPath) {
      try {
        fs.rmSync(path.dirname(this.tempNetlistPath), { recursive: true, force: true });
      } catch {
        // Best-effort temp cleanup
      }
      this.tempNetlistPath = null;
    }
    this.netlist = '';
  }
}
