import { describe, it, expect } from 'vitest';
import { WorkerCommandSchema, WorkerEventSchema } from './index.js';

describe('@nextgen/simulation-protocol', () => {
  it('validates worker command and state_frame event contracts', () => {
    const cmd = WorkerCommandSchema.parse({ id: 'cmd-1', type: 'start' });
    expect(cmd.type).toBe('start');

    const evt = WorkerEventSchema.parse({
      type: 'state_frame',
      sessionId: 'sess-1',
      simTimeUs: 1_000_000,
      gpio: {
        D13: { direction: 'output', level: 1, voltage: 5.0 },
      },
      peripherals: {
        'led-1': { state: { lit: true, brightness: 1.0 } },
      },
    });
    expect(evt.type).toBe('state_frame');
  });
});
