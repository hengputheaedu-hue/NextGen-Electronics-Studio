/**
 * Real End-to-End MVP Integration Test for NEXTGEN Electronics Studio.
 *
 * ZERO MOCKS:
 *  1. Locates the real `arduino-cli` binary on Windows.
 *  2. Compiles a real Arduino Uno Blink + Serial C++ sketch via `execFileSync` (no shell).
 *  3. Verifies a deliberately invalid C++ sketch fails compilation with non-zero exit code.
 *  4. Spawns the real isolated Node.js `avr8-worker` child process over stdio NDJSON.
 *  5. Runs the compiled `.ino.hex` against the canonical Uno + 220 Ohm Resistor + 5mm Red LED circuit.
 *  6. Asserts real D13 GPIO HIGH/LOW, real Ohm's law LED lit/current (~13.64 mA) & unlit,
 *     and real USART0 serial output ("LED ON" & "LED OFF").
 *  7. Verifies pause, resume, reset (simTimeUs reset), stop, and dispose clean exit (code 0, empty stderr).
 *  8. Cleans up temporary artifacts and ensures zero orphan processes.
 */

import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const WORKER_SCRIPT = path.resolve(REPO_ROOT, 'simulation', 'workers', 'src', 'index.mjs');

const BLINK_SERIAL_SKETCH = `#include <Arduino.h>
void setup() {
  pinMode(13, OUTPUT);
  Serial.begin(9600);
}
void loop() {
  digitalWrite(13, HIGH);
  Serial.println("LED ON");
  delay(100);
  digitalWrite(13, LOW);
  Serial.println("LED OFF");
  delay(100);
}
`;

const INVALID_SKETCH = `void setup() { syntax_error_here }
void loop() {}
`;

/**
 * Locate the real `arduino-cli` binary on Windows (and POSIX fallback) without shell interpolation.
 *
 * @returns {string}
 */
function locateArduinoCli() {
  const candidates = [];

  // 1. Search PATH directly without invoking cmd.exe / shell
  const pathEnv = process.env.PATH || process.env.Path || '';
  const pathEntries = pathEnv.split(path.delimiter).filter(Boolean);
  const exeNames = process.platform === 'win32' ? ['arduino-cli.exe', 'arduino-cli'] : ['arduino-cli'];

  for (const dir of pathEntries) {
    for (const exe of exeNames) {
      candidates.push(path.join(dir, exe));
    }
  }

  // 2. Well-known Windows installation paths
  const localAppData = process.env.LOCALAPPDATA || '';
  if (localAppData) {
    candidates.push(path.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'arduino-cli.exe'));
    candidates.push(path.join(localAppData, 'Programs', 'Arduino CLI', 'arduino-cli.exe'));
  }
  candidates.push('C:\\Program Files\\Arduino CLI\\arduino-cli.exe');

  const seen = new Set();
  for (const candidate of candidates) {
    const normalized = path.normalize(candidate);
    const key = process.platform === 'win32' ? normalized.toLowerCase() : normalized;
    if (seen.has(key)) continue;
    seen.add(key);

    try {
      if (fs.existsSync(normalized) && fs.statSync(normalized).isFile()) {
        return normalized;
      }
    } catch {
      // Ignore inaccessible path entries
    }
  }

  throw new Error(
    `Could not locate real arduino-cli executable. Checked PATH and standard Windows locations.`
  );
}

/**
 * Canonical MVP component definitions matching packages/component-schema/src/mvpCatalog.ts
 * for Arduino Uno R3, Axial Resistor (1/4W), and 5mm LED.
 */
