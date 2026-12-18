import type { ComponentDefinition, PinDefinition } from './index.js';

function makeUnoPins(): PinDefinition[] {
  const pins: PinDefinition[] = [];
  const headerY = 10.2;
  const topZ = -24.13;
  const botZ = 24.13;

  // Top digital header (left to right: AREF, GND_TOP, D13..D8, gap, D7..D0)
  const topLeft: Array<{
    pinId: string;
    label: string;
    types: PinDefinition['types'];
    avrPort?: PinDefinition['avrPort'];
  }> = [
    { pinId: 'AREF', label: 'AREF', types: ['analog'] },
    { pinId: 'GND_TOP', label: 'GND', types: ['ground'] },
    { pinId: 'D13', label: 'D13', types: ['digital', 'spi_sck'], avrPort: { port: 'B', bit: 5 } },
    { pinId: 'D12', label: 'D12', types: ['digital', 'spi_miso'], avrPort: { port: 'B', bit: 4 } },
    { pinId: 'D11', label: 'D11', types: ['digital', 'pwm', 'spi_mosi'], avrPort: { port: 'B', bit: 3 } },
    { pinId: 'D10', label: 'D10', types: ['digital', 'pwm', 'spi_ss'], avrPort: { port: 'B', bit: 2 } },
    { pinId: 'D9', label: 'D9', types: ['digital', 'pwm'], avrPort: { port: 'B', bit: 1 } },
    { pinId: 'D8', label: 'D8', types: ['digital'], avrPort: { port: 'B', bit: 0 } },
  ];

  topLeft.forEach((p, idx) => {
    pins.push({
      pinId: p.pinId,
      label: p.label,
      types: p.types,
      avrPort: p.avrPort,
      nominalVoltage: p.types.includes('ground') ? 0 : 5,
      maxVoltage: 5.5,
      maxCurrentMa: p.types.includes('ground') ? 200 : 40,
      position3d: [-13.97 + idx * 2.54, headerY, topZ],
      position2d: { x: 220, y: 20 + idx * 18, side: 'right' },
    });
  });

  const topRight: Array<{
    pinId: string;
    label: string;
    types: PinDefinition['types'];
    avrPort: PinDefinition['avrPort'];
  }> = [
    { pinId: 'D7', label: 'D7', types: ['digital'], avrPort: { port: 'D', bit: 7 } },
    { pinId: 'D6', label: 'D6', types: ['digital', 'pwm'], avrPort: { port: 'D', bit: 6 } },
    { pinId: 'D5', label: 'D5', types: ['digital', 'pwm'], avrPort: { port: 'D', bit: 5 } },
    { pinId: 'D4', label: 'D4', types: ['digital'], avrPort: { port: 'D', bit: 4 } },
    { pinId: 'D3', label: 'D3', types: ['digital', 'pwm'], avrPort: { port: 'D', bit: 3 } },
    { pinId: 'D2', label: 'D2', types: ['digital'], avrPort: { port: 'D', bit: 2 } },
    { pinId: 'D1', label: 'D1/TX', types: ['digital', 'uart_tx'], avrPort: { port: 'D', bit: 1 } },
    { pinId: 'D0', label: 'D0/RX', types: ['digital', 'uart_rx'], avrPort: { port: 'D', bit: 0 } },
  ];

  topRight.forEach((p, idx) => {
    pins.push({
      pinId: p.pinId,
      label: p.label,
      types: p.types,
      avrPort: p.avrPort,
      nominalVoltage: 5,
      maxVoltage: 5.5,
      maxCurrentMa: 40,
      position3d: [9.5 + idx * 2.54, headerY, topZ],
      position2d: { x: 220, y: 170 + idx * 18, side: 'right' },
    });
  });

  // Bottom power header
  const powerPins: Array<{
    pinId: string;
    label: string;
    types: PinDefinition['types'];
    nominalVoltage: number;
    maxVoltage: number;
  }> = [
    { pinId: 'RESET', label: 'RESET', types: ['digital'], nominalVoltage: 5, maxVoltage: 5.5 },
    { pinId: '3V3', label: '3.3V', types: ['power_out'], nominalVoltage: 3.3, maxVoltage: 3.6 },
    { pinId: '5V', label: '5V', types: ['power_out'], nominalVoltage: 5, maxVoltage: 5.5 },
    { pinId: 'GND_1', label: 'GND', types: ['ground'], nominalVoltage: 0, maxVoltage: 0.3 },
    { pinId: 'GND_2', label: 'GND', types: ['ground'], nominalVoltage: 0, maxVoltage: 0.3 },
    { pinId: 'VIN', label: 'VIN', types: ['power_in'], nominalVoltage: 9, maxVoltage: 12 },
  ];

  powerPins.forEach((p, idx) => {
    pins.push({
      pinId: p.pinId,
      label: p.label,
      types: p.types,
      nominalVoltage: p.nominalVoltage,
      maxVoltage: p.maxVoltage,
      maxCurrentMa: 500,
      position3d: [-3.81 + idx * 2.54, headerY, botZ],
      position2d: { x: 0, y: 20 + idx * 20, side: 'left' },
    });
  });

  // Bottom analog header A0..A5
  for (let i = 0; i < 6; i++) {
    const types: PinDefinition['types'] =
      i === 4
        ? ['analog', 'digital', 'i2c_sda']
        : i === 5
          ? ['analog', 'digital', 'i2c_scl']
          : ['analog', 'digital'];
    pins.push({
      pinId: `A${i}`,
      label: `A${i}`,
      types,
      avrPort: { port: 'C', bit: i },
      nominalVoltage: 5,
      maxVoltage: 5.5,
      maxCurrentMa: 40,
      position3d: [14.6 + i * 2.54, headerY, botZ],
      position2d: { x: 0, y: 160 + i * 20, side: 'left' },
    });
  }

  return pins;
}

