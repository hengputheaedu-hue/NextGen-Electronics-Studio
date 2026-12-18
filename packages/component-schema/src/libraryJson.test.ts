import { describe, it, expect } from 'vitest';
import servoSg90 from '../../../component-library/actuators/servo-sg90.json';
import hcSr04 from '../../../component-library/sensors/hc-sr04.json';
import oledSsd1306 from '../../../component-library/displays/oled-ssd1306.json';
import { parseComponentDefinition } from './index.js';

describe('component-library JSON catalog integrity', () => {
  it('validates Phase 6 visual-only JSON definitions against ComponentDefinitionSchema', () => {
    const definitions = [servoSg90, hcSr04, oledSsd1306];
    for (const raw of definitions) {
      const parsed = parseComponentDefinition(raw);
      expect(parsed.id.length).toBeGreaterThan(0);
      expect(parsed.capabilityStatus).toBe('VISUAL_ONLY');
      expect(parsed.pins.length).toBeGreaterThanOrEqual(2);
    }
  });
});
