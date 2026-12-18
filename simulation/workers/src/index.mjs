/**
 * Standalone isolated Node.js ATmega328P simulation worker over NDJSON stdio.
 *
 * Implements @nextgen/simulation-protocol (`WorkerCommand` on stdin,
 * `WorkerEvent` on stdout). Never writes non-protocol text to stdout;
 * unexpected errors are logged to stderr.
 */

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { Avr8SimulationEngine } from './avr8Engine.mjs';

const SUPPORTED_MCUS = new Set(['atmega328p', 'atmega328']);

/**
 * Creates a protocol command controller decoupled from raw process streams
 * for deterministic testing and clean stdio operation.
 *
 * @param {{
 *   emit: (event: Record<string, unknown>) => void,
 *   onDispose?: () => void
 * }} options
 */
export function createWorkerController({ emit, onDispose }) {
  /** @type {Avr8SimulationEngine | null} */
  let engine = null;
  let currentSessionId = 'default';

  const sendAck = (commandId, ok, error) => {
    const evt = {
      type: 'ack',
      commandId: typeof commandId === 'string' && commandId.length > 0 ? commandId : 'unknown',
      ok,
    };
    if (!ok && error) {
      evt.error = String(error);
    }
    emit(evt);
  };

  const sendDiagnostic = (sessionId, severity, code, message) => {
    emit({
      type: 'diagnostic',
      sessionId: sessionId || currentSessionId,
      severity,
      code,
      message,
    });
  };

  /**
   * Processes one parsed `WorkerCommand` object.
   *
   * @param {any} command
   */
  const handleCommand = (command) => {
    if (!command || typeof command !== 'object' || typeof command.type !== 'string') {
      sendAck('unknown', false, 'Malformed WorkerCommand: expected JSON object with string "type".');
      return;
    }

    const commandId = typeof command.id === 'string' && command.id.length > 0 ? command.id : 'unknown';

    try {
      switch (command.type) {
        case 'ping': {
          const timestampMs =
            typeof command.timestampMs === 'number' && Number.isFinite(command.timestampMs)
              ? command.timestampMs
              : Date.now();
          emit({ type: 'pong', timestampMs });
          return;
        }

        case 'initialize': {
          const payload = command.payload;
          if (!payload || typeof payload !== 'object') {
            sendAck(commandId, false, 'initialize command requires a payload object.');
            return;
          }

          const {
            sessionId,
            mcu,
            clockHz,
            firmwareHexPath,
            circuitJson,
            componentDefsJson,
            serialBaudRate,
          } = payload;

          if (typeof sessionId !== 'string' || sessionId.length === 0) {
            sendAck(commandId, false, 'initialize payload requires non-empty sessionId.');
            return;
          }
          currentSessionId = sessionId;

          const normalizedMcu = typeof mcu === 'string' ? mcu.trim().toLowerCase() : '';
          if (!SUPPORTED_MCUS.has(normalizedMcu)) {
            const msg = `Unsupported MCU target "${mcu}" for avr8js worker (expected atmega328p).`;
            sendDiagnostic(sessionId, 'error', 'UNSUPPORTED_MCU', msg);
            sendAck(commandId, false, msg);
            return;
          }

          if (typeof firmwareHexPath !== 'string' || firmwareHexPath.length === 0) {
            const msg = 'initialize payload requires a valid firmwareHexPath.';
            sendDiagnostic(sessionId, 'error', 'MISSING_FIRMWARE_PATH', msg);
            sendAck(commandId, false, msg);
            return;
          }

          let firmwareHexText;
          try {
            firmwareHexText = fs.readFileSync(firmwareHexPath, 'utf8');
          } catch (readErr) {
            const msg = `Failed to read firmware HEX file "${firmwareHexPath}": ${
              readErr instanceof Error ? readErr.message : String(readErr)
            }`;
            sendDiagnostic(sessionId, 'error', 'FIRMWARE_READ_ERROR', msg);
            sendAck(commandId, false, msg);
            return;
          }

          if (engine) {
            engine.dispose();
            engine = null;
          }

          engine = new Avr8SimulationEngine({
            sessionId,
            clockHz: Number(clockHz) > 0 ? Number(clockHz) : 16_000_000,
            firmwareHexText,
            circuitJson: circuitJson ?? { components: [], connections: [] },
            componentDefsJson: Array.isArray(componentDefsJson) ? componentDefsJson : [],
            serialBaudRate: Number(serialBaudRate) > 0 ? Number(serialBaudRate) : 9600,
            onStateFrame: (evt) => emit(evt),
            onSerialTx: (evt) => emit(evt),
            onStatus: (evt) => emit(evt),
            onDiagnostic: (evt) => emit(evt),
          });

          sendAck(commandId, true);
          emit(engine.buildStatusEvent());
          emit(engine.buildStateFrameEvent());
          sendDiagnostic(
            sessionId,
            'info',
            'FIRMWARE_LOADED',
            `Loaded ${engine.hexStats.bytesWritten} bytes (${engine.hexStats.wordsWritten} AVR words) into ATmega328P flash.`
          );
          return;
        }

        case 'start': {
          if (!engine) {
            sendAck(commandId, false, 'Simulation engine is not initialized.');
            return;
          }
          engine.start();
          sendAck(commandId, true);
          return;
        }

        case 'pause': {
          if (!engine) {
            sendAck(commandId, false, 'Simulation engine is not initialized.');
            return;
          }
          engine.pause();
          sendAck(commandId, true);
          return;
        }

        case 'resume': {
          if (!engine) {
            sendAck(commandId, false, 'Simulation engine is not initialized.');
            return;
          }
          engine.resume();
          sendAck(commandId, true);
          return;
        }

        case 'stop': {
          if (!engine) {
            sendAck(commandId, false, 'Simulation engine is not initialized.');
            return;
          }
          engine.stop();
          sendAck(commandId, true);
          return;
        }

        case 'reset': {
          if (!engine) {
            sendAck(commandId, false, 'Simulation engine is not initialized.');
            return;
          }
          engine.reset();
          sendAck(commandId, true);
          return;
        }

        case 'serial_rx': {
          if (!engine) {
            sendAck(commandId, false, 'Simulation engine is not initialized.');
            return;
          }
          const data = command.payload?.data;
          if (typeof data !== 'string') {
            sendAck(commandId, false, 'serial_rx payload requires string "data".');
            return;
          }
          engine.writeSerialRx(data);
          sendAck(commandId, true);
          return;
        }

        case 'inject_input': {
          if (!engine) {
            sendAck(commandId, false, 'Simulation engine is not initialized.');
            return;
          }
          const payload = command.payload;
          if (!payload || typeof payload.instanceId !== 'string' || typeof payload.inputType !== 'string') {
            sendAck(commandId, false, 'inject_input requires instanceId, inputType, and value.');
            return;
          }
          const applied = engine.injectInput(payload.instanceId, payload.inputType, payload.value);
          if (!applied) {
            sendAck(
              commandId,
              false,
              `Failed to apply "${payload.inputType}" to unknown or invalid component "${payload.instanceId}".`
            );
            return;
          }
          sendAck(commandId, true);
          if (engine.state !== 'running') {
            emit(engine.buildStateFrameEvent());
          }
          return;
        }

        case 'dispose': {
          if (engine) {
            engine.dispose();
            engine = null;
          }
          sendAck(commandId, true);
          if (onDispose) {
            onDispose();
          }
          return;
        }

        default: {
          sendAck(commandId, false, `Unknown WorkerCommand type "${command.type}".`);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      sendDiagnostic(currentSessionId, 'error', 'WORKER_COMMAND_ERROR', msg);
      sendAck(commandId, false, msg);
    }
  };

  /**
   * Parses and dispatches a single NDJSON line.
   *
   * @param {string} line
   */
  const handleLine = (line) => {
    const trimmed = line.trim();
    if (trimmed.length === 0) return;

    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (parseErr) {
      sendAck(
        'unknown',
        false,
        `Invalid NDJSON line: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`
      );
      return;
    }

    handleCommand(parsed);
  };

  const cleanup = () => {
    if (engine) {
      engine.dispose();
      engine = null;
    }
  };

  return {
    handleCommand,
    handleLine,
    cleanup,
    getEngine: () => engine,
  };
}

/**
 * Starts the NDJSON stdio worker loop attached to process.stdin / process.stdout.
 */
export function startStdioWorker() {
  const writeEvent = (event) => {
    process.stdout.write(`${JSON.stringify(event)}\n`);
  };

  let rl = null;
  const controller = createWorkerController({
    emit: writeEvent,
    onDispose: () => {
      if (rl) {
        rl.close();
      }
      // Allow stdout flush before exiting cleanly
      setImmediate(() => process.exit(0));
    },
  });

  rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
    terminal: false,
  });

  rl.on('line', (line) => {
    controller.handleLine(line);
  });

  rl.on('close', () => {
    controller.cleanup();
  });

  const handleSignal = () => {
    controller.cleanup();
    if (rl) {
      rl.close();
    }
    process.exit(0);
  };

  process.on('SIGINT', handleSignal);
  process.on('SIGTERM', handleSignal);
  process.on('uncaughtException', (err) => {
    process.stderr.write(`[avr8-worker] uncaughtException: ${err?.stack ?? err}\n`);
    controller.cleanup();
    process.exit(1);
  });
}

// Auto-start only when executed directly as the worker entry script
const currentFilePath = path.resolve(fileURLToPath(import.meta.url));
const entryFilePath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (entryFilePath && currentFilePath.toLowerCase() === entryFilePath.toLowerCase()) {
  startStdioWorker();
}