function makeBreadboardPins(): PinDefinition[] {
  const pins: PinDefinition[] = [];
  const topY = 9.65;

  // 6 evenly spaced taps per horizontal power rail aligned to exact Breadboard830_3D hole coordinates
  // Power rail hole X formula: -68.58 + g * 15.24 + i * 2.54
  const railXs = [-68.58, -38.1, -7.62, 7.62, 38.1, 68.58];
  railXs.forEach((x, idx) => {
    const tap = idx + 1;
    pins.push(
      {
        pinId: `RAIL_TOP_POS_${tap}`,
        label: `+5V Rail Top #${tap}`,
        types: ['passive'],
        position3d: [x, topY, -22.86],
        position2d: { x: 24 + idx * 38, y: 0, side: 'top' },
      },
      {
        pinId: `RAIL_TOP_NEG_${tap}`,
        label: `GND Rail Top #${tap}`,
        types: ['passive'],
        position3d: [x, topY, -20.32],
        position2d: { x: 24 + idx * 38, y: 18, side: 'top' },
      },
      {
        pinId: `RAIL_BOT_POS_${tap}`,
        label: `+5V Rail Bot #${tap}`,
        types: ['passive'],
        position3d: [x, topY, 20.32],
        position2d: { x: 24 + idx * 38, y: 120, side: 'bottom' },
      },
      {
        pinId: `RAIL_BOT_NEG_${tap}`,
        label: `GND Rail Bot #${tap}`,
        types: ['passive'],
        position3d: [x, topY, 22.86],
        position2d: { x: 24 + idx * 38, y: 138, side: 'bottom' },
      }
    );
  });

  // 12 working columns (5, 10, ..., 60), each with 3 vertical tie-points on top (rows a, c, e)
  // and 3 vertical tie-points on bottom (rows f, h, j) aligned to exact breadboard holes.
  // Vertical strip continuity: T<col>_A == T<col>_C == T<col> (row e); B<col> (row f) == B<col>_H == B<col>_J.
  for (let col = 0; col < 12; col++) {
    const stripNum = (col + 1) * 5;
    const x = -74.93 + (stripNum - 1) * 2.54;
    pins.push(
      {
        pinId: `T${stripNum}_A`,
        label: `Col ${stripNum}a (Top a-e)`,
        types: ['passive'],
        position3d: [x, topY, -13.97],
        position2d: { x: 18 + col * 18, y: 36, side: 'top' },
      },
      {
        pinId: `T${stripNum}_C`,
        label: `Col ${stripNum}c (Top a-e)`,
        types: ['passive'],
        position3d: [x, topY, -8.89],
        position2d: { x: 18 + col * 18, y: 48, side: 'top' },
      },
      {
        pinId: `T${stripNum}`,
        label: `Col ${stripNum}e (Top a-e)`,
        types: ['passive'],
        position3d: [x, topY, -3.81],
        position2d: { x: 18 + col * 18, y: 60, side: 'top' },
      },
      {
        pinId: `B${stripNum}`,
        label: `Col ${stripNum}f (Bot f-j)`,
        types: ['passive'],
        position3d: [x, topY, 3.81],
        position2d: { x: 18 + col * 18, y: 80, side: 'bottom' },
      },
      {
        pinId: `B${stripNum}_H`,
        label: `Col ${stripNum}h (Bot f-j)`,
        types: ['passive'],
        position3d: [x, topY, 8.89],
        position2d: { x: 18 + col * 18, y: 92, side: 'bottom' },
      },
      {
        pinId: `B${stripNum}_J`,
        label: `Col ${stripNum}j (Bot f-j)`,
        types: ['passive'],
        position3d: [x, topY, 13.97],
        position2d: { x: 18 + col * 18, y: 104, side: 'bottom' },
      }
    );
  }

  return pins;
}