function buildCanonicalMvpComponentDefs() {
  return [
    {
      schemaVersion: '1.0.0',
      id: 'mcu.arduino.uno_r3',
      name: 'Arduino Uno R3',
      category: 'microcontrollers',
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
      pins: [
        { pinId: 'AREF', label: 'AREF', types: ['analog'], nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'GND_TOP', label: 'GND', types: ['ground'], nominalVoltage: 0, maxVoltage: 5.5, maxCurrentMa: 200 },
        { pinId: 'D13', label: 'D13', types: ['digital', 'spi_sck'], avrPort: { port: 'B', bit: 5 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'D12', label: 'D12', types: ['digital', 'spi_miso'], avrPort: { port: 'B', bit: 4 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'D11', label: 'D11', types: ['digital', 'pwm', 'spi_mosi'], avrPort: { port: 'B', bit: 3 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'D10', label: 'D10', types: ['digital', 'pwm', 'spi_ss'], avrPort: { port: 'B', bit: 2 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'D9', label: 'D9', types: ['digital', 'pwm'], avrPort: { port: 'B', bit: 1 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'D8', label: 'D8', types: ['digital'], avrPort: { port: 'B', bit: 0 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'D7', label: 'D7', types: ['digital'], avrPort: { port: 'D', bit: 7 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'D6', label: 'D6', types: ['digital', 'pwm'], avrPort: { port: 'D', bit: 6 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'D5', label: 'D5', types: ['digital', 'pwm'], avrPort: { port: 'D', bit: 5 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'D4', label: 'D4', types: ['digital'], avrPort: { port: 'D', bit: 4 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'D3', label: 'D3', types: ['digital', 'pwm'], avrPort: { port: 'D', bit: 3 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'D2', label: 'D2', types: ['digital'], avrPort: { port: 'D', bit: 2 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'D1', label: 'D1/TX', types: ['digital', 'uart_tx'], avrPort: { port: 'D', bit: 1 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'D0', label: 'D0/RX', types: ['digital', 'uart_rx'], avrPort: { port: 'D', bit: 0 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'RESET', label: 'RESET', types: ['digital'], nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 500 },
        { pinId: '3V3', label: '3.3V', types: ['power_out'], nominalVoltage: 3.3, maxVoltage: 3.6, maxCurrentMa: 500 },
        { pinId: '5V', label: '5V', types: ['power_out'], nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 500 },
        { pinId: 'GND_1', label: 'GND', types: ['ground'], nominalVoltage: 0, maxVoltage: 0.3, maxCurrentMa: 500 },
        { pinId: 'GND_2', label: 'GND', types: ['ground'], nominalVoltage: 0, maxVoltage: 0.3, maxCurrentMa: 500 },
        { pinId: 'VIN', label: 'VIN', types: ['power_in'], nominalVoltage: 9, maxVoltage: 12, maxCurrentMa: 500 },
        { pinId: 'A0', label: 'A0', types: ['analog', 'digital'], avrPort: { port: 'C', bit: 0 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'A1', label: 'A1', types: ['analog', 'digital'], avrPort: { port: 'C', bit: 1 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'A2', label: 'A2', types: ['analog', 'digital'], avrPort: { port: 'C', bit: 2 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'A3', label: 'A3', types: ['analog', 'digital'], avrPort: { port: 'C', bit: 3 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'A4', label: 'A4', types: ['analog', 'digital', 'i2c_sda'], avrPort: { port: 'C', bit: 4 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
        { pinId: 'A5', label: 'A5', types: ['analog', 'digital', 'i2c_scl'], avrPort: { port: 'C', bit: 5 }, nominalVoltage: 5, maxVoltage: 5.5, maxCurrentMa: 40 },
      ],
    },
    {
      schemaVersion: '1.0.0',
      id: 'passive.resistor.through_hole',
      name: 'Axial Resistor (1/4W)',
      category: 'passive-components',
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
        { pinId: 'A', label: 'Lead A', types: ['passive'] },
        { pinId: 'B', label: 'Lead B', types: ['passive'] },
      ],
    },
    {
      schemaVersion: '1.0.0',
      id: 'actuator.led.5mm',
      name: '5mm LED',
      category: 'actuators',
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
        { pinId: 'ANODE', label: 'Anode (+)', types: ['passive'], maxVoltage: 5.5, maxCurrentMa: 20 },
        { pinId: 'CATHODE', label: 'Cathode (-)', types: ['passive'], maxVoltage: 5.5, maxCurrentMa: 20 },
      ],
    },
  ];
}

/**
 * Canonical Blink circuit: Arduino Uno D13 -> 220 Ohm Resistor -> 5mm Red LED -> GND_1.
 */
function buildCanonicalBlinkCircuit() {
  return {
    schemaVersion: '1.0.0',
    units: 'mm',
    components: [
      {
        instanceId: 'mcu-1',
        componentId: 'mcu.arduino.uno_r3',
        label: 'U1',
        properties: {},
      },
      {
        instanceId: 'res-1',
        componentId: 'passive.resistor.through_hole',
        label: 'R1',
        properties: { resistanceOhms: 220, tolerancePercent: 5, powerRatingWatts: 0.25 },
      },
      {
        instanceId: 'led-1',
        componentId: 'actuator.led.5mm',
        label: 'D1',
        properties: { color: 'red', forwardVoltage: 2.0, maxCurrentMa: 20 },
      },
    ],
    connections: [
      {
        connectionId: 'wire-d13-res',
        from: { instanceId: 'mcu-1', pinId: 'D13' },
        to: { instanceId: 'res-1', pinId: 'A' },
      },
      {
        connectionId: 'wire-res-led',
        from: { instanceId: 'res-1', pinId: 'B' },
        to: { instanceId: 'led-1', pinId: 'ANODE' },
      },
      {
        connectionId: 'wire-led-gnd',
        from: { instanceId: 'led-1', pinId: 'CATHODE' },
        to: { instanceId: 'mcu-1', pinId: 'GND_1' },
      },
    ],
  };
}

async function runMvpE2E() {
  const testStartMs = Date.now();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nextgen-mvp-e2e-'));
  let worker = null;

  console.log('=== NEXTGEN Electronics Studio — Real End-to-End MVP Integration Test ===');
  console.log(`Temporary workspace: ${tmpDir}`);

  try {
    // -------------------------------------------------------------------------
    // 1. Locate real arduino-cli executable
    // -------------------------------------------------------------------------
    const arduinoCliPath = locateArduinoCli();
    console.log(`[PASS] Step 1: Located real arduino-cli at: ${arduinoCliPath}`);

    const versionOut = execFileSync(arduinoCliPath, ['version'], {
      encoding: 'utf8',
      timeout: 15_000,
      windowsHide: true,
    }).trim();
    console.log(`       arduino-cli version: ${versionOut}`);

    // -------------------------------------------------------------------------
    // 2. Create temporary portable project directory with canonical Blink + Serial sketch
    // -------------------------------------------------------------------------
    const validSketchDir = path.join(tmpDir, 'blink_serial');
    const validOutDir = path.join(tmpDir, 'build_valid');
    fs.mkdirSync(validSketchDir, { recursive: true });
    fs.mkdirSync(validOutDir, { recursive: true });

    const validInoPath = path.join(validSketchDir, 'blink_serial.ino');
    fs.writeFileSync(validInoPath, BLINK_SERIAL_SKETCH, 'utf8');
    console.log(`[PASS] Step 2: Wrote canonical Blink + Serial sketch to ${validInoPath}`);

    // -------------------------------------------------------------------------
    // 3. Real arduino-cli compile (no shell interpolation)
    // -------------------------------------------------------------------------
    const compileStartMs = Date.now();
    const compileStdout = execFileSync(
      arduinoCliPath,
      [
        'compile',
        '--fqbn',
        'arduino:avr:uno',
        '--output-dir',
        validOutDir,
        '--format',
        'json',
        validSketchDir,
      ],
      {
        encoding: 'utf8',
        timeout: 120_000,
        windowsHide: true,
      }
    );
    const compileDurationMs = Date.now() - compileStartMs;

    const compileJson = JSON.parse(compileStdout);
    assert.equal(
      compileJson.success,
      true,
      `Expected arduino-cli JSON success=true, got: ${compileStdout}`
    );

    const outFiles = fs.readdirSync(validOutDir);
    const hexFilename = outFiles.find(
      (f) => f.endsWith('.ino.hex') && !f.includes('with_bootloader')
    );
    assert.ok(
      hexFilename,
      `Expected compiled .ino.hex artifact in ${validOutDir}, found: ${outFiles.join(', ')}`
    );

    const hexPath = path.join(validOutDir, hexFilename);
    const hexStat = fs.statSync(hexPath);
    const hexContent = fs.readFileSync(hexPath, 'utf8');
    assert.ok(hexStat.size > 100, `Expected non-trivial .ino.hex file, got ${hexStat.size} bytes`);
    assert.ok(hexContent.startsWith(':'), 'Compiled .ino.hex must start with Intel HEX record ":"');
    assert.ok(hexContent.includes(':00000001FF'), 'Compiled .ino.hex must contain Intel HEX EOF record');

    console.log(
      `[PASS] Step 3: Compiled Blink + Serial sketch in ${compileDurationMs} ms -> ${hexFilename} (${hexStat.size} bytes)`
    );

    // -------------------------------------------------------------------------
    // 4. Negative compiler test: deliberately invalid C++ sketch must fail non-zero
    // -------------------------------------------------------------------------
    const invalidSketchDir = path.join(tmpDir, 'invalid_sketch');
    const invalidOutDir = path.join(tmpDir, 'build_invalid');
    fs.mkdirSync(invalidSketchDir, { recursive: true });
    fs.mkdirSync(invalidOutDir, { recursive: true });
    fs.writeFileSync(path.join(invalidSketchDir, 'invalid_sketch.ino'), INVALID_SKETCH, 'utf8');

    let invalidExitCode = 0;
    let invalidCompilerOutput = '';
    try {
      execFileSync(
        arduinoCliPath,
        [
          'compile',
          '--fqbn',
          'arduino:avr:uno',
          '--output-dir',
          invalidOutDir,
          '--format',
          'json',
          invalidSketchDir,
        ],
        {
          encoding: 'utf8',
          timeout: 60_000,
          windowsHide: true,
        }
      );
    } catch (err) {
      invalidExitCode = typeof err.status === 'number' ? err.status : 1;
      invalidCompilerOutput = `${err.stdout || ''}\n${err.stderr || ''}`.trim();
    }

    assert.notEqual(
      invalidExitCode,
      0,
      'Deliberately invalid C++ sketch MUST fail compilation with non-zero exit code!'
    );
    assert.match(
      invalidCompilerOutput,
      /syntax_error_here|error|not declared/i,
      `Expected real compiler diagnostic mentioning syntax_error_here, got: ${invalidCompilerOutput.slice(0, 500)}`
    );
    const invalidHexFiles = fs.readdirSync(invalidOutDir).filter((f) => f.endsWith('.hex'));
    assert.equal(invalidHexFiles.length, 0, 'Invalid sketch must not produce any .hex artifact');
    console.log(
      `[PASS] Step 4: Invalid C++ sketch properly rejected by real compiler (exit code ${invalidExitCode})`
    );

    // -------------------------------------------------------------------------
    // 5. Spawn isolated avr8-worker child process over stdio NDJSON
    // -------------------------------------------------------------------------
    assert.ok(fs.existsSync(WORKER_SCRIPT), `Worker entry script missing: ${WORKER_SCRIPT}`);

    worker = spawn(process.execPath, [WORKER_SCRIPT], {
      cwd: REPO_ROOT,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    const events = [];
    let stdoutBuffer = '';
    let stderrBuffer = '';
    const waiters = [];

    const checkWaiters = () => {
      for (let i = waiters.length - 1; i >= 0; i--) {
        const w = waiters[i];
        for (let idx = w.fromIndex; idx < events.length; idx++) {
          if (w.predicate(events[idx], idx)) {
            clearTimeout(w.timer);
            waiters.splice(i, 1);
            w.resolve({ event: events[idx], index: idx });
            break;
          }
        }
      }
    };

    worker.stdout.on('data', (chunk) => {
      stdoutBuffer += chunk.toString('utf8');
      const lines = stdoutBuffer.split('\n');
      stdoutBuffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        let parsed;
        try {
          parsed = JSON.parse(trimmed);
        } catch (err) {
          throw new Error(`Non-JSON line emitted on worker stdout: ${trimmed} (${err.message})`);
        }
        events.push(parsed);
      }
      checkWaiters();
    });

    worker.stderr.on('data', (chunk) => {
      stderrBuffer += chunk.toString('utf8');
    });

    const sendCommand = (cmd) => {
      assert.ok(worker && worker.stdin.writable, 'Worker stdin must be writable');
      worker.stdin.write(`${JSON.stringify(cmd)}\n`);
    };

    const waitForEvent = (predicate, { fromIndex = 0, timeoutMs = 15_000, description = 'event' } = {}) =>
      new Promise((resolve, reject) => {
        for (let idx = fromIndex; idx < events.length; idx++) {
          if (predicate(events[idx], idx)) {
            resolve({ event: events[idx], index: idx });
            return;
          }
        }
        const timer = setTimeout(() => {
          const idx = waiters.findIndex((w) => w.timer === timer);
          if (idx >= 0) waiters.splice(idx, 1);
          reject(
            new Error(
              `Timed out after ${timeoutMs} ms waiting for ${description}. Total events: ${events.length}, stderr: "${stderrBuffer}"`
            )
          );
        }, timeoutMs);
        waiters.push({ predicate, fromIndex, resolve, reject, timer });
      });

    // Verify stdio ping/pong liveness
    sendCommand({ id: 'cmd-ping', type: 'ping', timestampMs: 12345 });
    const { event: pongEvt } = await waitForEvent((e) => e.type === 'pong', {
      description: 'pong',
    });
    assert.equal(pongEvt.timestampMs, 12345);
    console.log(`[PASS] Step 5: Spawned isolated avr8-worker (PID ${worker.pid}) and verified ping/pong`);

    // -------------------------------------------------------------------------
    // 6. Initialize worker with real .ino.hex + canonical circuit + MVP catalog defs
    // -------------------------------------------------------------------------
    const sessionId = 'mvp-e2e-blink-serial';
    const initCursor = events.length;
    sendCommand({
      id: 'cmd-init',
      type: 'initialize',
      payload: {
        sessionId,
        boardId: 'mcu.arduino.uno_r3',
        mcu: 'atmega328p',
        clockHz: 16_000_000,
        firmwareHexPath: hexPath,
        circuitJson: buildCanonicalBlinkCircuit(),
        componentDefsJson: buildCanonicalMvpComponentDefs(),
        serialBaudRate: 9600,
      },
    });

    const { event: initAck } = await waitForEvent(
      (e) => e.type === 'ack' && e.commandId === 'cmd-init',
      { fromIndex: initCursor, description: 'initialize ack' }
    );
    assert.equal(initAck.ok, true, `initialize failed: ${initAck.error}`);

    const { event: initStatus } = await waitForEvent(
      (e) => e.type === 'status' && e.state === 'initialized',
      { fromIndex: initCursor, description: 'initialized status' }
    );
    assert.equal(initStatus.simTimeUs, 0);

    const { event: loadedDiag } = await waitForEvent(
      (e) => e.type === 'diagnostic' && e.code === 'FIRMWARE_LOADED',
      { fromIndex: initCursor, description: 'FIRMWARE_LOADED diagnostic' }
    );
    console.log(`[PASS] Step 6: Initialized worker -> ${loadedDiag.message}`);

    // -------------------------------------------------------------------------
    // 7. Start simulation & verify real D13 HIGH/LOW, LED Ohm's law current, and USART0 serial
    // -------------------------------------------------------------------------
    const startCursor = events.length;
    sendCommand({ id: 'cmd-start', type: 'start' });

    const { event: startAck } = await waitForEvent(
      (e) => e.type === 'ack' && e.commandId === 'cmd-start',
      { fromIndex: startCursor, description: 'start ack' }
    );
    assert.equal(startAck.ok, true);

    await waitForEvent((e) => e.type === 'status' && e.state === 'running', {
      fromIndex: startCursor,
      description: 'running status',
    });

    // Observe real transitions across state_frame & serial_tx events
    let seenD13High = null;
    let seenD13LowAfterHigh = null;
    let seenLedLit = null;
    let seenLedOffAfterLit = null;
    let serialTranscript = '';
    let scanIndex = startCursor;

    const observeDeadline = Date.now() + 20_000;
    while (Date.now() < observeDeadline) {
      while (scanIndex < events.length) {
        const evt = events[scanIndex++];
        if (evt.type === 'serial_tx' && typeof evt.data === 'string') {
          serialTranscript += evt.data;
        } else if (evt.type === 'state_frame') {
          const d13 = evt.gpio?.D13;
          const led = evt.peripherals?.['led-1']?.state;

          if (d13 && d13.direction === 'output') {
            if (!seenD13High && d13.level === 1 && d13.voltage >= 4.5) {
              seenD13High = { simTimeUs: evt.simTimeUs, ...d13 };
            } else if (seenD13High && !seenD13LowAfterHigh && d13.level === 0 && d13.voltage <= 0.5) {
              seenD13LowAfterHigh = { simTimeUs: evt.simTimeUs, ...d13 };
            }
          }

          if (led) {
            if (!seenLedLit && led.lit === true && led.currentMa >= 10 && led.currentMa <= 18) {
              seenLedLit = { simTimeUs: evt.simTimeUs, ...led };
            } else if (seenLedLit && !seenLedOffAfterLit && led.lit === false) {
              seenLedOffAfterLit = { simTimeUs: evt.simTimeUs, ...led };
            }
          }
        }
      }

      const hasLedOnSerial = serialTranscript.includes('LED ON');
      const hasLedOffSerial = serialTranscript.includes('LED OFF');

      if (
        seenD13High &&
        seenD13LowAfterHigh &&
        seenLedLit &&
        seenLedOffAfterLit &&
        hasLedOnSerial &&
        hasLedOffSerial
      ) {
        break;
      }

      await new Promise((r) => setTimeout(r, 25));
    }

    const serialLines = serialTranscript
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    assert.ok(seenD13High, 'Expected real D13 GPIO HIGH (level === 1, voltage >= 4.5)');
    assert.ok(seenD13LowAfterHigh, 'Expected real D13 GPIO LOW transition (level === 0, voltage <= 0.5)');
    assert.ok(
      seenLedLit,
      'Expected real led-1 peripheral lit === true with currentMa in [10, 18] mA'
    );
    assert.ok(
      seenLedLit.currentMa >= 10 && seenLedLit.currentMa <= 18,
      `Expected LED currentMa between 10 and 18 mA, got ${seenLedLit.currentMa}`
    );
    assert.equal(seenLedLit.overCurrent, false, 'LED with 220 Ohm resistor should not be over-current');
    assert.ok(seenLedOffAfterLit, 'Expected real led-1 peripheral transition to lit === false');
    assert.equal(seenLedOffAfterLit.currentMa, 0, 'Unlit LED should draw 0 mA');
    assert.ok(
      serialLines.includes('LED ON'),
      `Expected USART0 serial output to contain "LED ON", got lines: ${JSON.stringify(serialLines)}`
    );
    assert.ok(
      serialLines.includes('LED OFF'),
      `Expected USART0 serial output to contain "LED OFF", got lines: ${JSON.stringify(serialLines)}`
    );

    console.log(
      `[PASS] Step 7: Real firmware execution verified:` +
        `\n       D13 HIGH: level=${seenD13High.level}, voltage=${seenD13High.voltage}V @ ${seenD13High.simTimeUs} us` +
        `\n       D13 LOW : level=${seenD13LowAfterHigh.level}, voltage=${seenD13LowAfterHigh.voltage}V @ ${seenD13LowAfterHigh.simTimeUs} us` +
        `\n       LED LIT : lit=${seenLedLit.lit}, currentMa=${seenLedLit.currentMa} mA, brightness=${seenLedLit.brightness}, R=${seenLedLit.totalResistanceOhms} Ohm` +
        `\n       LED OFF : lit=${seenLedOffAfterLit.lit}, currentMa=${seenLedOffAfterLit.currentMa} mA` +
        `\n       USART0  : ${JSON.stringify(serialLines)}`
    );

    // -------------------------------------------------------------------------
    // 8. Lifecycle controls: pause -> resume -> reset -> stop -> dispose
    // -------------------------------------------------------------------------
    // 8a. Pause
    const pauseCursor = events.length;
    sendCommand({ id: 'cmd-pause', type: 'pause' });
    const { event: pauseAck } = await waitForEvent(
      (e) => e.type === 'ack' && e.commandId === 'cmd-pause',
      { fromIndex: pauseCursor, description: 'pause ack' }
    );
    assert.equal(pauseAck.ok, true);
    const { event: pauseStatus } = await waitForEvent(
      (e) => e.type === 'status' && e.state === 'paused',
      { fromIndex: pauseCursor, description: 'paused status' }
    );
    assert.ok(pauseStatus.simTimeUs > 0, `Expected non-zero simTimeUs at pause, got ${pauseStatus.simTimeUs}`);

    // 8b. Resume
    const resumeCursor = events.length;
    sendCommand({ id: 'cmd-resume', type: 'resume' });
    const { event: resumeAck } = await waitForEvent(
      (e) => e.type === 'ack' && e.commandId === 'cmd-resume',
      { fromIndex: resumeCursor, description: 'resume ack' }
    );
    assert.equal(resumeAck.ok, true);
    await waitForEvent((e) => e.type === 'status' && e.state === 'running', {
      fromIndex: resumeCursor,
      description: 'resumed running status',
    });
    const { event: postResumeFrame } = await waitForEvent(
      (e) => e.type === 'state_frame' && e.simTimeUs > pauseStatus.simTimeUs,
      { fromIndex: resumeCursor, description: 'advancing state_frame after resume' }
    );

    // 8c. Reset
    const simTimeBeforeReset = postResumeFrame.simTimeUs;
    const resetCursor = events.length;
    sendCommand({ id: 'cmd-reset', type: 'reset' });
    const { event: resetAck } = await waitForEvent(
      (e) => e.type === 'ack' && e.commandId === 'cmd-reset',
      { fromIndex: resetCursor, description: 'reset ack' }
    );
    assert.equal(resetAck.ok, true);
    const { event: resetStatus } = await waitForEvent(
      (e) => e.type === 'status' && e.simTimeUs === 0,
      { fromIndex: resetCursor, description: 'reset status with simTimeUs === 0' }
    );
    assert.equal(resetStatus.simTimeUs, 0);
    assert.equal(resetStatus.cycles, 0);

    // 8d. Stop
    const stopCursor = events.length;
    sendCommand({ id: 'cmd-stop', type: 'stop' });
    const { event: stopAck } = await waitForEvent(
      (e) => e.type === 'ack' && e.commandId === 'cmd-stop',
      { fromIndex: stopCursor, description: 'stop ack' }
    );
    assert.equal(stopAck.ok, true);
    const { event: stopStatus } = await waitForEvent(
      (e) => e.type === 'status' && e.state === 'stopped',
      { fromIndex: stopCursor, description: 'stopped status' }
    );

    // 8e. Dispose & clean exit
    const disposeCursor = events.length;
    const exitPromise = new Promise((resolve, reject) => {
      const exitTimer = setTimeout(
        () => reject(new Error('Worker did not exit within 5000 ms after dispose')),
        5000
      );
      worker.once('exit', (code, signal) => {
        clearTimeout(exitTimer);
        resolve({ code, signal });
      });
    });

    sendCommand({ id: 'cmd-dispose', type: 'dispose' });
    const { event: disposeAck } = await waitForEvent(
      (e) => e.type === 'ack' && e.commandId === 'cmd-dispose',
      { fromIndex: disposeCursor, description: 'dispose ack' }
    );
    assert.equal(disposeAck.ok, true);

    const { code: exitCode, signal: exitSignal } = await exitPromise;
    assert.equal(exitCode, 0, `Expected worker exit code 0, got ${exitCode} (signal: ${exitSignal})`);
    assert.equal(exitSignal, null, `Expected worker exit signal null, got ${exitSignal}`);
    assert.equal(stderrBuffer, '', `Expected empty worker stderr, got: ${stderrBuffer}`);

    console.log(
      `[PASS] Step 8: Lifecycle verified:` +
        `\n       pause (simTimeUs=${pauseStatus.simTimeUs}) -> resume (advanced to ${postResumeFrame.simTimeUs})` +
        `\n       reset (simTimeUs ${simTimeBeforeReset} -> ${resetStatus.simTimeUs}, cycles=${resetStatus.cycles})` +
        `\n       stop (state=${stopStatus.state}) -> dispose (exitCode=${exitCode}, stderr="")`
    );

    console.log(
      `\nALL MVP E2E CHECKS PASSED in ${Date.now() - testStartMs} ms (zero mocks, zero orphan processes).`
    );
  } finally {
    // Ensure zero orphan worker processes
    if (worker && worker.exitCode === null && !worker.killed) {
      worker.kill('SIGKILL');
    }
    // -------------------------------------------------------------------------
    // 9. Clean up temporary directory
    // -------------------------------------------------------------------------
    fs.rmSync(tmpDir, { recursive: true, force: true });
    assert.equal(fs.existsSync(tmpDir), false, `Failed to clean up temp dir: ${tmpDir}`);
    console.log(`[PASS] Step 9: Cleaned up temporary directory (${tmpDir})`);
  }
}

runMvpE2E().catch((err) => {
  console.error('\n[FAIL] MVP E2E Integration Test Failed:');
  console.error(err?.stack ?? err);
  process.exit(1);
});
