/**
 * Canonical electrical peripheral models for ATmega328P / Arduino Uno simulation.
 *
 * Consumes the canonical `circuitJson` (`CircuitDocument`) and `componentDefsJson`
 * (`ComponentDefinition[]`) without creating a divergent circuit schema.
 */

export const ARDUINO_UNO_PIN_MAP = Object.freeze({
  D0: { port: 'D', bit: 0 },
  D1: { port: 'D', bit: 1 },
  D2: { port: 'D', bit: 2 },
  D3: { port: 'D', bit: 3 },
  D4: { port: 'D', bit: 4 },
  D5: { port: 'D', bit: 5 },
  D6: { port: 'D', bit: 6 },
  D7: { port: 'D', bit: 7 },
  D8: { port: 'B', bit: 0 },
  D9: { port: 'B', bit: 1 },
  D10: { port: 'B', bit: 2 },
  D11: { port: 'B', bit: 3 },
  D12: { port: 'B', bit: 4 },
  D13: { port: 'B', bit: 5 },
  A0: { port: 'C', bit: 0, adcChannel: 0 },
  A1: { port: 'C', bit: 1, adcChannel: 1 },
  A2: { port: 'C', bit: 2, adcChannel: 2 },
  A3: { port: 'C', bit: 3, adcChannel: 3 },
  A4: { port: 'C', bit: 4, adcChannel: 4 },
  A5: { port: 'C', bit: 5, adcChannel: 5 },
});

export const ADC_CHANNEL_TO_PIN_ID = Object.freeze({
  0: 'A0',
  1: 'A1',
  2: 'A2',
  3: 'A3',
  4: 'A4',
  5: 'A5',
});

const DEFAULT_GROUND_PIN_IDS = new Set(['GND', 'GND_TOP', 'GND_1', 'GND_2']);
const DEFAULT_POWER_PIN_VOLTAGES = new Map([
  ['5V', 5.0],
  ['3V3', 3.3],
]);

const BREADBOARD_RAIL_PREFIXES = [
  'RAIL_TOP_POS_',
  'RAIL_TOP_NEG_',
  'RAIL_BOT_POS_',
  'RAIL_BOT_NEG_',
];