function makeEsp32DevKitPins(): PinDefinition[] {
  const pins: PinDefinition[] = [];
  const headerY = 9.8;
  const leftZ = -11.43;
  const rightZ = 11.43;

  const leftRow: Array<{ pinId: string; label: string; types: PinDefinition['types']; v?: number }> = [
    { pinId: 'EN', label: 'EN', types: ['digital'], v: 3.3 },
    { pinId: 'VP', label: 'GPIO36/VP', types: ['analog', 'digital'], v: 3.3 },
    { pinId: 'VN', label: 'GPIO39/VN', types: ['analog', 'digital'], v: 3.3 },
    { pinId: 'D34', label: 'GPIO34', types: ['analog', 'digital'], v: 3.3 },
    { pinId: 'D35', label: 'GPIO35', types: ['analog', 'digital'], v: 3.3 },
    { pinId: 'D32', label: 'GPIO32', types: ['analog', 'digital', 'pwm'], v: 3.3 },
    { pinId: 'D33', label: 'GPIO33', types: ['analog', 'digital', 'pwm'], v: 3.3 },
    { pinId: 'D25', label: 'GPIO25', types: ['analog', 'digital', 'pwm'], v: 3.3 },
    { pinId: 'D26', label: 'GPIO26', types: ['analog', 'digital', 'pwm'], v: 3.3 },
    { pinId: 'D27', label: 'GPIO27', types: ['analog', 'digital', 'pwm'], v: 3.3 },
    { pinId: 'D14', label: 'GPIO14', types: ['digital', 'pwm'], v: 3.3 },
    { pinId: 'D12', label: 'GPIO12', types: ['digital', 'pwm'], v: 3.3 },
    { pinId: 'D13', label: 'GPIO13', types: ['digital', 'pwm'], v: 3.3 },
    { pinId: 'GND_L', label: 'GND', types: ['ground'], v: 0 },
    { pinId: 'VIN', label: 'VIN (5V)', types: ['power_in'], v: 5.0 },
  ];

  leftRow.forEach((p, idx) => {
    pins.push({
      pinId: p.pinId,
      label: p.label,
      types: p.types,
      nominalVoltage: p.v ?? 3.3,
      maxVoltage: p.pinId === 'VIN' ? 5.5 : 3.6,
      maxCurrentMa: p.types.includes('ground') ? 250 : 40,
      position3d: [-17.78 + idx * 2.54, headerY, leftZ],
      position2d: { x: 0, y: 16 + idx * 17, side: 'left' },
    });
  });

  const rightRow: Array<{ pinId: string; label: string; types: PinDefinition['types']; v?: number }> = [
    { pinId: 'D23', label: 'GPIO23/MOSI', types: ['digital', 'spi_mosi'], v: 3.3 },
    { pinId: 'D22', label: 'GPIO22/SCL', types: ['digital', 'i2c_scl'], v: 3.3 },
    { pinId: 'TX0', label: 'TX0/GPIO1', types: ['digital', 'uart_tx'], v: 3.3 },
    { pinId: 'RX0', label: 'RX0/GPIO3', types: ['digital', 'uart_rx'], v: 3.3 },
    { pinId: 'D21', label: 'GPIO21/SDA', types: ['digital', 'i2c_sda'], v: 3.3 },
    { pinId: 'D19', label: 'GPIO19/MISO', types: ['digital', 'spi_miso'], v: 3.3 },
    { pinId: 'D18', label: 'GPIO18/SCK', types: ['digital', 'spi_sck'], v: 3.3 },
    { pinId: 'D5', label: 'GPIO5/SS', types: ['digital', 'spi_ss'], v: 3.3 },
    { pinId: 'TX2', label: 'GPIO17/TX2', types: ['digital', 'uart_tx'], v: 3.3 },
    { pinId: 'RX2', label: 'GPIO16/RX2', types: ['digital', 'uart_rx'], v: 3.3 },
    { pinId: 'D4', label: 'GPIO4', types: ['digital', 'pwm'], v: 3.3 },
    { pinId: 'D2', label: 'GPIO2 (LED)', types: ['digital', 'pwm'], v: 3.3 },
    { pinId: 'D15', label: 'GPIO15', types: ['digital', 'pwm'], v: 3.3 },
    { pinId: 'GND_R', label: 'GND', types: ['ground'], v: 0 },
    { pinId: '3V3', label: '3.3V', types: ['power_out'], v: 3.3 },
  ];

  rightRow.forEach((p, idx) => {
    pins.push({
      pinId: p.pinId,
      label: p.label,
      types: p.types,
      nominalVoltage: p.v ?? 3.3,
      maxVoltage: 3.6,
      maxCurrentMa: p.types.includes('power_out') ? 500 : 40,
      position3d: [-17.78 + idx * 2.54, headerY, rightZ],
      position2d: { x: 220, y: 16 + idx * 17, side: 'right' },
    });
  });

  return pins;
}

