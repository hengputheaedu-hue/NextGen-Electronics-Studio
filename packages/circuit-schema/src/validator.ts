import type { ComponentDefinition, PinDefinition } from '@nextgen/component-schema';
import type {
  CircuitComponentInstance,
  CircuitDocument,
  PinReference,
  ValidationIssue,
} from './index.js';

export interface NetNode {
  instanceId: string;
  pinId: string;
  componentId: string;
  label: string;
  pinDef?: PinDefinition;
}

export interface ElectricalNet {
  netId: string;
  nodes: NetNode[];
  connectionIds: string[];
  hasGround: boolean;
  powerVoltages: number[];
  hasGpioDriver: boolean;
  nominalVoltage: number | null;
}

export interface NetlistResult {
  nets: ElectricalNet[];
  pinToNetId: Map<string, string>;
}

function pinKey(instanceId: string, pinId: string): string {
  return `${instanceId}::${pinId}`;
}

/**
 * Computes electrical nets using Union-Find across:
 * 1. Explicit circuit.connections wires
 * 2. Internal breadboard power rails (RAIL_TOP_POS_*, RAIL_TOP_NEG_*, RAIL_BOT_POS_*, RAIL_BOT_NEG_*)
 * 3. Internal paired switch contacts (1A-1B, 2A-2B, and 1A-2A when pressed=true)
 */
