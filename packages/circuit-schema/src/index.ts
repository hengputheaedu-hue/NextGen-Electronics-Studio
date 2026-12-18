import { z } from 'zod';
import type { ComponentDefinition } from '@nextgen/component-schema';

export const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);
export type Vec3 = z.infer<typeof Vec3Schema>;

export const SignalTypeSchema = z.enum([
  'power',
  'ground',
  'digital',
  'analog',
  'pwm',
  'uart',
  'i2c',
  'spi',
  'passive',
]);
export type SignalType = z.infer<typeof SignalTypeSchema>;

export const PinReferenceSchema = z.object({
  instanceId: z.string().min(1),
  pinId: z.string().min(1),
});
export type PinReference = z.infer<typeof PinReferenceSchema>;

export const CircuitComponentInstanceSchema = z.object({
  instanceId: z.string().min(1),
  componentId: z.string().min(1),
  label: z.string().min(1),
  transform3d: z.object({
    position: Vec3Schema,
    rotation: Vec3Schema,
  }),
  position2d: z.object({
    x: z.number(),
    y: z.number(),
  }),
  properties: z.record(z.union([z.string(), z.number(), z.boolean()])),
  locked: z.boolean(),
});
export type CircuitComponentInstance = z.infer<typeof CircuitComponentInstanceSchema>;

export const CircuitConnectionSchema = z.object({
  connectionId: z.string().min(1),
  from: PinReferenceSchema,
  to: PinReferenceSchema,
  netName: z.string().optional(),
  color: z.string().min(1),
  waypoints3d: z.array(Vec3Schema),
  signalType: SignalTypeSchema,
});
export type CircuitConnection = z.infer<typeof CircuitConnectionSchema>;

export const CircuitDocumentSchema = z.object({
  schemaVersion: z.literal('1.0.0'),
  units: z.literal('mm'),
  components: z.array(CircuitComponentInstanceSchema),
  connections: z.array(CircuitConnectionSchema),
});
export type CircuitDocument = z.infer<typeof CircuitDocumentSchema>;

export const ValidationSeveritySchema = z.enum(['error', 'warning', 'info']);
export type ValidationSeverity = z.infer<typeof ValidationSeveritySchema>;

export const ValidationIssueSchema = z.object({
  code: z.string().min(1),
  severity: ValidationSeveritySchema,
  message: z.string().min(1),
  instanceIds: z.array(z.string()).optional(),
  connectionIds: z.array(z.string()).optional(),
  pinRefs: z.array(PinReferenceSchema).optional(),
});
export type ValidationIssue = z.infer<typeof ValidationIssueSchema>;

export function parseCircuitDocument(input: unknown): CircuitDocument {
  return CircuitDocumentSchema.parse(input);
}

export function createInitialCircuitDocument(boardComponentId: string): CircuitDocument {
  return {
    schemaVersion: '1.0.0',
    units: 'mm',
    components: [
      {
        instanceId: 'mcu-1',
        componentId: boardComponentId,
        label: 'U1',
        transform3d: {
          position: [0, 0, 0],
          rotation: [0, 0, 0],
        },
        position2d: { x: 160, y: 180 },
        properties: {},
        locked: false,
      },
    ],
    connections: [],
  };
}

export {
  buildNetlist,
  validateCircuit,
  type ElectricalNet,
  type NetNode,
  type NetlistResult,
} from './validator.js';

/**
 * Baseline structural circuit validator (preserved for lightweight call sites).
 */
export function validateCircuitStructure(
  circuit: CircuitDocument,
  registry?: Map<string, ComponentDefinition>
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const instanceMap = new Map<string, CircuitComponentInstance>();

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

    if (registry && !registry.has(comp.componentId)) {
      issues.push({
        code: 'INVALID_COMPONENT_REF',
        severity: 'error',
        message: `Component "${comp.label}" references unknown componentId "${comp.componentId}".`,
        instanceIds: [comp.instanceId],
      });
    }
  }

  const seenPairs = new Set<string>();
  for (const conn of circuit.connections) {
    const fromInst = instanceMap.get(conn.from.instanceId);
    const toInst = instanceMap.get(conn.to.instanceId);

    if (!fromInst || !toInst) {
      issues.push({
        code: 'DANGLING_CONNECTION',
        severity: 'error',
        message: `Connection "${conn.connectionId}" references a missing component instance.`,
        connectionIds: [conn.connectionId],
      });
      continue;
    }

    if (conn.from.instanceId === conn.to.instanceId && conn.from.pinId === conn.to.pinId) {
      issues.push({
        code: 'SELF_LOOP_WIRE',
        severity: 'warning',
        message: `Connection "${conn.connectionId}" connects ${fromInst.label}.${conn.from.pinId} to itself.`,
        connectionIds: [conn.connectionId],
        pinRefs: [conn.from],
      });
    }

    const endpointA = `${conn.from.instanceId}:${conn.from.pinId}`;
    const endpointB = `${conn.to.instanceId}:${conn.to.pinId}`;
    const pairKey = endpointA < endpointB ? `${endpointA}<->${endpointB}` : `${endpointB}<->${endpointA}`;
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

    if (registry) {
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
  }

  return issues;
}
