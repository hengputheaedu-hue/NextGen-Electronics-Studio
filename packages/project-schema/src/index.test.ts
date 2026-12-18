import { describe, it, expect } from 'vitest';
import { parseProjectDocument } from './index.js';

describe('@nextgen/project-schema', () => {
  const validProject = {
    schemaVersion: '1.0.0' as const,
    projectId: '0194f0c2-7b4d-7e8a-9c12-44a8e910b3a1',
    name: 'Arduino Blink',
    description: 'LED blink test',
    createdAt: '2026-12-18T00:00:00Z',
    updatedAt: '2026-12-18T00:00:00Z',
    appVersion: '0.1.0',
    board: {
      componentId: 'mcu.arduino.uno_r3',
      fqbn: 'arduino:avr:uno',
      architecture: 'avr',
      mcu: 'atmega328p',
      clockHz: 16000000,
      logicVoltage: 5.0,
    },
    firmware: {
      toolchain: 'arduino-cli' as const,
      entryFile: 'firmware/src/main.cpp',
      sourceFiles: ['firmware/src/main.cpp'],
      includeDirs: ['firmware/include'],
      libraries: [],
      buildFlags: [],
    },
    simulation: {
      defaultMode: 'firmware' as const,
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
    tags: ['arduino'],
  };

  it('validates a portable project.json document', () => {
    const parsed = parseProjectDocument(validProject);
    expect(parsed.name).toBe('Arduino Blink');
  });

  it('rejects absolute Windows paths and directory traversal in project paths', () => {
    expect(() =>
      parseProjectDocument({
        ...validProject,
        circuitFile: 'C:\\Users\\test\\circuit.json',
      })
    ).toThrow();

    expect(() =>
      parseProjectDocument({
        ...validProject,
        firmware: {
          ...validProject.firmware,
          entryFile: '../outside/main.cpp',
        },
      })
    ).toThrow();
  });
});