export function buildNetlist(
  circuit: CircuitDocument,
  registry: ReadonlyMap<string, ComponentDefinition>
): NetlistResult {
  const parent = new Map<string, string>();
  const nodeMeta = new Map<string, NetNode>();

  function find(x: string): string {
    let root = x;
    while (parent.get(root) !== root) {
      root = parent.get(root)!;
    }
    let curr = x;
    while (curr !== root) {
      const next = parent.get(curr)!;
      parent.set(curr, root);
      curr = next;
    }
    return root;
  }

  function union(a: string, b: string): void {
    if (!parent.has(a) || !parent.has(b)) return;
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  }

  const instanceMap = new Map<string, CircuitComponentInstance>();
  for (const comp of circuit.components) {
    instanceMap.set(comp.instanceId, comp);
    const def = registry.get(comp.componentId);
    if (def) {
      for (const pin of def.pins) {
        const key = pinKey(comp.instanceId, pin.pinId);
        parent.set(key, key);
        nodeMeta.set(key, {
          instanceId: comp.instanceId,
          pinId: pin.pinId,
          componentId: comp.componentId,
          label: comp.label,
          pinDef: pin,
        });
      }

      // Breadboard internal horizontal power rails & vertical 5-hole terminal strips (a-e, f-j)
      if (comp.componentId === 'breadboard.full_830') {
        const groups = ['RAIL_TOP_POS_', 'RAIL_TOP_NEG_', 'RAIL_BOT_POS_', 'RAIL_BOT_NEG_'];
        for (const prefix of groups) {
          const matching = def.pins.filter((p) => p.pinId.startsWith(prefix));
          for (let i = 1; i < matching.length; i++) {
            union(
              pinKey(comp.instanceId, matching[0].pinId),
              pinKey(comp.instanceId, matching[i].pinId)
            );
          }
        }

        const stripGroups = new Map<string, string[]>();
        for (const p of def.pins) {
          const match = /^([TB]\d+)(?:_[A-J])?$/.exec(p.pinId);
          if (!match) continue;
          const stripKey = match[1];
          const list = stripGroups.get(stripKey) ?? [];
          list.push(p.pinId);
          stripGroups.set(stripKey, list);
        }
        for (const pinIds of stripGroups.values()) {
          for (let i = 1; i < pinIds.length; i++) {
            union(pinKey(comp.instanceId, pinIds[0]), pinKey(comp.instanceId, pinIds[i]));
          }
        }
      }

      // Tactile push button internal paired legs (1A-1B, 2A-2B; and closed across when pressed)
      if (comp.componentId === 'passive.pushbutton.tactile') {
        union(pinKey(comp.instanceId, '1A'), pinKey(comp.instanceId, '1B'));
        union(pinKey(comp.instanceId, '2A'), pinKey(comp.instanceId, '2B'));
        if (Boolean(comp.properties.pressed)) {
          union(pinKey(comp.instanceId, '1A'), pinKey(comp.instanceId, '2A'));
        }
      }
    }
  }

  const validConns: Array<{ connId: string; a: string; b: string }> = [];
  for (const conn of circuit.connections) {
    const ka = pinKey(conn.from.instanceId, conn.from.pinId);
    const kb = pinKey(conn.to.instanceId, conn.to.pinId);
    if (parent.has(ka) && parent.has(kb)) {
      union(ka, kb);
      validConns.push({ connId: conn.connectionId, a: ka, b: kb });
    }
  }

  const groupNodes = new Map<string, NetNode[]>();
  const groupConns = new Map<string, Set<string>>();

  for (const [k, node] of nodeMeta.entries()) {
    const root = find(k);
    let list = groupNodes.get(root);
    if (!list) {
      list = [];
      groupNodes.set(root, list);
    }
    list.push(node);
  }

  for (const vc of validConns) {
    const root = find(vc.a);
    let set = groupConns.get(root);
    if (!set) {
      set = new Set();
      groupConns.set(root, set);
    }
    set.add(vc.connId);
  }

  const nets: ElectricalNet[] = [];
  const pinToNetId = new Map<string, string>();
  let netCounter = 1;

  for (const [root, nodes] of groupNodes.entries()) {
    const conns = groupConns.get(root);
    // Only materialize nets that have at least 1 explicit connection (or >1 merged nodes)
    if (!conns || conns.size === 0) continue;

    const netId = `NET_${netCounter++}`;
    let hasGround = false;
    let hasGpioDriver = false;
    const powerVoltageSet = new Set<number>();

    for (const node of nodes) {
      pinToNetId.set(pinKey(node.instanceId, node.pinId), netId);
      const types = node.pinDef?.types ?? [];
      if (types.includes('ground')) hasGround = true;
      if (types.includes('power_out') && typeof node.pinDef?.nominalVoltage === 'number') {
        powerVoltageSet.add(node.pinDef.nominalVoltage);
      }
      if (
        node.componentId.startsWith('mcu.') &&
        (types.includes('digital') || types.includes('pwm') || types.includes('analog'))
      ) {
        hasGpioDriver = true;
      }
    }

    const powerVoltages = Array.from(powerVoltageSet).sort((a, b) => a - b);
    let nominalVoltage: number | null = null;
    if (powerVoltages.length > 0) {
      nominalVoltage = Math.max(...powerVoltages);
    } else if (hasGpioDriver) {
      const mcuNode = nodes.find((n) => n.componentId.startsWith('mcu.'));
      nominalVoltage = mcuNode?.pinDef?.nominalVoltage ?? 5.0;
    } else if (hasGround) {
      nominalVoltage = 0;
    }

    nets.push({
      netId,
      nodes,
      connectionIds: Array.from(conns),
      hasGround,
      powerVoltages,
      hasGpioDriver,
      nominalVoltage,
    });
  }

  return { nets, pinToNetId };
}

/**
 * Complete UI-independent electrical & structural circuit validation engine.
 * Shared across 3D Laboratory, 2D Circuit Editor, Simulation Pre-Flight, AI, and MCP Server.
 */