function pinKey(instanceId, pinId) {
  return `${instanceId}::${pinId}`;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function roundTo(value, decimals = 4) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Evaluates net connectivity, LED Ohm's law current/brightness/over-current,
 * push button forced GPIO input levels, and potentiometer analog ADC voltages.
 */
export class CircuitPeripheralEvaluator {
  /**
   * @param {any} circuitJson Canonical CircuitDocument
   * @param {any[]} [componentDefsJson] Canonical ComponentDefinition[]
   */
  constructor(circuitJson, componentDefsJson = []) {
    this.circuit = {
      components: Array.isArray(circuitJson?.components) ? circuitJson.components : [],
      connections: Array.isArray(circuitJson?.connections) ? circuitJson.connections : [],
    };

    this.componentDefs = new Map();
    if (Array.isArray(componentDefsJson)) {
      for (const def of componentDefsJson) {
        if (def && typeof def.id === 'string') {
          this.componentDefs.set(def.id, def);
        }
      }
    }

    this.componentsById = new Map();
    this.mcuInstances = [];
    this.buttonStates = new Map();
    this.potPositions = new Map();
    this.sensorValues = new Map();
    this.servoAngles = new Map();
    this.ultrasonicEchoActive = new Map();

    for (const comp of this.circuit.components) {
      if (!comp || typeof comp.instanceId !== 'string') continue;
      this.componentsById.set(comp.instanceId, comp);

      if (typeof comp.componentId === 'string' && comp.componentId.startsWith('mcu.')) {
        this.mcuInstances.push(comp);
      }
      if (comp.componentId === 'passive.pushbutton.tactile') {
        this.buttonStates.set(comp.instanceId, Boolean(comp.properties?.pressed));
      }
      if (comp.componentId === 'passive.potentiometer.10k') {
        const rawPos = Number(comp.properties?.position);
        this.potPositions.set(
          comp.instanceId,
          Number.isFinite(rawPos) ? clamp(rawPos, 0, 1) : 0.5
        );
      }
      if (comp.componentId === 'actuators.servo.sg90') {
        const def = this.componentDefs.get(comp.componentId);
        const rawAngle = Number(
          comp.properties?.angleDeg ?? def?.defaultProperties?.angleDeg ?? 90
        );
        this.servoAngles.set(
          comp.instanceId,
          Number.isFinite(rawAngle) ? clamp(rawAngle, 0, 180) : 90
        );
      }
      if (comp.componentId === 'sensors.ultrasonic.hc_sr04') {
        const def = this.componentDefs.get(comp.componentId);
        const rawDist = Number(
          comp.properties?.distanceCm ?? def?.defaultProperties?.distanceCm ?? 42
        );
        this.sensorValues.set(
          comp.instanceId,
          Number.isFinite(rawDist) ? clamp(rawDist, 2, 400) : 42
        );
        this.ultrasonicEchoActive.set(comp.instanceId, false);
      }
    }

    // Topology state populated by rebuildTopology()
    this.pinToNet = new Map();
    this.nets = new Map();
    this.resistorGraph = new Map();

    this.rebuildTopology();
  }

  /**
   * Injects an interactive user/test input into a peripheral instance.
   *
   * @param {string} instanceId
   * @param {'button_press' | 'button_release' | 'potentiometer_set' | 'sensor_value'} inputType
   * @param {number | boolean} value
   * @returns {boolean} true if applied to a known component instance
   */
  injectInput(instanceId, inputType, value) {
    const comp = this.componentsById.get(instanceId);
    if (!comp) {
      return false;
    }

    switch (inputType) {
      case 'button_press': {
        const pressed = value === undefined ? true : Boolean(value);
        this.buttonStates.set(instanceId, pressed);
        this.rebuildTopology();
        return true;
      }
      case 'button_release': {
        this.buttonStates.set(instanceId, false);
        this.rebuildTopology();
        return true;
      }
      case 'potentiometer_set': {
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) {
          return false;
        }
        this.potPositions.set(instanceId, clamp(numeric, 0, 1));
        return true;
      }
      case 'sensor_value': {
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) {
          return false;
        }
        if (comp.componentId === 'sensors.ultrasonic.hc_sr04') {
          this.sensorValues.set(instanceId, clamp(numeric, 2, 400));
        } else {
          this.sensorValues.set(instanceId, numeric);
        }
        return true;
      }
      default:
        return false;
    }
  }

  /**
   * Resets dynamic peripheral state (servo angles, ultrasonic active echo) on MCU reset.
   */
  resetDynamicState() {
    for (const comp of this.circuit.components) {
      if (!comp || typeof comp.instanceId !== 'string') continue;
      if (comp.componentId === 'actuators.servo.sg90') {
        const def = this.componentDefs.get(comp.componentId);
        const rawAngle = Number(
          comp.properties?.angleDeg ?? def?.defaultProperties?.angleDeg ?? 90
        );
        this.servoAngles.set(
          comp.instanceId,
          Number.isFinite(rawAngle) ? clamp(rawAngle, 0, 180) : 90
        );
      } else if (comp.componentId === 'sensors.ultrasonic.hc_sr04') {
        this.ultrasonicEchoActive.set(comp.instanceId, false);
      }
    }
  }

  /**
   * Recomputes electrical nets (Union-Find) and net-level resistor adjacency graph.
   * Called at initialization and whenever a switch/button changes contact state.
   */
  rebuildTopology() {
    const parent = new Map();
    const pinRecords = new Map();

    const ensurePin = (instanceId, pinId, comp, pinDef) => {
      const key = pinKey(instanceId, pinId);
      if (!parent.has(key)) {
        parent.set(key, key);
        pinRecords.set(key, {
          instanceId,
          pinId,
          componentId: comp?.componentId ?? '',
          label: comp?.label ?? instanceId,
          pinDef: pinDef ?? null,
        });
      }
      return key;
    };

    const find = (x) => {
      let root = x;
      while (parent.get(root) !== root) {
        root = parent.get(root);
      }
      let curr = x;
      while (curr !== root) {
        const next = parent.get(curr);
        parent.set(curr, root);
        curr = next;
      }
      return root;
    };

    const union = (a, b) => {
      if (!parent.has(a) || !parent.has(b)) return;
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) {
        parent.set(rb, ra);
      }
    };

    // 1. Register pins from definitions and known MVP pin layouts
    for (const comp of this.circuit.components) {
      if (!comp || typeof comp.instanceId !== 'string') continue;
      const def = this.componentDefs.get(comp.componentId);
      const pinDefs = Array.isArray(def?.pins) ? def.pins : [];

      for (const pinDef of pinDefs) {
        ensurePin(comp.instanceId, pinDef.pinId, comp, pinDef);
      }

      // Ensure canonical breadboard rail pins even if componentDefsJson was omitted
      if (comp.componentId === 'breadboard.full_830') {
        for (const prefix of BREADBOARD_RAIL_PREFIXES) {
          for (let tap = 1; tap <= 6; tap++) {
            ensurePin(comp.instanceId, `${prefix}${tap}`, comp, null);
          }
        }
      }

      // Ensure canonical tactile button pins
      if (comp.componentId === 'passive.pushbutton.tactile') {
        for (const p of ['1A', '1B', '2A', '2B']) {
          ensurePin(comp.instanceId, p, comp, null);
        }
      }

      // Ensure canonical LED / resistor / potentiometer / Phase 6 peripheral pins
      if (comp.componentId === 'actuator.led.5mm') {
        ensurePin(comp.instanceId, 'ANODE', comp, null);
        ensurePin(comp.instanceId, 'CATHODE', comp, null);
      } else if (comp.componentId === 'passive.resistor.through_hole') {
        ensurePin(comp.instanceId, 'A', comp, null);
        ensurePin(comp.instanceId, 'B', comp, null);
      } else if (comp.componentId === 'passive.potentiometer.10k') {
        ensurePin(comp.instanceId, 'VCC', comp, null);
        ensurePin(comp.instanceId, 'WIPER', comp, null);
        ensurePin(comp.instanceId, 'GND', comp, null);
      } else if (comp.componentId === 'actuators.servo.sg90') {
        ensurePin(comp.instanceId, 'GND', comp, null);
        ensurePin(comp.instanceId, 'VCC', comp, null);
        ensurePin(comp.instanceId, 'SIG', comp, null);
      } else if (comp.componentId === 'actuator.buzzer.piezo') {
        ensurePin(comp.instanceId, 'POS', comp, null);
        ensurePin(comp.instanceId, 'NEG', comp, null);
      } else if (comp.componentId === 'actuator.rgb_led.common_cathode') {
        ensurePin(comp.instanceId, 'R', comp, null);
        ensurePin(comp.instanceId, 'CATHODE', comp, null);
        ensurePin(comp.instanceId, 'G', comp, null);
        ensurePin(comp.instanceId, 'B', comp, null);
      } else if (comp.componentId === 'sensors.ultrasonic.hc_sr04') {
        ensurePin(comp.instanceId, 'VCC', comp, null);
        ensurePin(comp.instanceId, 'TRIG', comp, null);
        ensurePin(comp.instanceId, 'ECHO', comp, null);
        ensurePin(comp.instanceId, 'GND', comp, null);
      } else if (
        comp.componentId === 'mcu.arduino.uno_r3' ||
        comp.componentId === 'mcu.arduino.nano'
      ) {
        for (const pid of Object.keys(ARDUINO_UNO_PIN_MAP)) {
          ensurePin(comp.instanceId, pid, comp, null);
        }
        for (const pid of ['5V', '3V3', 'GND_TOP', 'GND_1', 'GND_2', 'GND']) {
          ensurePin(comp.instanceId, pid, comp, null);
        }
      }
    }

    // 2. Register any additional pins referenced in explicit connections
    for (const conn of this.circuit.connections) {
      if (!conn?.from || !conn?.to) continue;
      const fromComp = this.componentsById.get(conn.from.instanceId);
      const toComp = this.componentsById.get(conn.to.instanceId);
      const fromDef = fromComp ? this.componentDefs.get(fromComp.componentId) : null;
      const toDef = toComp ? this.componentDefs.get(toComp.componentId) : null;
      const fromPinDef = fromDef?.pins?.find((p) => p.pinId === conn.from.pinId) ?? null;
      const toPinDef = toDef?.pins?.find((p) => p.pinId === conn.to.pinId) ?? null;

      ensurePin(conn.from.instanceId, conn.from.pinId, fromComp, fromPinDef);
      ensurePin(conn.to.instanceId, conn.to.pinId, toComp, toPinDef);
    }

    // 3. Apply internal component electrical buses
    for (const comp of this.circuit.components) {
      if (!comp || typeof comp.instanceId !== 'string') continue;

      // Breadboard internal horizontal power rails & vertical terminal strips (T<col>_*, B<col>_*)
      if (comp.componentId === 'breadboard.full_830') {
        const compPins = [];
        for (const rec of pinRecords.values()) {
          if (rec.instanceId === comp.instanceId) {
            compPins.push(rec.pinId);
          }
        }
        for (const prefix of BREADBOARD_RAIL_PREFIXES) {
          const matching = compPins.filter((pid) => pid.startsWith(prefix));
          for (let i = 1; i < matching.length; i++) {
            union(pinKey(comp.instanceId, matching[0]), pinKey(comp.instanceId, matching[i]));
          }
        }
        const stripGroups = new Map();
        for (const pid of compPins) {
          const match = /^([TB]\d+)(?:_[A-J])?$/.exec(pid);
          if (!match) continue;
          const key = match[1];
          const list = stripGroups.get(key) ?? [];
          list.push(pid);
          stripGroups.set(key, list);
        }
        for (const pinIds of stripGroups.values()) {
          for (let i = 1; i < pinIds.length; i++) {
            union(pinKey(comp.instanceId, pinIds[0]), pinKey(comp.instanceId, pinIds[i]));
          }
        }
      }

      // Tactile push button internal paired contacts (1A-1B, 2A-2B; 1A-2A closed when pressed)
      if (comp.componentId === 'passive.pushbutton.tactile') {
        union(pinKey(comp.instanceId, '1A'), pinKey(comp.instanceId, '1B'));
        union(pinKey(comp.instanceId, '2A'), pinKey(comp.instanceId, '2B'));
        if (this.buttonStates.get(comp.instanceId) === true) {
          union(pinKey(comp.instanceId, '1A'), pinKey(comp.instanceId, '2A'));
        }
      }
    }

    // 4. Apply explicit wires
    for (const conn of this.circuit.connections) {
      if (!conn?.from || !conn?.to) continue;
      union(
        pinKey(conn.from.instanceId, conn.from.pinId),
        pinKey(conn.to.instanceId, conn.to.pinId)
      );
    }

    // 5. Materialize net metadata
    this.pinToNet = new Map();
    this.nets = new Map();

    for (const [key, rec] of pinRecords.entries()) {
      const netId = find(key);
      this.pinToNet.set(key, netId);

      let net = this.nets.get(netId);
      if (!net) {
        net = {
          netId,
          nodes: [],
          hasGround: false,
          fixedPowerVoltages: [],
          mcuGpioPins: [],
          potWipers: [],
          ultrasonicEchoSensors: [],
        };
        this.nets.set(netId, net);
      }

      net.nodes.push(rec);

      const types = Array.isArray(rec.pinDef?.types) ? rec.pinDef.types : [];
      const isMcu = rec.componentId.startsWith('mcu.');
      const isPowerSource = isMcu || rec.componentId.startsWith('power.');
      const isGroundPin =
        isPowerSource &&
        (types.includes('ground') || DEFAULT_GROUND_PIN_IDS.has(rec.pinId));
      if (isGroundPin) {
        net.hasGround = true;
      }

      if (types.includes('power_out') && typeof rec.pinDef?.nominalVoltage === 'number') {
        if (!net.fixedPowerVoltages.includes(rec.pinDef.nominalVoltage)) {
          net.fixedPowerVoltages.push(rec.pinDef.nominalVoltage);
        }
      } else if (isMcu && DEFAULT_POWER_PIN_VOLTAGES.has(rec.pinId)) {
        const v = DEFAULT_POWER_PIN_VOLTAGES.get(rec.pinId);
        if (!net.fixedPowerVoltages.includes(v)) {
          net.fixedPowerVoltages.push(v);
        }
      }

      if (isMcu && Object.prototype.hasOwnProperty.call(ARDUINO_UNO_PIN_MAP, rec.pinId)) {
        const mapping = ARDUINO_UNO_PIN_MAP[rec.pinId];
        net.mcuGpioPins.push({
          instanceId: rec.instanceId,
          pinId: rec.pinId,
          port: mapping.port,
          bit: mapping.bit,
          adcChannel: mapping.adcChannel,
        });
      }

      if (rec.componentId === 'passive.potentiometer.10k' && rec.pinId === 'WIPER') {
        net.potWipers.push(rec.instanceId);
      }

      if (rec.componentId === 'sensors.ultrasonic.hc_sr04' && rec.pinId === 'ECHO') {
        net.ultrasonicEchoSensors.push(rec.instanceId);
      }
    }

    // 6. Build net-level resistor adjacency graph
    this.resistorGraph = new Map();
    const addResistorEdge = (netA, netB, resistanceOhms, instanceId) => {
      if (!netA || !netB || netA === netB) return;
      if (!this.resistorGraph.has(netA)) this.resistorGraph.set(netA, []);
      if (!this.resistorGraph.has(netB)) this.resistorGraph.set(netB, []);
      this.resistorGraph.get(netA).push({ toNet: netB, resistanceOhms, instanceId });
      this.resistorGraph.get(netB).push({ toNet: netA, resistanceOhms, instanceId });
    };

    for (const comp of this.circuit.components) {
      if (comp?.componentId !== 'passive.resistor.through_hole') continue;
      const netA = this.pinToNet.get(pinKey(comp.instanceId, 'A'));
      const netB = this.pinToNet.get(pinKey(comp.instanceId, 'B'));
      const def = this.componentDefs.get(comp.componentId);
      const rawR =
        comp.properties?.resistanceOhms ??
        def?.defaultProperties?.resistanceOhms ??
        def?.electrical?.defaultResistanceOhms ??
        220;
      const resistanceOhms = Math.max(0, Number(rawR) || 0);
      addResistorEdge(netA, netB, resistanceOhms, comp.instanceId);
    }
  }

  /**
   * Computes minimum series resistance from `startNetId` to every reachable net
   * across resistor edges without traversing past fixed rails or blocked nets.
   *
   * @param {string} startNetId
   * @param {Set<string>} [blockedNets]
   * @param {(net: any) => boolean} [isTerminalNet]
   * @returns {Map<string, number>}
   */
  computeResistiveDistances(startNetId, blockedNets = null, isTerminalNet = null) {
    const dist = new Map();
    if (!startNetId || !this.nets.has(startNetId)) {
      return dist;
    }

    dist.set(startNetId, 0);
    const visited = new Set();

    while (true) {
      let currentNet = null;
      let bestDist = Infinity;
      for (const [netId, d] of dist.entries()) {
        if (!visited.has(netId) && d < bestDist) {
          bestDist = d;
          currentNet = netId;
        }
      }

      if (currentNet === null) break;
      visited.add(currentNet);

      // Do not expand through fixed-potential terminal nets (except at the start net)
      if (currentNet !== startNetId && isTerminalNet) {
        const netObj = this.nets.get(currentNet);
        if (netObj && isTerminalNet(netObj)) {
          continue;
        }
      }

      const edges = this.resistorGraph.get(currentNet);
      if (!edges) continue;

      for (const edge of edges) {
        if (blockedNets && blockedNets.has(edge.toNet)) {
          continue;
        }
        const candidateDist = bestDist + edge.resistanceOhms;
        const prev = dist.get(edge.toNet);
        if (prev === undefined || candidateDist < prev) {
          dist.set(edge.toNet, candidateDist);
        }
      }
    }

    return dist;
  }

  /**
   * Resolves the voltage of a fixed rail or active GPIO net (used for potentiometer terminals).
   *
   * @param {string | undefined} netId
   * @param {Record<string, { direction: string, level: 0 | 1, pwmDuty?: number, voltage: number }>} [gpioState]
   * @returns {number | null}
   */
  resolveNetDirectVoltage(netId, gpioState = null) {
    if (!netId) return null;
    const net = this.nets.get(netId);
    if (!net) return null;

    if (net.fixedPowerVoltages.length > 0) {
      return Math.max(...net.fixedPowerVoltages);
    }
    if (net.hasGround) {
      return 0;
    }
    if (gpioState && net.mcuGpioPins.length > 0) {
      for (const pin of net.mcuGpioPins) {
        const state = gpioState[pin.pinId];
        if (state && state.direction === 'output') {
          return this.effectiveGpioVoltage(state);
        }
      }
    }
    return null;
  }

  /**
   * Computes effective voltage of an output GPIO pin accounting for PWM duty.
   *
   * @param {{ direction: string, level: 0 | 1, pwmDuty?: number, voltage: number }} pinState
   * @returns {number}
   */
  effectiveGpioVoltage(pinState) {
    if (!pinState || pinState.direction !== 'output') {
      return 0;
    }
    if (typeof pinState.pwmDuty === 'number' && Number.isFinite(pinState.pwmDuty)) {
      return clamp(pinState.pwmDuty, 0, 1) * 5.0;
    }
    if (typeof pinState.voltage === 'number' && Number.isFinite(pinState.voltage)) {
      return clamp(pinState.voltage, 0, 5.5);
    }
    return pinState.level === 1 ? 5.0 : 0.0;
  }

  /**
   * Computes a potentiometer instance's wiper analog voltage (0.0 - 5.0V).
   *
   * @param {string} instanceId
   * @param {Record<string, any>} [gpioState]
   * @returns {number}
   */
  getPotentiometerWiperVoltage(instanceId, gpioState = null) {
    const pos = this.potPositions.get(instanceId) ?? 0.5;
    const vccNet = this.pinToNet.get(pinKey(instanceId, 'VCC'));
    const gndNet = this.pinToNet.get(pinKey(instanceId, 'GND'));

    const vTop = this.resolveNetDirectVoltage(vccNet, gpioState);
    const vBot = this.resolveNetDirectVoltage(gndNet, gpioState);

    if (vTop !== null && vBot !== null) {
      return roundTo(clamp(vBot + pos * (vTop - vBot), 0, 5.0), 4);
    }
    if (vTop !== null) {
      return roundTo(clamp(vTop, 0, 5.0), 4);
    }
    if (vBot !== null) {
      return roundTo(clamp(vBot, 0, 5.0), 4);
    }
    return 0;
  }

  /**
   * Returns the forced external digital input level (`0` | `1` | `null` floating)
   * on an Arduino Uno GPIO pin (e.g. `D2`, `A0`) driven by buttons, pull-up/pull-down
   * resistors, or power/ground rails.
   *
   * Returning `null` indicates the pin is floating externally so AVR `INPUT_PULLUP`
   * pulls it HIGH cleanly.
   *
   * @param {string} pinId
   * @param {Record<string, any>} [gpioState]
   * @returns {0 | 1 | null}
   */
  getForcedGpioLevel(pinId, gpioState = null) {
    const mcu = this.mcuInstances[0];
    if (!mcu) return null;

    const startNetId = this.pinToNet.get(pinKey(mcu.instanceId, pinId));
    if (!startNetId) return null;

    const startNet = this.nets.get(startNetId);
    if (!startNet) return null;

    // 1. Direct (0 Ohm) rail connection always takes priority over resistive pull-ups/downs
    const directGnd = startNet.hasGround;
    const directPower = startNet.fixedPowerVoltages.length > 0;
    if (directGnd) {
      return 0;
    }
    if (directPower) {
      return 1;
    }

    // 1b. Active push-pull sensor outputs (e.g. HC-SR04 ECHO pin)
    if (startNet.ultrasonicEchoSensors && startNet.ultrasonicEchoSensors.length > 0) {
      for (const sensorId of startNet.ultrasonicEchoSensors) {
        if (this.isComponentPowered(sensorId, gpioState)) {
          return this.ultrasonicEchoActive.get(sensorId) === true ? 1 : 0;
        }
      }
    }

    // 2. Resistive pull-up / pull-down / voltage divider search
    const distances = this.computeResistiveDistances(
      startNetId,
      null,
      (net) => net.hasGround || net.fixedPowerVoltages.length > 0
    );

    let minGndR = Infinity;
    let minVccR = Infinity;
    let bestVccV = 5.0;

    for (const [netId, r] of distances.entries()) {
      if (netId === startNetId) continue;
      const net = this.nets.get(netId);
      if (!net) continue;
      if (net.hasGround && r < minGndR) {
        minGndR = r;
      }
      if (net.fixedPowerVoltages.length > 0 && r < minVccR) {
        minVccR = r;
        bestVccV = Math.max(...net.fixedPowerVoltages);
      }
    }

    const hasGndPath = Number.isFinite(minGndR);
    const hasVccPath = Number.isFinite(minVccR);

    if (hasGndPath && hasVccPath) {
      const denom = minGndR + minVccR;
      const dividerV = denom > 0 ? bestVccV * (minGndR / denom) : 0;
      return dividerV >= 2.5 ? 1 : 0;
    }
    if (hasGndPath) {
      return 0;
    }
    if (hasVccPath) {
      return 1;
    }

    // 3. Potentiometer wiper connected to pin
    if (startNet.potWipers.length > 0) {
      const wiperV = this.getPotentiometerWiperVoltage(startNet.potWipers[0], gpioState);
      return wiperV >= 2.5 ? 1 : 0;
    }

    // Floating (no external driver) -> lets AVR INPUT_PULLUP pull pin HIGH
    return null;
  }

  /**
   * Returns a map of forced digital input levels for all Arduino Uno GPIO pins.
   *
   * @param {Record<string, any>} [gpioState]
   * @returns {Map<string, 0 | 1 | null>}
   */
  getAllForcedGpioLevels(gpioState = null) {
    const result = new Map();
    for (const pinId of Object.keys(ARDUINO_UNO_PIN_MAP)) {
      result.set(pinId, this.getForcedGpioLevel(pinId, gpioState));
    }
    return result;
  }

  /**
   * Computes live analog voltage (0.0 - 5.0V) on an ATmega328P ADC channel (0..5 -> A0..A5).
   *
   * @param {number} channel
   * @param {Record<string, any>} [gpioState]
   * @returns {number}
   */
  getAdcVoltage(channel, gpioState = null) {
    const pinId = ADC_CHANNEL_TO_PIN_ID[channel];
    const mcu = this.mcuInstances[0];
    if (!pinId || !mcu) return 0;

    const startNetId = this.pinToNet.get(pinKey(mcu.instanceId, pinId));
    if (!startNetId) return 0;

    const startNet = this.nets.get(startNetId);
    if (!startNet) return 0;

    // 1. Direct potentiometer wiper on ADC pin net
    if (startNet.potWipers.length > 0) {
      return this.getPotentiometerWiperVoltage(startNet.potWipers[0], gpioState);
    }

    // 2. Direct power or ground rail
    if (startNet.fixedPowerVoltages.length > 0) {
      return clamp(Math.max(...startNet.fixedPowerVoltages), 0, 5.0);
    }
    if (startNet.hasGround) {
      return 0;
    }

    // 3. Resistive path to potentiometer wiper or voltage divider
    const distances = this.computeResistiveDistances(
      startNetId,
      null,
      (net) => net.hasGround || net.fixedPowerVoltages.length > 0 || net.potWipers.length > 0
    );

    let bestPotR = Infinity;
    let bestPotV = null;
    let minGndR = Infinity;
    let minVccR = Infinity;
    let bestVccV = 5.0;

    for (const [netId, r] of distances.entries()) {
      if (netId === startNetId) continue;
      const net = this.nets.get(netId);
      if (!net) continue;

      if (net.potWipers.length > 0 && r < bestPotR) {
        bestPotR = r;
        bestPotV = this.getPotentiometerWiperVoltage(net.potWipers[0], gpioState);
      }
      if (net.hasGround && r < minGndR) {
        minGndR = r;
      }
      if (net.fixedPowerVoltages.length > 0 && r < minVccR) {
        minVccR = r;
        bestVccV = Math.max(...net.fixedPowerVoltages);
      }
    }

    if (bestPotV !== null) {
      return bestPotV;
    }
    if (Number.isFinite(minGndR) && Number.isFinite(minVccR)) {
      const denom = minGndR + minVccR;
      return denom > 0 ? roundTo(clamp(bestVccV * (minGndR / denom), 0, 5.0), 4) : 0;
    }
    if (Number.isFinite(minVccR)) {
      return clamp(bestVccV, 0, 5.0);
    }
    return 0;
  }

  /**
   * Returns true if a 5V active peripheral (e.g. SG90 Servo, HC-SR04) has valid
   * VCC and GND power rail connections (VCC - GND >= 4.0V).
   *
   * @param {string} instanceId
   * @param {Record<string, any>} [gpioState]
   * @returns {boolean}
   */
  isComponentPowered(instanceId, gpioState = null) {
    const vccNet = this.pinToNet.get(pinKey(instanceId, 'VCC'));
    const gndNet = this.pinToNet.get(pinKey(instanceId, 'GND'));
    const vVcc = this.resolveNetDirectVoltage(vccNet, gpioState);
    const vGnd = this.resolveNetDirectVoltage(gndNet, gpioState);
    return vVcc !== null && vGnd !== null && vVcc - vGnd >= 4.0;
  }

  /**
   * Finds MCU GPIO pins electrically connected to `instanceId::pinId`
   * (either directly on the same net or through series resistors).
   *
   * @param {string} instanceId
   * @param {string} pinId
   * @returns {Array<{ instanceId: string, pinId: string, port: string, bit: number, resistance: number }>}
   */
  findConnectedMcuPins(instanceId, pinId) {
    const netId = this.pinToNet.get(pinKey(instanceId, pinId));
    if (!netId) return [];
    const net = this.nets.get(netId);
    if (!net) return [];

    if (net.mcuGpioPins.length > 0) {
      return net.mcuGpioPins.map((p) => ({ ...p, resistance: 0 }));
    }

    const distances = this.computeResistiveDistances(
      netId,
      null,
      (n) => n.hasGround || n.fixedPowerVoltages.length > 0 || n.mcuGpioPins.length > 0
    );
    const found = [];
    for (const [candidateNetId, r] of distances.entries()) {
      if (candidateNetId === netId) continue;
      const candidateNet = this.nets.get(candidateNetId);
      if (!candidateNet || candidateNet.mcuGpioPins.length === 0) continue;
      for (const p of candidateNet.mcuGpioPins) {
        found.push({ ...p, resistance: r });
      }
    }
    return found;
  }

  /**
   * Returns current clamped distance in cm (2..400) for an HC-SR04 instance.
   *
   * @param {string} instanceId
   * @returns {number}
   */
  getUltrasonicDistanceCm(instanceId) {
    const comp = this.componentsById.get(instanceId);
    const def = comp ? this.componentDefs.get(comp.componentId) : null;
    const raw =
      this.sensorValues.get(instanceId) ??
      comp?.properties?.distanceCm ??
      def?.defaultProperties?.distanceCm ??
      42;
    const num = Number(raw);
    return Number.isFinite(num) ? clamp(num, 2, 400) : 42;
  }

  /**
   * Updates the active ECHO pulse state for an HC-SR04 instance.
   *
   * @param {string} instanceId
   * @param {boolean} active
   */
  setUltrasonicEchoActive(instanceId, active) {
    this.ultrasonicEchoActive.set(instanceId, Boolean(active));
  }

  /**
   * Returns all HC-SR04 ultrasonic sensors whose TRIG pin is connected to MCU `pinId`.
   *
   * @param {string} pinId
   * @param {Record<string, any>} [gpioState]
   * @returns {Array<{ instanceId: string, powered: boolean, echoPinIds: string[] }>}
   */
  getUltrasonicSensorsForTrigPin(pinId, gpioState = null) {
    const matches = [];
    for (const comp of this.circuit.components) {
      if (comp?.componentId !== 'sensors.ultrasonic.hc_sr04') continue;
      const trigPins = this.findConnectedMcuPins(comp.instanceId, 'TRIG');
      if (!trigPins.some((p) => p.pinId === pinId)) continue;
      const echoPins = this.findConnectedMcuPins(comp.instanceId, 'ECHO').map((p) => p.pinId);
      matches.push({
        instanceId: comp.instanceId,
        powered: this.isComponentPowered(comp.instanceId, gpioState),
        echoPinIds: echoPins,
      });
    }
    return matches;
  }

  /**
   * Shared Ohm's law forward-biased diode channel solver used by single LEDs and RGB LEDs.
   *
   * @param {string | undefined} anodeNetId
   * @param {string | undefined} cathodeNetId
   * @param {number} forwardVoltage
   * @param {Record<string, any>} gpioState
   * @returns {{ sourceVoltage: number, totalResistanceOhms: number, currentMa: number }}
   */
  evaluateDiodeChannel(anodeNetId, cathodeNetId, forwardVoltage, gpioState) {
    if (!anodeNetId || !cathodeNetId || anodeNetId === cathodeNetId) {
      return {
        sourceVoltage: 0,
        totalResistanceOhms: 0,
        currentMa: 0,
      };
    }

    const isFixedTerminal = (net) => {
      if (net.hasGround || net.fixedPowerVoltages.length > 0) return true;
      for (const pin of net.mcuGpioPins) {
        if (gpioState?.[pin.pinId]?.direction === 'output') return true;
      }
      return false;
    };

    const anodeDistances = this.computeResistiveDistances(
      anodeNetId,
      new Set([cathodeNetId]),
      isFixedTerminal
    );

    const sources = [];
    for (const [netId, r] of anodeDistances.entries()) {
      const net = this.nets.get(netId);
      if (!net) continue;

      if (net.fixedPowerVoltages.length > 0) {
        sources.push({ voltage: Math.max(...net.fixedPowerVoltages), resistance: r });
      }
      for (const pin of net.mcuGpioPins) {
        const st = gpioState?.[pin.pinId];
        if (st && st.direction === 'output') {
          sources.push({ voltage: this.effectiveGpioVoltage(st), resistance: r });
        }
      }
    }

    const cathodeDistances = this.computeResistiveDistances(
      cathodeNetId,
      new Set([anodeNetId]),
      isFixedTerminal
    );

    const sinks = [];
    for (const [netId, r] of cathodeDistances.entries()) {
      const net = this.nets.get(netId);
      if (!net) continue;

      if (net.hasGround) {
        sinks.push({ voltage: 0, resistance: r });
      }
      for (const pin of net.mcuGpioPins) {
        const st = gpioState?.[pin.pinId];
        if (st && st.direction === 'output') {
          sinks.push({ voltage: this.effectiveGpioVoltage(st), resistance: r });
        }
      }
    }

    let bestSourceVoltage = 0;
    let bestTotalResistance = 0;
    let bestCurrentMa = 0;
    let foundCircuitPath = false;

    for (const src of sources) {
      for (const snk of sinks) {
        const effectiveV = Math.max(0, src.voltage - snk.voltage);
        const totalR = src.resistance + snk.resistance;
        const currentMa =
          totalR > 0
            ? Math.max(0, ((effectiveV - forwardVoltage) / totalR) * 1000)
            : effectiveV > forwardVoltage
              ? 999
              : 0;

        if (
          !foundCircuitPath ||
          currentMa > bestCurrentMa ||
          (currentMa === bestCurrentMa && effectiveV > bestSourceVoltage)
        ) {
          foundCircuitPath = true;
          bestSourceVoltage = effectiveV;
          bestTotalResistance = totalR;
          bestCurrentMa = currentMa;
        }
      }
    }

    return {
      sourceVoltage: bestSourceVoltage,
      totalResistanceOhms: bestTotalResistance,
      currentMa: bestCurrentMa,
    };
  }

  /**
   * Evaluates Ohm's law LED model for a single `actuator.led.5mm` instance.
   *
   * @param {any} comp
   * @param {Record<string, any>} gpioState
   */
  evaluateLed(comp, gpioState) {
    const def = this.componentDefs.get(comp.componentId);
    const forwardVoltage = Number(
      comp.properties?.forwardVoltage ??
        def?.defaultProperties?.forwardVoltage ??
        def?.electrical?.forwardVoltage ??
        2.0
    );
    const maxCurrentMa = Number(
      comp.properties?.maxCurrentMa ??
        def?.defaultProperties?.maxCurrentMa ??
        def?.electrical?.maxCurrentMa ??
        20
    );
    const color = String(comp.properties?.color ?? def?.defaultProperties?.color ?? 'red');

    const anodeNetId = this.pinToNet.get(pinKey(comp.instanceId, 'ANODE'));
    const cathodeNetId = this.pinToNet.get(pinKey(comp.instanceId, 'CATHODE'));

    const ch = this.evaluateDiodeChannel(anodeNetId, cathodeNetId, forwardVoltage, gpioState);

    const lit = ch.currentMa >= 0.5;
    const brightness = roundTo(Math.min(1, ch.currentMa / 15), 4);
    const overCurrent = ch.currentMa > maxCurrentMa;

    const warnings = [];
    if (overCurrent) {
      if (ch.totalResistanceOhms <= 0) {
        warnings.push(
          `${comp.label} over-current (${roundTo(ch.currentMa, 1)} mA > ${maxCurrentMa} mA max): no series current-limiting resistor detected.`
        );
      } else {
        warnings.push(
          `${comp.label} over-current (${roundTo(ch.currentMa, 1)} mA > ${maxCurrentMa} mA max) with ${ch.totalResistanceOhms} Ω series resistance.`
        );
      }
    }

    const frame = {
      state: {
        lit,
        brightness,
        currentMa: roundTo(ch.currentMa, 2),
        sourceVoltage: roundTo(ch.sourceVoltage, 3),
        forwardVoltage,
        totalResistanceOhms: ch.totalResistanceOhms,
        overCurrent,
        color,
      },
    };
    if (warnings.length > 0) {
      frame.warnings = warnings;
    }
    return frame;
  }

  /**
   * Evaluates 3-channel independent Ohm's law RGB LED (`actuator.rgb_led.common_cathode`).
   * Forward voltages: R = 2.0V, G = 3.0V, B = 3.2V to shared CATHODE -> GND.
   *
   * @param {any} comp
   * @param {Record<string, any>} gpioState
   */
  evaluateRgbLed(comp, gpioState) {
    const def = this.componentDefs.get(comp.componentId);
    const maxCurrentMa = Number(
      comp.properties?.maxCurrentMa ??
        def?.defaultProperties?.maxCurrentMa ??
        def?.electrical?.maxCurrentMa ??
        20
    );

    const cathodeNetId = this.pinToNet.get(pinKey(comp.instanceId, 'CATHODE'));
    const channels = [
      { pin: 'R', vf: 2.0 },
      { pin: 'G', vf: 3.0 },
      { pin: 'B', vf: 3.2 },
    ];

    const results = {};
    const warnings = [];
    let anyOverCurrent = false;

    for (const cfg of channels) {
      const anodeNetId = this.pinToNet.get(pinKey(comp.instanceId, cfg.pin));
      const ch = this.evaluateDiodeChannel(anodeNetId, cathodeNetId, cfg.vf, gpioState);
      results[cfg.pin] = ch;
      if (ch.currentMa > maxCurrentMa) {
        anyOverCurrent = true;
        if (ch.totalResistanceOhms <= 0) {
          warnings.push(
            `${comp.label} channel ${cfg.pin} over-current (${roundTo(ch.currentMa, 1)} mA > ${maxCurrentMa} mA max): no series current-limiting resistor detected.`
          );
        } else {
          warnings.push(
            `${comp.label} channel ${cfg.pin} over-current (${roundTo(ch.currentMa, 1)} mA > ${maxCurrentMa} mA max) with ${ch.totalResistanceOhms} Ω series resistance.`
          );
        }
      }
    }

    const r = roundTo(Math.min(1, results.R.currentMa / 15), 4);
    const g = roundTo(Math.min(1, results.G.currentMa / 15), 4);
    const b = roundTo(Math.min(1, results.B.currentMa / 15), 4);
    const lit =
      results.R.currentMa >= 0.5 || results.G.currentMa >= 0.5 || results.B.currentMa >= 0.5;

    const frame = {
      state: {
        r,
        g,
        b,
        lit,
        currentMaR: roundTo(results.R.currentMa, 2),
        currentMaG: roundTo(results.G.currentMa, 2),
        currentMaB: roundTo(results.B.currentMa, 2),
        overCurrent: anyOverCurrent,
      },
    };
    if (warnings.length > 0) {
      frame.warnings = warnings;
    }
    return frame;
  }

  /**
   * Evaluates SG90 Servo Motor (`actuators.servo.sg90`) from cycle-exact SIG pulse width.
   * Maps 1000..2000 us (clamped 500..2500 us) -> angleDeg (0..180 deg).
   *
   * @param {any} comp
   * @param {Record<string, any>} gpioState
   * @param {any} timingContext
   */
  evaluateServo(comp, gpioState, timingContext) {
    const def = this.componentDefs.get(comp.componentId);
    const defaultAngle = Number(
      comp.properties?.angleDeg ?? def?.defaultProperties?.angleDeg ?? 90
    );
    const powered = this.isComponentPowered(comp.instanceId, gpioState);
    const sigPins = this.findConnectedMcuPins(comp.instanceId, 'SIG');

    let pulseWidthUs = 0;
    let angleDeg = this.servoAngles.get(comp.instanceId) ?? clamp(defaultAngle, 0, 180);

    if (powered && sigPins.length > 0 && timingContext?.pins) {
      for (const pin of sigPins) {
        const pinTiming = timingContext.pins[pin.pinId];
        const rawPulseUs = Number(pinTiming?.lastPulseWidthUs ?? 0);
        if (rawPulseUs > 0) {
          pulseWidthUs = roundTo(clamp(rawPulseUs, 500, 2500), 2);
          angleDeg = roundTo(clamp(((pulseWidthUs - 1000) / 1000) * 180, 0, 180), 2);
          this.servoAngles.set(comp.instanceId, angleDeg);
          break;
        }
      }
    }

    return {
      state: {
        angleDeg: roundTo(angleDeg, 2),
        pulseWidthUs,
        powered,
      },
    };
  }

  /**
   * Evaluates Piezo Buzzer (`actuator.buzzer.piezo`) toggle frequency from pin
   * transitions over the completed tick window.
   *
   * @param {any} comp
   * @param {Record<string, any>} gpioState
   * @param {any} timingContext
   */
  evaluateBuzzer(comp, gpioState, timingContext) {
    const posNetId = this.pinToNet.get(pinKey(comp.instanceId, 'POS'));
    const negNetId = this.pinToNet.get(pinKey(comp.instanceId, 'NEG'));

    if (!posNetId || !negNetId || posNetId === negNetId) {
      return {
        state: {
          active: false,
          frequencyHz: 0,
        },
      };
    }

    const posMcuPins = this.findConnectedMcuPins(comp.instanceId, 'POS');
    const negMcuPins = this.findConnectedMcuPins(comp.instanceId, 'NEG');

    const hasReturnPath = (netId) => {
      const distances = this.computeResistiveDistances(
        netId,
        null,
        (n) => n.hasGround || n.fixedPowerVoltages.length > 0 || n.mcuGpioPins.length > 0
      );
      for (const candidateNetId of distances.keys()) {
        const net = this.nets.get(candidateNetId);
        if (!net) continue;
        if (net.hasGround || net.fixedPowerVoltages.length > 0) return true;
        if (net.mcuGpioPins.some((p) => gpioState?.[p.pinId]?.direction === 'output')) return true;
      }
      return false;
    };

    const extractPinFreq = (pinList) => {
      if (!timingContext?.pins) return 0;
      let maxFreq = 0;
      for (const pin of pinList) {
        const pinTiming = timingContext.pins[pin.pinId];
        if (!pinTiming) continue;
        let freq = 0;
        if (typeof pinTiming.frequencyHz === 'number' && Number.isFinite(pinTiming.frequencyHz)) {
          freq = pinTiming.frequencyHz;
        } else if (
          typeof pinTiming.transitions === 'number' &&
          pinTiming.transitions >= 2 &&
          timingContext.windowCycles > 0 &&
          timingContext.clockHz > 0
        ) {
          freq = ((pinTiming.transitions / 2) * timingContext.clockHz) / timingContext.windowCycles;
        }
        if (freq > maxFreq) {
          maxFreq = freq;
        }
      }
      return maxFreq;
    };

    let frequencyHz = 0;
    if (posMcuPins.length > 0 && hasReturnPath(negNetId)) {
      frequencyHz = Math.max(frequencyHz, extractPinFreq(posMcuPins));
    }
    if (negMcuPins.length > 0 && hasReturnPath(posNetId)) {
      frequencyHz = Math.max(frequencyHz, extractPinFreq(negMcuPins));
    }

    frequencyHz = roundTo(frequencyHz, 2);
    return {
      state: {
        active: frequencyHz >= 20,
        frequencyHz,
      },
    };
  }

  /**
   * Evaluates HC-SR04 Ultrasonic Distance Sensor (`sensors.ultrasonic.hc_sr04`).
   *
   * @param {any} comp
   */
  evaluateUltrasonic(comp) {
    const distanceCm = roundTo(this.getUltrasonicDistanceCm(comp.instanceId), 2);
    const echoActive = this.ultrasonicEchoActive.get(comp.instanceId) === true;
    return {
      state: {
        distanceCm,
        echoActive,
      },
    };
  }

  /**
   * Evaluates all simulatable peripheral instances in the circuit against the
   * current MCU GPIO snapshot and cycle-level pin timing telemetry.
   *
   * @param {Record<string, { direction: 'input' | 'output', level: 0 | 1, pwmDuty?: number, voltage: number }>} gpioState
   * @param {{ clockHz?: number, windowCycles?: number, pins?: Record<string, { transitions?: number, lastPulseWidthUs?: number, frequencyHz?: number }> } | null} [timingContext]
   * @returns {Record<string, { state: Record<string, number | boolean | string>, warnings?: string[] }>}
   */
  evaluatePeripherals(gpioState = {}, timingContext = null) {
    const peripherals = {};

    for (const comp of this.circuit.components) {
      if (!comp || typeof comp.instanceId !== 'string') continue;

      switch (comp.componentId) {
        case 'actuator.led.5mm': {
          peripherals[comp.instanceId] = this.evaluateLed(comp, gpioState);
          break;
        }
        case 'actuator.rgb_led.common_cathode': {
          peripherals[comp.instanceId] = this.evaluateRgbLed(comp, gpioState);
          break;
        }
        case 'actuators.servo.sg90': {
          peripherals[comp.instanceId] = this.evaluateServo(comp, gpioState, timingContext);
          break;
        }
        case 'actuator.buzzer.piezo': {
          peripherals[comp.instanceId] = this.evaluateBuzzer(comp, gpioState, timingContext);
          break;
        }
        case 'sensors.ultrasonic.hc_sr04': {
          peripherals[comp.instanceId] = this.evaluateUltrasonic(comp);
          break;
        }
        case 'passive.pushbutton.tactile': {
          peripherals[comp.instanceId] = {
            state: {
              pressed: this.buttonStates.get(comp.instanceId) === true,
            },
          };
          break;
        }
        case 'passive.potentiometer.10k': {
          const def = this.componentDefs.get(comp.componentId);
          const position = this.potPositions.get(comp.instanceId) ?? 0.5;
          const voltage = this.getPotentiometerWiperVoltage(comp.instanceId, gpioState);
          const resistanceOhms = Number(
            comp.properties?.resistanceOhms ??
              def?.defaultProperties?.resistanceOhms ??
              def?.electrical?.defaultResistanceOhms ??
              10000
          );
          peripherals[comp.instanceId] = {
            state: {
              position: roundTo(position, 4),
              voltage,
              resistanceOhms,
            },
          };
          break;
        }
        default:
          break;
      }
    }

    return peripherals;
  }
}
