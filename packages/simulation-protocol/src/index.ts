import { z } from 'zod';

export const SimulationSessionStateSchema = z.enum([
  'idle',
  'initialized',
  'running',
  'paused',
  'stopped',
  'error',
]);
export type SimulationSessionState = z.infer<typeof SimulationSessionStateSchema>;

export const EngineCapabilitiesSchema = z.object({
  engineId: z.string().min(1),
  displayName: z.string().min(1),
  license: z.string().min(1),
  supportedTargets: z.array(z.string()),
  supportsFirmwareExecution: z.boolean(),
  supportsGpio: z.boolean(),
  supportsPwm: z.boolean(),
  supportsAdc: z.boolean(),
  supportsUart: z.boolean(),
  supportsI2c: z.boolean(),
  supportsSpi: z.boolean(),
  supportsAnalogSpice: z.boolean(),
  requiresExternalBinary: z.boolean(),
});
export type EngineCapabilities = z.infer<typeof EngineCapabilitiesSchema>;

export const GpioPinStateSchema = z.object({
  direction: z.enum(['input', 'output']),
  level: z.union([z.literal(0), z.literal(1)]),
  pwmDuty: z.number().min(0).max(1).optional(),
  voltage: z.number(),
});
export type GpioPinState = z.infer<typeof GpioPinStateSchema>;

export const PeripheralStateFrameSchema = z.object({
  state: z.record(z.union([z.number(), z.boolean(), z.string()])),
  warnings: z.array(z.string()).optional(),
});
export type PeripheralStateFrame = z.infer<typeof PeripheralStateFrameSchema>;

export const PeripheralInputEventSchema = z.object({
  instanceId: z.string().min(1),
  inputType: z.enum(['button_press', 'button_release', 'potentiometer_set', 'sensor_value']),
  value: z.union([z.number(), z.boolean()]),
});
export type PeripheralInputEvent = z.infer<typeof PeripheralInputEventSchema>;

export const WorkerCommandSchema = z.discriminatedUnion('type', [
  z.object({
    id: z.string().min(1),
    type: z.literal('initialize'),
    payload: z.object({
      sessionId: z.string().min(1),
      boardId: z.string().min(1),
      mcu: z.string().min(1),
      clockHz: z.number().int().positive(),
      firmwareHexPath: z.string().min(1),
      circuitJson: z.unknown(),
      componentDefsJson: z.array(z.unknown()),
      serialBaudRate: z.number().int().positive(),
    }),
  }),
  z.object({ id: z.string().min(1), type: z.literal('start') }),
  z.object({ id: z.string().min(1), type: z.literal('pause') }),
  z.object({ id: z.string().min(1), type: z.literal('resume') }),
  z.object({ id: z.string().min(1), type: z.literal('stop') }),
  z.object({ id: z.string().min(1), type: z.literal('reset') }),
  z.object({
    id: z.string().min(1),
    type: z.literal('serial_rx'),
    payload: z.object({ data: z.string() }),
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal('inject_input'),
    payload: PeripheralInputEventSchema,
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal('ping'),
    timestampMs: z.number(),
  }),
  z.object({ id: z.string().min(1), type: z.literal('dispose') }),
]);
export type WorkerCommand = z.infer<typeof WorkerCommandSchema>;

export const WorkerEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('ack'),
    commandId: z.string(),
    ok: z.boolean(),
    error: z.string().optional(),
  }),
  z.object({
    type: z.literal('pong'),
    timestampMs: z.number(),
  }),
  z.object({
    type: z.literal('status'),
    sessionId: z.string(),
    state: SimulationSessionStateSchema,
    simTimeUs: z.number(),
    cycles: z.number(),
  }),
  z.object({
    type: z.literal('state_frame'),
    sessionId: z.string(),
    simTimeUs: z.number(),
    gpio: z.record(GpioPinStateSchema),
    peripherals: z.record(PeripheralStateFrameSchema),
  }),
  z.object({
    type: z.literal('serial_tx'),
    sessionId: z.string(),
    simTimeUs: z.number(),
    data: z.string(),
  }),
  z.object({
    type: z.literal('diagnostic'),
    sessionId: z.string(),
    severity: z.enum(['info', 'warning', 'error']),
    code: z.string(),
    message: z.string(),
  }),
]);
export type WorkerEvent = z.infer<typeof WorkerEventSchema>;
