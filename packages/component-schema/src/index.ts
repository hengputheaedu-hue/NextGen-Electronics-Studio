import { z } from 'zod';

export const CapabilityStatusSchema = z.enum([
  'SIMULATABLE',
  'PARTIALLY_SIMULATABLE',
  'VISUAL_ONLY',
  'UNSUPPORTED',
]);
export type CapabilityStatus = z.infer<typeof CapabilityStatusSchema>;

export const ComponentCategorySchema = z.enum([
  'microcontrollers',
  'sensors',
  'displays',
  'actuators',
  'passive-components',
  'breadboards',
]);
export type ComponentCategory = z.infer<typeof ComponentCategorySchema>;

export const PinTypeSchema = z.enum([
  'digital',
  'analog',
  'pwm',
  'power_out',
  'power_in',
  'ground',
  'uart_tx',
  'uart_rx',
  'i2c_sda',
  'i2c_scl',
  'spi_mosi',
  'spi_miso',
  'spi_sck',
  'spi_ss',
  'passive',
]);
export type PinType = z.infer<typeof PinTypeSchema>;

export const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);

export const PinDefinitionSchema = z.object({
  pinId: z.string().min(1),
  label: z.string().min(1),
  types: z.array(PinTypeSchema).min(1),
  avrPort: z
    .object({
      port: z.enum(['B', 'C', 'D']),
      bit: z.number().int().min(0).max(7),
    })
    .optional(),
  nominalVoltage: z.number().optional(),
  maxVoltage: z.number().optional(),
  maxCurrentMa: z.number().optional(),
  position3d: Vec3Schema,
  position2d: z.object({
    x: z.number(),
    y: z.number(),
    side: z.enum(['left', 'right', 'top', 'bottom']),
  }),
});
export type PinDefinition = z.infer<typeof PinDefinitionSchema>;

export const ComponentDefinitionSchema = z.object({
  schemaVersion: z.literal('1.0.0'),
  id: z.string().regex(/^[a-z0-9._-]+$/),
  name: z.string().min(1),
  category: ComponentCategorySchema,
  description: z.string(),
  manufacturer: z.string().optional(),
  modelNumber: z.string().optional(),
  capabilityStatus: CapabilityStatusSchema,
  capabilityNotes: z.string().optional(),
  supportedEngines: z.array(z.string()),
  toolchainTarget: z
    .object({
      fqbn: z.string().min(1),
      architecture: z.string().min(1),
      mcu: z.string().min(1),
      clockHz: z.number().int().positive(),
    })
    .optional(),
  electrical: z.object({
    operatingVoltage: z.number().optional(),
    minVoltage: z.number().optional(),
    maxVoltage: z.number().optional(),
    forwardVoltage: z.number().optional(),
    maxCurrentMa: z.number().optional(),
    defaultResistanceOhms: z.number().optional(),
  }),
  defaultProperties: z.record(z.union([z.string(), z.number(), z.boolean()])),
  pins: z.array(PinDefinitionSchema),
  model3d: z.object({
    path: z.string().min(1),
    scale: Vec3Schema,
    dimensionsMm: Vec3Schema,
    isPlaceholder: z.boolean(),
  }),
  icon: z.string().min(1),
  documentation: z.string(),
  simulationModelRef: z.string().optional(),
});
export type ComponentDefinition = z.infer<typeof ComponentDefinitionSchema>;

export function parseComponentDefinition(input: unknown): ComponentDefinition {
  return ComponentDefinitionSchema.parse(input);
}

export {
  MVP_COMPONENT_CATALOG,
  MVP_COMPONENT_MAP,
  getComponentDefinition,
} from './mvpCatalog.js';

export interface BoardPreset {
  componentId: string;
  name: string;
  fqbn: string;
  architecture: string;
  mcu: string;
  clockHz: number;
  logicVoltage: number;
  capabilityStatus: CapabilityStatus;
  preferredEngine: string;
  summary: string;
  phaseAvailability: string;
}

export const SUPPORTED_BOARD_PRESETS: readonly BoardPreset[] = [
  {
    componentId: 'mcu.arduino.uno_r3',
    name: 'Arduino Uno R3 (ATmega328P)',
    fqbn: 'arduino:avr:uno',
    architecture: 'avr',
    mcu: 'atmega328p',
    clockHz: 16_000_000,
    logicVoltage: 5.0,
    capabilityStatus: 'SIMULATABLE',
    preferredEngine: 'avr8js',
    summary: 'Primary MVP target with full ATmega328P GPIO, PWM, ADC, Timers, and UART simulation via avr8js.',
    phaseAvailability: 'MVP Target (Phase 4–5)',
  },
  {
    componentId: 'mcu.arduino.nano',
    name: 'Arduino Nano (ATmega328P)',
    fqbn: 'arduino:avr:nano',
    architecture: 'avr',
    mcu: 'atmega328p',
    clockHz: 16_000_000,
    logicVoltage: 5.0,
    capabilityStatus: 'PARTIALLY_SIMULATABLE',
    preferredEngine: 'avr8js',
    summary: 'Compact ATmega328P board sharing AVR8 core; full pinout & 3D assembly slated for Phase 6.',
    phaseAvailability: 'Phase 6',
  },
  {
    componentId: 'mcu.arduino.mega_2560',
    name: 'Arduino Mega 2560 (ATmega2560)',
    fqbn: 'arduino:avr:mega',
    architecture: 'avr',
    mcu: 'atmega2560',
    clockHz: 16_000_000,
    logicVoltage: 5.0,
    capabilityStatus: 'VISUAL_ONLY',
    preferredEngine: 'avr8js',
    summary: 'Extended I/O AVR board. Visual layout available; firmware simulation added in Phase 6.',
    phaseAvailability: 'Phase 6',
  },
  {
    componentId: 'mcu.espressif.esp32_devkit',
    name: 'ESP32 DevKit v1 (Xtensa LX6)',
    fqbn: 'esp32:esp32:esp32',
    architecture: 'xtensa',
    mcu: 'esp32',
    clockHz: 240_000_000,
    logicVoltage: 3.3,
    capabilityStatus: 'VISUAL_ONLY',
    preferredEngine: 'qemu-esp32',
    summary: '3.3V Wi-Fi/BLE MCU. Visual layout now; external Espressif QEMU simulation in Phase 6.',
    phaseAvailability: 'Phase 6',
  },
  {
    componentId: 'mcu.raspberrypi.pico',
    name: 'Raspberry Pi Pico (RP2040)',
    fqbn: 'rp2040:rp2040:rpipico',
    architecture: 'arm-cortex-m0+',
    mcu: 'rp2040',
    clockHz: 133_000_000,
    logicVoltage: 3.3,
    capabilityStatus: 'VISUAL_ONLY',
    preferredEngine: 'renode',
    summary: 'Dual-core ARM Cortex-M0+ board. Visual layout now; Renode adapter planned in Phase 6.',
    phaseAvailability: 'Phase 6',
  },
] as const;
