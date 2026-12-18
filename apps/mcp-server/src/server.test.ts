import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { parseCircuitDocument } from '@nextgen/circuit-schema';
import { parseProjectDocument } from '@nextgen/project-schema';
import { createStudioMcpServer, parseCliArgs } from './index.js';
import { PathGuardError, resolveSafeWorkspacePath } from './pathGuard.js';
import { createStudioMcpHandlers } from './tools.js';

describe('@nextgen/mcp-server', () => {
  let tempRoot: string;
  let workspaceDir: string;
  let outsideDir: string;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'nextgen-mcp-test-'));
    workspaceDir = path.join(tempRoot, 'workspace');
    outsideDir = path.join(tempRoot, 'outside');
    fs.mkdirSync(workspaceDir, { recursive: true });
    fs.mkdirSync(outsideDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  describe('read-only catalog tools: list_boards & search_components', () => {
    it('lists all supported board presets and supports filterCapability', () => {
      const handlers = createStudioMcpHandlers({ workspaceRoot: workspaceDir, allowWrite: false });

      const all = handlers.list_boards({});
      expect(all.count).toBeGreaterThanOrEqual(5);
      const uno = all.boards.find((b) => b.componentId === 'mcu.arduino.uno_r3');
      expect(uno).toBeDefined();
      expect(uno?.fqbn).toBe('arduino:avr:uno');
      expect(uno?.capabilityStatus).toBe('SIMULATABLE');
      expect(uno?.pinCount).toBeGreaterThan(20);

      const simulatableOnly = handlers.list_boards({ filterCapability: 'SIMULATABLE' });
      expect(simulatableOnly.count).toBe(1);
      expect(simulatableOnly.boards[0].componentId).toBe('mcu.arduino.uno_r3');

      const visualOnly = handlers.list_boards({ filterCapability: 'VISUAL_ONLY' });
      expect(visualOnly.count).toBeGreaterThanOrEqual(2);
      expect(visualOnly.boards.every((b) => b.capabilityStatus === 'VISUAL_ONLY')).toBe(true);
    });

    it('searches components by query, category, and capability', () => {
      const handlers = createStudioMcpHandlers({ workspaceRoot: workspaceDir, allowWrite: false });

      const ledResults = handlers.search_components({ query: 'LED' });
      expect(ledResults.count).toBeGreaterThanOrEqual(2);
      expect(ledResults.components.some((c) => c.id === 'actuator.led.5mm')).toBe(true);

      const sensorResults = handlers.search_components({
        category: 'sensors',
        capability: 'SIMULATABLE',
      });
      expect(sensorResults.count).toBeGreaterThanOrEqual(1);
      expect(sensorResults.components.every((c) => c.category === 'sensors')).toBe(true);
      expect(sensorResults.components.some((c) => c.id === 'sensors.ultrasonic.hc_sr04')).toBe(true);

      const noMatches = handlers.search_components({
        category: 'sensors',
        capability: 'UNSUPPORTED',
      });
      expect(noMatches.count).toBe(0);
    });
  });

  describe('create_project dryRun preview vs real creation', () => {
    it('returns an exact preview without writing by default or when allowWrite is false', () => {
      const readOnlyHandlers = createStudioMcpHandlers({
        workspaceRoot: workspaceDir,
        allowWrite: false,
      });

      const defaultPreview = readOnlyHandlers.create_project({
        name: 'Uno Blink Preview',
        boardComponentId: 'mcu.arduino.uno_r3',
        description: 'Dry run preview test',
      });
      expect(defaultPreview.dryRun).toBe(true);
      expect(defaultPreview.applied).toBe(false);
      expect(defaultPreview.projectPath).toBe('uno-blink-preview');
      expect(defaultPreview.files.map((f) => f.path)).toEqual([
        'uno-blink-preview/project.json',
        'uno-blink-preview/circuit.json',
        'uno-blink-preview/firmware/src/main.cpp',
        'uno-blink-preview/simulation/configuration.json',
      ]);
      expect(fs.existsSync(path.join(workspaceDir, 'uno-blink-preview'))).toBe(false);

      // Even if caller passes dryRun: false, allowWrite: false must block disk writes
      const blockedWrite = readOnlyHandlers.create_project({
        name: 'Uno Blink Blocked',
        boardComponentId: 'mcu.arduino.uno_r3',
        dryRun: false,
      });
      expect(blockedWrite.dryRun).toBe(true);
      expect(blockedWrite.applied).toBe(false);
      expect(blockedWrite.writeBlockedReason).toContain('--allow-write');
      expect(fs.existsSync(path.join(workspaceDir, 'uno-blink-blocked'))).toBe(false);
    });

    it('creates canonical portable project files when allowWrite: true and dryRun: false', () => {
      const writableHandlers = createStudioMcpHandlers({
        workspaceRoot: workspaceDir,
        allowWrite: true,
      });

      // Default is still dryRun: true until caller explicitly passes dryRun: false
      const stillDry = writableHandlers.create_project({
        name: 'Uno Blink Lab',
        boardComponentId: 'mcu.arduino.uno_r3',
      });
      expect(stillDry.dryRun).toBe(true);
      expect(stillDry.applied).toBe(false);
      expect(fs.existsSync(path.join(workspaceDir, 'uno-blink-lab'))).toBe(false);

      const created = writableHandlers.create_project({
        name: 'Uno Blink Lab',
        boardComponentId: 'mcu.arduino.uno_r3',
        description: 'Portable Arduino Uno LED blink project',
        dryRun: false,
      });
      expect(created.dryRun).toBe(false);
      expect(created.applied).toBe(true);
      expect(created.projectPath).toBe('uno-blink-lab');

      const projectJsonPath = path.join(workspaceDir, 'uno-blink-lab', 'project.json');
      const circuitJsonPath = path.join(workspaceDir, 'uno-blink-lab', 'circuit.json');
      const mainCppPath = path.join(workspaceDir, 'uno-blink-lab', 'firmware', 'src', 'main.cpp');
      const simConfigPath = path.join(workspaceDir, 'uno-blink-lab', 'simulation', 'configuration.json');

      expect(fs.existsSync(projectJsonPath)).toBe(true);
      expect(fs.existsSync(circuitJsonPath)).toBe(true);
      expect(fs.existsSync(mainCppPath)).toBe(true);
      expect(fs.existsSync(simConfigPath)).toBe(true);

      const parsedProject = parseProjectDocument(JSON.parse(fs.readFileSync(projectJsonPath, 'utf8')));
      const parsedCircuit = parseCircuitDocument(JSON.parse(fs.readFileSync(circuitJsonPath, 'utf8')));
      expect(parsedProject.board.fqbn).toBe('arduino:avr:uno');
      expect(parsedCircuit.components).toHaveLength(1);
      expect(parsedCircuit.components[0].instanceId).toBe('mcu-1');
    });
  });

  describe('add_component, connect_pins, validate_circuit & generate_code workflow', () => {
    it('builds a valid Uno+Resistor+LED circuit, generates firmware proposal, and catches 5V-to-GND POWER_GROUND_SHORT', () => {
      const handlers = createStudioMcpHandlers({ workspaceRoot: workspaceDir, allowWrite: true });

      const project = handlers.create_project({
        name: 'Blink Circuit',
        boardComponentId: 'mcu.arduino.uno_r3',
        dryRun: false,
      });
      const projectPath = project.projectPath;

      // 1. Add 220 Ohm Resistor and 5mm LED
      const addedRes = handlers.add_component({
        projectPath,
        componentId: 'passive.resistor.through_hole',
        label: 'R1',
        position3d: [85, 10, 20],
        properties: { resistanceOhms: 220 },
        dryRun: false,
      });
      expect(addedRes.applied).toBe(true);
      expect(addedRes.addedComponent.instanceId).toBe('res-1');
      expect(addedRes.componentCount).toBe(2);

      const addedLed = handlers.add_component({
        projectPath,
        componentId: 'actuator.led.5mm',
        label: 'D1',
        position3d: [110, 10, 20],
        properties: { color: 'red' },
        dryRun: false,
      });
      expect(addedLed.applied).toBe(true);
      expect(addedLed.addedComponent.instanceId).toBe('led-1');
      expect(addedLed.componentCount).toBe(3);

      // 2. Wire Uno D13 -> R1.A -> R1.B -> D1.ANODE -> D1.CATHODE -> Uno GND_1
      const w1 = handlers.connect_pins({
        projectPath,
        from: { instanceId: 'mcu-1', pinId: 'D13' },
        to: { instanceId: 'res-1', pinId: 'A' },
        dryRun: false,
      });
      expect(w1.applied).toBe(true);

      const w2 = handlers.connect_pins({
        projectPath,
        from: { instanceId: 'res-1', pinId: 'B' },
        to: { instanceId: 'led-1', pinId: 'ANODE' },
        dryRun: false,
      });
      expect(w2.applied).toBe(true);

      const w3 = handlers.connect_pins({
        projectPath,
        from: { instanceId: 'led-1', pinId: 'CATHODE' },
        to: { instanceId: 'mcu-1', pinId: 'GND_1' },
        dryRun: false,
      });
      expect(w3.applied).toBe(true);
      expect(w3.validation.valid).toBe(true);
      expect(w3.validation.errorCount).toBe(0);
      expect(w3.validation.warningCount).toBe(0);

      // 3. Validate canonical circuit via validate_circuit
      const validResult = handlers.validate_circuit({ projectPath });
      expect(validResult.valid).toBe(true);
      expect(validResult.errorCount).toBe(0);
      expect(validResult.warningCount).toBe(0);
      expect(validResult.netCount).toBe(3);
      expect(validResult.issues).toEqual([]);

      // 4. Generate board-aware Arduino C++ firmware proposal (proposal-only by default)
      const mainCppPath = path.join(workspaceDir, projectPath, 'firmware', 'src', 'main.cpp');
      const originalCode = fs.readFileSync(mainCppPath, 'utf8');

      const codeProposal = handlers.generate_code({
        projectPath,
        goal: 'Blink the red LED on pin D13 every 500ms',
      });
      expect(codeProposal.applied).toBe(false);
      expect(codeProposal.requiresApproval).toBe(true);
      expect(codeProposal.board.fqbn).toBe('arduino:avr:uno');
      expect(codeProposal.pinAssignments).toEqual([
        expect.objectContaining({
          componentInstanceId: 'led-1',
          componentLabel: 'D1',
          mcuPinId: 'D13',
          arduinoPinExpr: '13',
          viaResistor: 'R1',
        }),
      ]);
      expect(codeProposal.proposedCode).toContain('#include <Arduino.h>');
      expect(codeProposal.proposedCode).toContain('constexpr uint8_t PIN_D1_ANODE = 13;');
      expect(codeProposal.diff).toContain('--- a/firmware/src/main.cpp');
      expect(codeProposal.diff).toContain('+++ b/firmware/src/main.cpp');
      // Must NOT have silently overwritten main.cpp
      expect(fs.readFileSync(mainCppPath, 'utf8')).toBe(originalCode);

      // Applying explicitly when allowWrite === true writes atomically
      const codeApplied = handlers.generate_code({
        projectPath,
        goal: 'Blink the red LED on pin D13 every 500ms',
        apply: true,
      });
      expect(codeApplied.applied).toBe(true);
      expect(fs.readFileSync(mainCppPath, 'utf8')).toBe(codeApplied.proposedCode);

      // 5. Introduce a direct 5V-to-GND short and verify POWER_GROUND_SHORT is caught immediately
      const shortWire = handlers.connect_pins({
        projectPath,
        from: { instanceId: 'mcu-1', pinId: '5V' },
        to: { instanceId: 'mcu-1', pinId: 'GND_2' },
        dryRun: false,
      });
      expect(shortWire.validation.valid).toBe(false);
      expect(shortWire.validation.errorCount).toBeGreaterThanOrEqual(1);
      expect(shortWire.validation.issues.some((i) => i.code === 'POWER_GROUND_SHORT')).toBe(true);

      const postShortValidation = handlers.validate_circuit({ projectPath });
      expect(postShortValidation.valid).toBe(false);
      expect(postShortValidation.errorCount).toBeGreaterThanOrEqual(1);
      expect(postShortValidation.issues.some((i) => i.code === 'POWER_GROUND_SHORT')).toBe(true);
    }, 20_000);
  });

  describe('strict workspace path confinement & security', () => {
    it('strictly rejects ../outside, Windows drive paths, UNC paths, absolute paths, and NUL bytes', () => {
      const forbiddenPaths = [
        '../outside',
        '../outside/circuit.json',
        'valid/../../outside',
        'C:\\Windows\\System32',
        'C:relative.txt',
        '\\\\server\\share\\file.json',
        '//server/share/file.json',
        '/etc/passwd',
        '\\Windows\\System32',
        'project\0evil',
        'project/file.txt:ads',
      ];

      for (const badPath of forbiddenPaths) {
        expect(() => resolveSafeWorkspacePath(workspaceDir, badPath)).toThrow(PathGuardError);
      }

      const handlers = createStudioMcpHandlers({ workspaceRoot: workspaceDir, allowWrite: true });
      expect(() => handlers.validate_circuit({ projectPath: '../outside' })).toThrow(PathGuardError);
      expect(() => handlers.validate_circuit({ projectPath: 'C:\\Windows\\System32' })).toThrow(
        PathGuardError
      );

      // Also verify generate_code targetFile cannot traverse outside the project
      const created = handlers.create_project({
        name: 'Safe Project',
        boardComponentId: 'mcu.arduino.uno_r3',
        dryRun: false,
      });
      expect(() =>
        handlers.generate_code({
          projectPath: created.projectPath,
          goal: 'Attempt escape',
          targetFile: '../../outside/pwned.cpp',
        })
      ).toThrow(PathGuardError);
    });

    it('rejects symlink/junction escapes pointing outside --workspace via fs.realpathSync', () => {
      const linkPath = path.join(workspaceDir, 'escaped-link');
      const linkType = process.platform === 'win32' ? 'junction' : 'dir';
      let createdRealSymlink = false;

      try {
        fs.symlinkSync(outsideDir, linkPath, linkType);
        createdRealSymlink = true;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code !== 'EPERM' && code !== 'EACCES') {
          throw err;
        }
      }

      if (createdRealSymlink) {
        expect(() => resolveSafeWorkspacePath(workspaceDir, 'escaped-link/circuit.json')).toThrow(
          PathGuardError
        );
        expect(() => resolveSafeWorkspacePath(workspaceDir, 'escaped-link')).toThrow(PathGuardError);
        return;
      }

      // Restricted Windows environments disallow creating symlinks/junctions without elevation;
      // simulate a symlink inside workspaceDir whose fs.realpathSync resolves to outsideDir.
      fs.mkdirSync(linkPath, { recursive: true });
      const canonicalWorkspace = fs.realpathSync(workspaceDir);
      const canonicalLink = path.join(canonicalWorkspace, 'escaped-link');
      const canonicalOutside = fs.realpathSync(outsideDir);
      const origRealpath = fs.realpathSync.bind(fs);

      const realpathSpy = vi.spyOn(fs, 'realpathSync').mockImplementation((p, options) => {
        const str = path.resolve(String(p));
        const cmp = process.platform === 'win32' ? str.toLowerCase() : str;
        const targetCmp = process.platform === 'win32' ? canonicalLink.toLowerCase() : canonicalLink;
        if (cmp === targetCmp || cmp.startsWith(`${targetCmp}${path.sep}`)) {
          return path.join(canonicalOutside, path.relative(canonicalLink, str));
        }
        return origRealpath(p, options);
      });

      try {
        expect(() => resolveSafeWorkspacePath(workspaceDir, 'escaped-link/circuit.json')).toThrow(
          PathGuardError
        );
        expect(() => resolveSafeWorkspacePath(workspaceDir, 'escaped-link')).toThrow(PathGuardError);
      } finally {
        realpathSpy.mockRestore();
      }
    });

    it('validates CLI arguments and registers exactly the 7 approved tools (no shell execution)', async () => {
      expect(() => parseCliArgs([])).toThrow('--workspace');
      const parsed = parseCliArgs(['--workspace', workspaceDir, '--allow-write']);
      expect(parsed.allowWrite).toBe(true);
      expect(parsed.workspaceRoot).toBe(fs.realpathSync(workspaceDir));

      const server = createStudioMcpServer({ workspaceRoot: workspaceDir, allowWrite: false });
      const client = new Client({ name: 'test-client', version: '0.1.0' });
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

      await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

      try {
        const listed = await client.listTools();
        const names = listed.tools.map((t) => t.name).sort();
        expect(names).toEqual([
          'add_component',
          'connect_pins',
          'create_project',
          'generate_code',
          'list_boards',
          'search_components',
          'validate_circuit',
        ]);

        // Verify zero shell/exec tools exist
        expect(names.some((n) => /shell|exec|cmd|bash|powershell|spawn/i.test(n))).toBe(false);

        // Smoke-test a JSON-RPC call over MCP transport
        const result = await client.callTool({
          name: 'list_boards',
          arguments: { filterCapability: 'SIMULATABLE' },
        });
        expect(result.isError).not.toBe(true);
        const content = result.content as Array<{ type: string; text?: string }>;
        expect(content[0]?.type).toBe('text');
        const payload = JSON.parse(content[0]?.text ?? '{}') as { count: number };
        expect(payload.count).toBe(1);
      } finally {
        await client.close();
        await server.close();
      }
    });
  });
});
