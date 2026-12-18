import { z } from 'zod';

export const SimulationModeSchema = z.enum(['firmware', 'visual']);
export type SimulationMode = z.infer<typeof SimulationModeSchema>;

export const BoardConfigurationSchema = z.object({
  componentId: z.string().min(1),
  fqbn: z.string().min(1),
  architecture: z.string().min(1),
  mcu: z.string().min(1),
  clockHz: z.number().int().positive(),
  logicVoltage: z.number().positive(),
});
export type BoardConfiguration = z.infer<typeof BoardConfigurationSchema>;

export const FirmwareConfigurationSchema = z.object({
  toolchain: z.enum(['arduino-cli', 'platformio', 'custom']),
  entryFile: z.string().min(1),
  sourceFiles: z.array(z.string().min(1)),
  includeDirs: z.array(z.string()),
  libraries: z.array(z.string()),
  buildFlags: z.array(z.string()),
});
export type FirmwareConfiguration = z.infer<typeof FirmwareConfigurationSchema>;

export const SimulationCapabilitiesSummarySchema = z.object({
  firmwareExecution: z.boolean(),
  gpio: z.boolean(),
  uartSerial: z.boolean(),
  pwm: z.boolean(),
  adc: z.boolean(),
  analogSpice: z.boolean(),
});
export type SimulationCapabilitiesSummary = z.infer<typeof SimulationCapabilitiesSummarySchema>;

export const SimulationConfigurationSchema = z.object({
  defaultMode: SimulationModeSchema,
  preferredEngine: z.string().min(1),
  capabilities: SimulationCapabilitiesSummarySchema,
  serialBaudRate: z.number().int().positive(),
  configFile: z.string().min(1),
});
export type SimulationConfiguration = z.infer<typeof SimulationConfigurationSchema>;

const RelativePosixPathSchema = z
  .string()
  .min(1)
  .refine(
    (val) => !val.startsWith('/') && !val.includes('\\') && !val.includes('..') && !/^[a-zA-Z]:/.test(val),
    { message: 'Project paths must be portable relative POSIX paths without traversal.' }
  );

export const ProjectDocumentSchema = z.object({
  schemaVersion: z.literal('1.0.0'),
  projectId: z.string().min(1),
  name: z.string().min(1).max(120),
  description: z.string().max(2000),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  appVersion: z.string().min(1),
  board: BoardConfigurationSchema,
  firmware: FirmwareConfigurationSchema.extend({
    entryFile: RelativePosixPathSchema,
    sourceFiles: z.array(RelativePosixPathSchema),
  }),
  simulation: SimulationConfigurationSchema.extend({
    configFile: RelativePosixPathSchema,
  }),
  circuitFile: RelativePosixPathSchema,
  tags: z.array(z.string()),
});
export type ProjectDocument = z.infer<typeof ProjectDocumentSchema>;

export function parseProjectDocument(input: unknown): ProjectDocument {
  return ProjectDocumentSchema.parse(input);
}