export function validateCircuit(
  circuit: CircuitDocument,
  registry: ReadonlyMap<string, ComponentDefinition>
): { issues: ValidationIssue[]; netlist: NetlistResult } {
  const issues: ValidationIssue[] = [];
  const instanceMap = new Map<string, CircuitComponentInstance>();

  // 1. Structural component & capability checks
  for (const comp of circuit.components) {
    if (instanceMap.has(comp.instanceId)) {
      issues.push({
        code: 'DUPLICATE_INSTANCE_ID',
        severity: 'error',
        message: `Duplicate component instance ID "${comp.instanceId}".`,
        instanceIds: [comp.instanceId],
      });
    }
    instanceMap.set(comp.instanceId, comp);

    const def = registry.get(comp.componentId);
    if (!def) {
      issues.push({
        code: 'INVALID_COMPONENT_REF',
        severity: 'error',
        message: `Component "${comp.label}" references unknown componentId "${comp.componentId}".`,
        instanceIds: [comp.instanceId],
      });
      continue;
    }

    if (def.capabilityStatus === 'VISUAL_ONLY' || def.capabilityStatus === 'UNSUPPORTED') {
      issues.push({
        code: 'UNSIMULATABLE_COMPONENT',
        severity: 'info',
        message: `${comp.label} (${def.name}) is marked ${def.capabilityStatus} and will not execute compiled firmware models.`,
        instanceIds: [comp.instanceId],
      });
    }
  }

  // 2. Structural connection checks
  const seenPairs = new Set<string>();
  for (const conn of circuit.connections) {
    const fromInst = instanceMap.get(conn.from.instanceId);
    const toInst = instanceMap.get(conn.to.instanceId);

    if (!fromInst || !toInst) {
      issues.push({
        code: 'DANGLING_CONNECTION',
        severity: 'error',
        message: `Wire "${conn.connectionId}" references a missing component instance.`,
        connectionIds: [conn.connectionId],
      });
      continue;
    }

    if (conn.from.instanceId === conn.to.instanceId && conn.from.pinId === conn.to.pinId) {
      issues.push({
        code: 'SELF_LOOP_WIRE',
        severity: 'warning',
        message: `Wire "${conn.connectionId}" connects ${fromInst.label}.${conn.from.pinId} to itself.`,
        connectionIds: [conn.connectionId],
        pinRefs: [conn.from],
      });
    }

    const a = pinKey(conn.from.instanceId, conn.from.pinId);
    const b = pinKey(conn.to.instanceId, conn.to.pinId);
    const pairKey = a < b ? `${a}<->${b}` : `${b}<->${a}`;
    if (seenPairs.has(pairKey)) {
      issues.push({
        code: 'DUPLICATE_CONNECTION',
        severity: 'warning',
        message: `Duplicate wire between ${fromInst.label}.${conn.from.pinId} and ${toInst.label}.${conn.to.pinId}.`,
        connectionIds: [conn.connectionId],
      });
    } else {
      seenPairs.add(pairKey);
    }

    const fromDef = registry.get(fromInst.componentId);
    const toDef = registry.get(toInst.componentId);
    if (fromDef && !fromDef.pins.some((p) => p.pinId === conn.from.pinId)) {
      issues.push({
        code: 'INVALID_PIN_REF',
        severity: 'error',
        message: `Pin "${conn.from.pinId}" does not exist on ${fromInst.label} (${fromDef.name}).`,
        connectionIds: [conn.connectionId],
        pinRefs: [conn.from],
      });
    }
    if (toDef && !toDef.pins.some((p) => p.pinId === conn.to.pinId)) {
      issues.push({
        code: 'INVALID_PIN_REF',
        severity: 'error',
        message: `Pin "${conn.to.pinId}" does not exist on ${toInst.label} (${toDef.name}).`,
        connectionIds: [conn.connectionId],
        pinRefs: [conn.to],
      });
    }
  }

  // 3. Build electrical netlist
  const netlist = buildNetlist(circuit, registry);
  const netById = new Map(netlist.nets.map((n) => [n.netId, n]));

  // 4. Net-level electrical safety rules
  for (const net of netlist.nets) {
    // 4a. Direct Power-to-Ground Short
    if (net.hasGround && net.powerVoltages.length > 0) {
      issues.push({
        code: 'POWER_GROUND_SHORT',
        severity: 'error',
        message: `Short circuit on ${net.netId}: power rail (${net.powerVoltages.join('V, ')}V) is directly connected to GND.`,
        connectionIds: net.connectionIds,
        pinRefs: net.nodes.map((n): PinReference => ({ instanceId: n.instanceId, pinId: n.pinId })),
      });
    }

    // 4b. Incompatible Power Rail Conflict (e.g. 5V shorted to 3.3V)
    if (net.powerVoltages.length >= 2) {
      const minV = net.powerVoltages[0];
      const maxV = net.powerVoltages[net.powerVoltages.length - 1];
      if (maxV - minV > 0.3) {
        issues.push({
          code: 'POWER_RAIL_CONFLICT',
          severity: 'error',
          message: `Incompatible power rails shorted on ${net.netId}: ${minV}V connected directly to ${maxV}V.`,
          connectionIds: net.connectionIds,
        });
      }
    }

    // 4c. Over-Voltage Check on connected pins
    if (net.nominalVoltage !== null && net.nominalVoltage > 0) {
      for (const node of net.nodes) {
        const maxV = node.pinDef?.maxVoltage;
        if (
          typeof maxV === 'number' &&
          !node.pinDef?.types.includes('ground') &&
          net.nominalVoltage > maxV + 0.05
        ) {
          issues.push({
            code: 'OVER_VOLTAGE_PIN',
            severity: 'error',
            message: `Over-voltage risk on ${node.label}.${node.pinId}: net is ${net.nominalVoltage}V, exceeding pin max ${maxV}V.`,
            instanceIds: [node.instanceId],
            connectionIds: net.connectionIds,
            pinRefs: [{ instanceId: node.instanceId, pinId: node.pinId }],
          });
        }
      }
    }
  }

  // 5. LED Polarity & Series Current-Limiting Resistor Checks
  for (const comp of circuit.components) {
    if (comp.componentId !== 'actuator.led.5mm') continue;
    const anodeNetId = netlist.pinToNetId.get(pinKey(comp.instanceId, 'ANODE'));
    const cathodeNetId = netlist.pinToNetId.get(pinKey(comp.instanceId, 'CATHODE'));
    if (!anodeNetId || !cathodeNetId) continue;

    const anodeNet = netById.get(anodeNetId);
    const cathodeNet = netById.get(cathodeNetId);
    if (!anodeNet || !cathodeNet) continue;

    const anodeDrivenHigh = anodeNet.powerVoltages.length > 0 || anodeNet.hasGpioDriver;
    const cathodeDrivenHigh = cathodeNet.powerVoltages.length > 0 || cathodeNet.hasGpioDriver;

    // Reverse polarity: cathode tied directly to high power/GPIO and anode tied directly to GND
    if (cathodeDrivenHigh && anodeNet.hasGround) {
      issues.push({
        code: 'LED_REVERSE_POLARITY',
        severity: 'warning',
        message: `${comp.label} appears reverse-biased (cathode connected to power/GPIO and anode to GND) and will not illuminate.`,
        instanceIds: [comp.instanceId],
      });
    }

    // Missing series current-limiting resistor: anode driven directly by power/GPIO AND cathode tied directly to GND
    if (anodeDrivenHigh && cathodeNet.hasGround) {
      issues.push({
        code: 'LED_MISSING_RESISTOR',
        severity: 'warning',
        message: `${comp.label} is wired directly between power/GPIO and GND with no series current-limiting resistor (recommended: 220 Ω on 5V).`,
        instanceIds: [comp.instanceId],
      });
    }
  }

  // 6. Common Ground Check when MCU + active peripherals are wired
  const mcuComponents = circuit.components.filter((c) => c.componentId.startsWith('mcu.'));
  const nonPassiveLoads = circuit.components.filter(
    (c) =>
      !c.componentId.startsWith('mcu.') &&
      !c.componentId.startsWith('breadboard.') &&
      c.componentId !== 'passive.resistor.through_hole'
  );
  if (mcuComponents.length > 0 && nonPassiveLoads.length > 0 && circuit.connections.length > 0) {
    const mcuGroundUsed = netlist.nets.some(
      (n) => n.hasGround && n.nodes.some((node) => node.componentId.startsWith('mcu.'))
    );
    if (!mcuGroundUsed) {
      issues.push({
        code: 'FLOATING_MCU_GND',
        severity: 'warning',
        message:
          'Active circuit components are wired without a return path to a microcontroller GND pin.',
        instanceIds: mcuComponents.map((m) => m.instanceId),
      });
    }
  }

  return { issues, netlist };
}
