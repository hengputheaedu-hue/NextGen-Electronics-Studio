import { describe, it, expect, beforeEach } from 'vitest';
import { FIRMWARE_TEMPLATES } from '../features/firmware/templates';
import { useStudioStore } from './useStudioStore';

describe('useStudioStore canonical 3D/2D circuit mutations', () => {
  beforeEach(() => {
    useStudioStore.getState().loadSandboxWorkspace();
  });

  it('adds, moves, rotates, wires, deletes, and undoes/redoes circuit changes cleanly', () => {
    const store = useStudioStore.getState();
    const initialCount = store.activeWorkspace!.circuit.components.length;
    expect(initialCount).toBe(4);

    // Add a tactile push button
    const placed = store.addComponentToCircuit('passive.pushbutton.tactile', [10.1, 0, 5.0]);
    expect(placed).not.toBeNull();
    expect(placed!.transform3d.position).toEqual([10.16, 0, 5.08]); // snapped to 2.54 mm
    expect(useStudioStore.getState().activeWorkspace!.circuit.components.length).toBe(5);

    // Rotate 90 degrees
    useStudioStore.getState().rotateComponentY(placed!.instanceId, 90);
    const rotated = useStudioStore
      .getState()
      .activeWorkspace!.circuit.components.find((c) => c.instanceId === placed!.instanceId);
    expect(rotated?.transform3d.rotation[1]).toBe(90);

    // Wire pin D2 on Arduino Uno to pin 1A on the button
    const wiresBefore = useStudioStore.getState().activeWorkspace!.circuit.connections.length;
    useStudioStore.getState().handlePinClick({ instanceId: 'mcu-1', pinId: 'D2' });
    useStudioStore.getState().handlePinClick({ instanceId: placed!.instanceId, pinId: '1A' });
    expect(useStudioStore.getState().activeWorkspace!.circuit.connections.length).toBe(
      wiresBefore + 1
    );

    // Delete the button -> attached wire is also cleaned up
    useStudioStore.getState().removeComponent(placed!.instanceId);
    expect(useStudioStore.getState().activeWorkspace!.circuit.components.length).toBe(4);
    expect(useStudioStore.getState().activeWorkspace!.circuit.connections.length).toBe(wiresBefore);

    // Undo restores the button and its wire
    useStudioStore.getState().undoCircuit();
    expect(useStudioStore.getState().activeWorkspace!.circuit.components.length).toBe(5);
    expect(useStudioStore.getState().activeWorkspace!.circuit.connections.length).toBe(
      wiresBefore + 1
    );

    // Redo deletes it again
    useStudioStore.getState().redoCircuit();
    expect(useStudioStore.getState().activeWorkspace!.circuit.components.length).toBe(4);
  });

  it('triggers live electrical POWER_GROUND_SHORT validation when 5V is wired to GND in 2D/3D', () => {
    expect(useStudioStore.getState().validationIssues).toHaveLength(0);
    useStudioStore
      .getState()
      .connectPinsDirect(
        { instanceId: 'mcu-1', pinId: '5V' },
        { instanceId: 'mcu-1', pinId: 'GND_1' }
      );
    const issues = useStudioStore.getState().validationIssues;
    expect(issues.some((i) => i.code === 'POWER_GROUND_SHORT' && i.severity === 'error')).toBe(
      true
    );
  });

  it('applies every bundled template with both C++ firmware and zero-error circuit wiring', () => {
    expect(FIRMWARE_TEMPLATES.length).toBeGreaterThanOrEqual(6);
    for (const tpl of FIRMWARE_TEMPLATES) {
      useStudioStore.getState().applyFirmwareTemplate(tpl.name, tpl.code, tpl.circuit);
      const st = useStudioStore.getState();
      expect(st.activeWorkspace?.firmwareEntryContent).toBe(tpl.code);
      expect(st.activeWorkspace?.circuit.components.length).toBe(tpl.circuit.components.length);
      expect(st.activeWorkspace?.circuit.connections.length).toBe(tpl.circuit.connections.length);
      const errors = st.validationIssues.filter((i) => i.severity === 'error');
      expect(errors, `Template ${tpl.id} had circuit errors`).toHaveLength(0);
    }

    // Wire tool custom color applies cleanly
    useStudioStore.getState().setWireColor('#ef4444');
    useStudioStore.getState().toggleWireTool(true);
    expect(useStudioStore.getState().wireToolActive).toBe(true);
    useStudioStore
      .getState()
      .connectPinsDirect(
        { instanceId: 'mcu-1', pinId: 'D7' },
        { instanceId: 'mcu-1', pinId: 'D6' }
      );
    const lastWire = useStudioStore.getState().activeWorkspace!.circuit.connections.at(-1);
    expect(lastWire?.color).toBe('#ef4444');
  });
});