export const MVP_COMPONENT_CATALOG: readonly ComponentDefinition[] = [
  {
    schemaVersion: '1.0.0',
    id: 'mcu.arduino.uno_r3',
    name: 'Arduino Uno R3',
    category: 'microcontrollers',
    description:
      'ATmega328P 8-bit AVR microcontroller board operating at 16 MHz / 5V logic with 14 digital I/O (6 PWM), 6 analog inputs, and USB-UART serial.',
    manufacturer: 'Arduino',
    modelNumber: 'A000066',
    capabilityStatus: 'SIMULATABLE',
    supportedEngines: ['avr8js'],
    toolchainTarget: {
      fqbn: 'arduino:avr:uno',
      architecture: 'avr',
      mcu: 'atmega328p',
      clockHz: 16_000_000,
    },
    electrical: {
      operatingVoltage: 5.0,
      minVoltage: 4.5,
      maxVoltage: 5.5,
      maxCurrentMa: 200,
    },
    defaultProperties: {},
    pins: makeUnoPins(),
    model3d: {
      path: 'procedural://arduino-uno-r3',
      scale: [1, 1, 1],
      dimensionsMm: [68.6, 14.5, 53.4],
      isPlaceholder: false,
    },
    icon: 'cpu',
    documentation: 'Primary MVP target board backed by avr8js ATmega328P firmware execution.',
    simulationModelRef: 'avr8js/atmega328p',
  },
  {
    schemaVersion: '1.0.0',
    id: 'breadboard.full_830',
    name: 'Breadboard (830 Tie-Points)',
    category: 'breadboards',
    description:
      'Full-size solderless prototyping breadboard with dual power rails and 2.54 mm (0.1 inch) terminal strips.',
    manufacturer: 'Generic',
    modelNumber: 'MB-102',
    capabilityStatus: 'SIMULATABLE',
    supportedEngines: ['avr8js', 'circuit-core'],
    electrical: {
      maxVoltage: 30,
      maxCurrentMa: 1000,
    },
    defaultProperties: {},
    pins: makeBreadboardPins(),
    model3d: {
      path: 'procedural://breadboard-830',
      scale: [1, 1, 1],
      dimensionsMm: [165.1, 9.5, 54.5],
      isPlaceholder: false,
    },
    icon: 'grid',
    documentation: 'Power rails run horizontally; terminal columns a–e and f–j connect vertically.',
    simulationModelRef: 'circuit-core/breadboard',
  },
  {
    schemaVersion: '1.0.0',
    id: 'actuator.led.5mm',
    name: '5mm LED',
    category: 'actuators',
    description:
      'Standard 5mm through-hole light-emitting diode. Always place a series current-limiting resistor (e.g. 220 Ω on 5V GPIO).',
    manufacturer: 'Generic',
    modelNumber: 'LED-5MM',
    capabilityStatus: 'SIMULATABLE',
    supportedEngines: ['avr8js'],
    electrical: {
      forwardVoltage: 2.0,
      maxVoltage: 5.0,
      maxCurrentMa: 20,
    },
    defaultProperties: {
      color: 'red',
      forwardVoltage: 2.0,
      maxCurrentMa: 20,
    },
    pins: [
      {
        pinId: 'ANODE',
        label: 'Anode (+)',
        types: ['passive'],
        maxVoltage: 5.5,
        maxCurrentMa: 20,
        position3d: [-1.27, 1.0, 0],
        position2d: { x: 0, y: 20, side: 'left' },
      },
      {
        pinId: 'CATHODE',
        label: 'Cathode (-)',
        types: ['passive'],
        maxVoltage: 5.5,
        maxCurrentMa: 20,
        position3d: [1.27, 1.0, 0],
        position2d: { x: 100, y: 20, side: 'right' },
      },
    ],
    model3d: {
      path: 'procedural://led-5mm',
      scale: [1, 1, 1],
      dimensionsMm: [5.8, 16.0, 5.8],
      isPlaceholder: false,
    },
    icon: 'lightbulb',
    documentation: 'Anode (+) is the longer lead; Cathode (-) is adjacent to the flat rim.',
    simulationModelRef: 'models/led-5mm',
  },
  {
    schemaVersion: '1.0.0',
    id: 'passive.resistor.through_hole',
    name: 'Axial Resistor (1/4W)',
    category: 'passive-components',
    description:
      'Through-hole carbon/metal film resistor with automatic 4-band EIA color code rendering and current-limiting simulation.',
    manufacturer: 'Generic',
    modelNumber: 'CFR-25',
    capabilityStatus: 'SIMULATABLE',
    supportedEngines: ['avr8js', 'circuit-core', 'ngspice'],
    electrical: {
      defaultResistanceOhms: 220,
      maxVoltage: 250,
    },
    defaultProperties: {
      resistanceOhms: 220,
      tolerancePercent: 5,
      powerRatingWatts: 0.25,
    },
    pins: [
      {
        pinId: 'A',
        label: 'Lead A',
        types: ['passive'],
        position3d: [-7.62, 1.0, 0],
        position2d: { x: 0, y: 20, side: 'left' },
      },
      {
        pinId: 'B',
        label: 'Lead B',
        types: ['passive'],
        position3d: [7.62, 1.0, 0],
        position2d: { x: 100, y: 20, side: 'right' },
      },
    ],
    model3d: {
      path: 'procedural://resistor-axial',
      scale: [1, 1, 1],
      dimensionsMm: [16.0, 6.2, 3.2],
      isPlaceholder: false,
    },
    icon: 'resistor',
    documentation: 'Non-polarized current-limiting or voltage-divider resistor.',
    simulationModelRef: 'models/resistor',
  },
  {
    schemaVersion: '1.0.0',
    id: 'passive.pushbutton.tactile',
    name: 'Tactile Push Button (6mm)',
    category: 'passive-components',
    description:
      '4-pin momentary SPST tactile switch. Pins 1A–1B and 2A–2B are paired; pressing closes the contact.',
    manufacturer: 'Generic',
    modelNumber: 'B3F-1000',
    capabilityStatus: 'SIMULATABLE',
    supportedEngines: ['avr8js'],
    electrical: {
      maxVoltage: 24,
      maxCurrentMa: 50,
    },
    defaultProperties: {
      pressed: false,
    },
    pins: [
      {
        pinId: '1A',
        label: 'Pin 1A',
        types: ['passive'],
        position3d: [-3.81, 1.0, -2.54],
        position2d: { x: 0, y: 12, side: 'left' },
      },
      {
        pinId: '2A',
        label: 'Pin 2A',
        types: ['passive'],
        position3d: [3.81, 1.0, -2.54],
        position2d: { x: 100, y: 12, side: 'right' },
      },
      {
        pinId: '1B',
        label: 'Pin 1B',
        types: ['passive'],
        position3d: [-3.81, 1.0, 2.54],
        position2d: { x: 0, y: 36, side: 'left' },
      },
      {
        pinId: '2B',
        label: 'Pin 2B',
        types: ['passive'],
        position3d: [3.81, 1.0, 2.54],
        position2d: { x: 100, y: 36, side: 'right' },
      },
    ],
    model3d: {
      path: 'procedural://pushbutton-tactile',
      scale: [1, 1, 1],
      dimensionsMm: [8.0, 6.0, 6.4],
      isPlaceholder: false,
    },
    icon: 'toggle',
    documentation: 'Use with INPUT_PULLUP or external 10 kΩ pull-down resistor on Arduino GPIO.',
    simulationModelRef: 'models/pushbutton',
  },
  {
    schemaVersion: '1.0.0',
    id: 'passive.potentiometer.10k',
    name: 'Rotary Potentiometer (10kΩ)',
    category: 'passive-components',
    description:
      'Linear B10K 3-terminal rotary potentiometer outputting a variable analog voltage on the center wiper pin.',
    manufacturer: 'Generic',
    modelNumber: 'WH148-B10K',
    capabilityStatus: 'SIMULATABLE',
    supportedEngines: ['avr8js'],
    electrical: {
      defaultResistanceOhms: 10000,
      maxVoltage: 20,
    },
    defaultProperties: {
      resistanceOhms: 10000,
      position: 0.5,
    },
    pins: [
      {
        pinId: 'VCC',
        label: 'Terminal 1 (VCC)',
        types: ['passive'],
        position3d: [-2.54, 1.0, 6.35],
        position2d: { x: 0, y: 10, side: 'left' },
      },
      {
        pinId: 'WIPER',
        label: 'Wiper (OUT)',
        types: ['analog', 'passive'],
        position3d: [0, 1.0, 6.35],
        position2d: { x: 100, y: 24, side: 'right' },
      },
      {
        pinId: 'GND',
        label: 'Terminal 3 (GND)',
        types: ['passive'],
        position3d: [2.54, 1.0, 6.35],
        position2d: { x: 0, y: 38, side: 'left' },
      },
    ],
    model3d: {
      path: 'procedural://potentiometer-10k',
      scale: [1, 1, 1],
      dimensionsMm: [16.5, 22.0, 16.5],
      isPlaceholder: false,
    },
    icon: 'gauge',
    documentation: 'Connect outer terminals to 5V and GND and wiper to Arduino A0–A5.',
    simulationModelRef: 'models/potentiometer',
  },
  {
    schemaVersion: '1.0.0',
    id: 'actuators.servo.sg90',
    name: 'Micro Servo Motor (SG90)',
    category: 'actuators',
    description:
      '9g 180-degree hobby servo controlled by 50 Hz PWM pulse width (1.0 ms = 0°, 1.5 ms = 90°, 2.0 ms = 180°).',
    manufacturer: 'TowerPro',
    modelNumber: 'SG90',
    capabilityStatus: 'SIMULATABLE',
    supportedEngines: ['avr8js'],
    electrical: {
      operatingVoltage: 5.0,
      minVoltage: 4.8,
      maxVoltage: 6.0,
      maxCurrentMa: 250,
    },
    defaultProperties: {
      angleDeg: 90,
    },
    pins: [
      {
        pinId: 'GND',
        label: 'GND (Brown)',
        types: ['ground'],
        nominalVoltage: 0,
        maxVoltage: 0.3,
        position3d: [-2.54, 1.0, 6.35],
        position2d: { x: 0, y: 12, side: 'left' },
      },
      {
        pinId: 'VCC',
        label: '5V (Red)',
        types: ['power_in'],
        nominalVoltage: 5.0,
        maxVoltage: 6.0,
        position3d: [0, 1.0, 6.35],
        position2d: { x: 0, y: 26, side: 'left' },
      },
      {
        pinId: 'SIG',
        label: 'PWM (Orange)',
        types: ['pwm', 'digital'],
        nominalVoltage: 5.0,
        maxVoltage: 5.5,
        position3d: [2.54, 1.0, 6.35],
        position2d: { x: 0, y: 40, side: 'left' },
      },
    ],
    model3d: {
      path: 'procedural://servo-sg90',
      scale: [1, 1, 1],
      dimensionsMm: [22.5, 22.7, 11.8],
      isPlaceholder: false,
    },
    icon: 'cog',
    documentation: 'Connect SIG to a PWM/digital pin (e.g. D9) using Arduino Servo library.',
    simulationModelRef: 'models/servo-sg90',
  },
  {
    schemaVersion: '1.0.0',
    id: 'actuator.buzzer.piezo',
    name: 'Piezo Buzzer (Active/Passive)',
    category: 'actuators',
    description:
      '5V piezoelectric acoustic transducer driven by Arduino tone() or digital GPIO oscillation.',
    manufacturer: 'Generic',
    modelNumber: 'PKM17EPP',
    capabilityStatus: 'SIMULATABLE',
    supportedEngines: ['avr8js'],
    electrical: {
      operatingVoltage: 5.0,
      maxVoltage: 12.0,
      maxCurrentMa: 30,
    },
    defaultProperties: {
      frequencyHz: 0,
    },
    pins: [
      {
        pinId: 'POS',
        label: 'Signal (+)',
        types: ['passive'],
        maxVoltage: 12.0,
        position3d: [-2.54, 1.0, 0],
        position2d: { x: 0, y: 16, side: 'left' },
      },
      {
        pinId: 'NEG',
        label: 'GND (-)',
        types: ['passive'],
        maxVoltage: 12.0,
        position3d: [2.54, 1.0, 0],
        position2d: { x: 100, y: 16, side: 'right' },
      },
    ],
    model3d: {
      path: 'procedural://buzzer-piezo',
      scale: [1, 1, 1],
      dimensionsMm: [12.0, 9.5, 12.0],
      isPlaceholder: false,
    },
    icon: 'volume',
    documentation: 'Drive POS with tone(pin, freq) and tie NEG to GND.',
    simulationModelRef: 'models/buzzer-piezo',
  },
  {
    schemaVersion: '1.0.0',
    id: 'actuator.rgb_led.common_cathode',
    name: 'RGB LED (5mm Common Cathode)',
    category: 'actuators',
    description:
      '4-pin 5mm RGB LED with independent Red, Green, and Blue anodes sharing a common cathode (-).',
    manufacturer: 'Generic',
    modelNumber: 'RGB-5MM-CC',
    capabilityStatus: 'SIMULATABLE',
    supportedEngines: ['avr8js'],
    electrical: {
      forwardVoltage: 2.2,
      maxVoltage: 5.0,
      maxCurrentMa: 20,
    },
    defaultProperties: {
      maxCurrentMa: 20,
    },
    pins: [
      {
        pinId: 'R',
        label: 'Red Anode',
        types: ['passive'],
        maxVoltage: 5.5,
        position3d: [-3.81, 1.0, 0],
        position2d: { x: 0, y: 10, side: 'left' },
      },
      {
        pinId: 'CATHODE',
        label: 'Common GND (-)',
        types: ['passive'],
        maxVoltage: 5.5,
        position3d: [-1.27, 1.0, 0],
        position2d: { x: 0, y: 24, side: 'left' },
      },
      {
        pinId: 'G',
        label: 'Green Anode',
        types: ['passive'],
        maxVoltage: 5.5,
        position3d: [1.27, 1.0, 0],
        position2d: { x: 0, y: 38, side: 'left' },
      },
      {
        pinId: 'B',
        label: 'Blue Anode',
        types: ['passive'],
        maxVoltage: 5.5,
        position3d: [3.81, 1.0, 0],
        position2d: { x: 0, y: 52, side: 'left' },
      },
    ],
    model3d: {
      path: 'procedural://rgb-led-5mm',
      scale: [1, 1, 1],
      dimensionsMm: [6.0, 16.0, 6.0],
      isPlaceholder: false,
    },
    icon: 'lightbulb',
    documentation: 'Use individual 220 Ω resistors on R, G, and B channels; connect CATHODE to GND.',
    simulationModelRef: 'models/rgb-led',
  },
  {
    schemaVersion: '1.0.0',
    id: 'sensors.ultrasonic.hc_sr04',
    name: 'Ultrasonic Sensor (HC-SR04)',
    category: 'sensors',
    description:
      '5V ultrasonic distance sensor (2–400 cm) generating an ECHO pulse proportional to target distance (~58 µs/cm) upon a 10 µs TRIG pulse.',
    manufacturer: 'Generic',
    modelNumber: 'HC-SR04',
    capabilityStatus: 'SIMULATABLE',
    supportedEngines: ['avr8js'],
    electrical: {
      operatingVoltage: 5.0,
      minVoltage: 4.5,
      maxVoltage: 5.5,
      maxCurrentMa: 15,
    },
    defaultProperties: {
      distanceCm: 42,
    },
    pins: [
      {
        pinId: 'VCC',
        label: 'VCC (5V)',
        types: ['power_in'],
        nominalVoltage: 5.0,
        maxVoltage: 5.5,
        position3d: [-3.81, 1.0, 7.62],
        position2d: { x: 0, y: 10, side: 'left' },
      },
      {
        pinId: 'TRIG',
        label: 'TRIG',
        types: ['digital'],
        nominalVoltage: 5.0,
        maxVoltage: 5.5,
        position3d: [-1.27, 1.0, 7.62],
        position2d: { x: 0, y: 24, side: 'left' },
      },
      {
        pinId: 'ECHO',
        label: 'ECHO',
        types: ['digital'],
        nominalVoltage: 5.0,
        maxVoltage: 5.5,
        position3d: [1.27, 1.0, 7.62],
        position2d: { x: 0, y: 38, side: 'left' },
      },
      {
        pinId: 'GND',
        label: 'GND',
        types: ['ground'],
        nominalVoltage: 0,
        maxVoltage: 0.3,
        position3d: [3.81, 1.0, 7.62],
        position2d: { x: 0, y: 52, side: 'left' },
      },
    ],
    model3d: {
      path: 'procedural://hc-sr04',
      scale: [1, 1, 1],
      dimensionsMm: [45.0, 20.0, 15.0],
      isPlaceholder: false,
    },
    icon: 'radar',
    documentation: 'Send >=10 us HIGH on TRIG; read ECHO pulseIn() duration divided by 58 for cm.',
    simulationModelRef: 'models/hc-sr04',
  },
  {
    schemaVersion: '1.0.0',
    id: 'mcu.espressif.esp32_devkit',
    name: 'ESP32 DevKit v1 (30-Pin)',
    category: 'microcontrollers',
    description:
      'Dual-core 240 MHz 3.3V Wi-Fi & Bluetooth BLE development board (ESP-WROOM-32) with USB-C, 30 gold pin headers, and onboard GPIO2 blue LED.',
    manufacturer: 'Espressif Systems',
    modelNumber: 'ESP32-WROOM-32',
    capabilityStatus: 'VISUAL_ONLY',
    capabilityNotes:
      'Full 3D hardware & 2D schematic pinout ready. External Espressif QEMU execution requires QEMU installation.',
    supportedEngines: ['qemu-esp32'],
    toolchainTarget: {
      fqbn: 'esp32:esp32:esp32',
      architecture: 'xtensa',
      mcu: 'esp32',
      clockHz: 240_000_000,
    },
    electrical: {
      operatingVoltage: 3.3,
      minVoltage: 3.0,
      maxVoltage: 3.6,
      maxCurrentMa: 500,
    },
    defaultProperties: {},
    pins: makeEsp32DevKitPins(),
    model3d: {
      path: 'procedural://esp32-devkit-v1',
      scale: [1, 1, 1],
      dimensionsMm: [55.0, 12.5, 28.0],
      isPlaceholder: false,
    },
    icon: 'cpu',
    documentation:
      '3.3V logic microcontroller. Connect LEDs via 220 Ω resistor to GPIO2 or GPIO4. Do not apply 5V directly to GPIO pins.',
  },
];

export const MVP_COMPONENT_MAP: ReadonlyMap<string, ComponentDefinition> = new Map(
  MVP_COMPONENT_CATALOG.map((def) => [def.id, def])
);

export function getComponentDefinition(componentId: string): ComponentDefinition | undefined {
  return MVP_COMPONENT_MAP.get(componentId);
}
