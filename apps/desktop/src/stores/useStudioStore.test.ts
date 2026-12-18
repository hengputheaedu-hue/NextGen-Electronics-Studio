import { describe, it, expect, beforeEach } from 'vitest';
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
});
