import type { CircuitDocument } from '@nextgen/circuit-schema';

export interface FirmwareTemplate {
  id: string;
  name: string;
  category: 'Basics' | 'Input' | 'PWM & RGB' | 'Robotics' | 'Sensors';
  difficulty: 'Beginner' | 'Intermediate';
  description: string;
  boardFqbn: string;
  partsSummary: readonly string[];
  recommendedPins: readonly string[];
  circuit: CircuitDocument;
  code: string;
}

export const FIRMWARE_TEMPLATES: readonly FirmwareTemplate[] = [
  {
    id: 'arduino-uno-led-blink-serial',
    name: 'LED Blink + Serial (Pin 13)',
    category: 'Basics',
    difficulty: 'Beginner',
    description:
      'Classic Arduino Uno hardware starter: toggles a 5mm Red LED on D13 through a 220 Ω current-limiting resistor while streaming status over 9600-baud UART Serial.',
    boardFqbn: 'arduino:avr:uno',
    partsSummary: ['Arduino Uno R3', 'Breadboard 830', '220 Ω Resistor', '5mm Red LED'],
    recommendedPins: ['D13 -> R1 (220Ω) -> LED Anode', 'LED Cathode -> GND'],
    circuit: {
      schemaVersion: '1.0.0',
      units: 'mm',
      components: [
        {
          instanceId: 'mcu-1',
          componentId: 'mcu.arduino.uno_r3',
          label: 'U1',
          transform3d: { position: [-60.96, 0, 0], rotation: [0, 0, 0] },
          position2d: { x: 60, y: 120 },
          properties: {},
          locked: false,
        },
        {
          instanceId: 'bb-1',
          componentId: 'breadboard.full_830',
          label: 'BB1',
          transform3d: { position: [76.2, 0, 0], rotation: [0, 0, 0] },
          position2d: { x: 380, y: 310 },
          properties: {},
          locked: false,
        },
        {
          instanceId: 'res-1',
          componentId: 'passive.resistor.through_hole',
          label: 'R1',
          transform3d: { position: [44.45, 9.5, -8.89], rotation: [0, 0, 0] },
          position2d: { x: 360, y: 95 },
          properties: { resistanceOhms: 220, tolerancePercent: 5, powerRatingWatts: 0.25 },
          locked: false,
        },
        {
          instanceId: 'led-1',
          componentId: 'actuator.led.5mm',
          label: 'D1',
          transform3d: { position: [63.5, 9.5, -8.89], rotation: [0, 0, 0] },
          position2d: { x: 620, y: 95 },
          properties: { color: 'red', forwardVoltage: 2.0, maxCurrentMa: 20 },
          locked: false,
        },
      ],
      connections: [
        {
          connectionId: 'wire-1',
          from: { instanceId: 'mcu-1', pinId: 'D13' },
          to: { instanceId: 'bb-1', pinId: 'T15_A' },
          netName: 'NET_D13',
          color: '#06b6d4',
          waypoints3d: [],
          signalType: 'digital',
        },
        {
          connectionId: 'wire-2',
          from: { instanceId: 'bb-1', pinId: 'T15' },
          to: { instanceId: 'res-1', pinId: 'A' },
          netName: 'NET_D13',
          color: '#06b6d4',
          waypoints3d: [],
          signalType: 'digital',
        },
        {
          connectionId: 'wire-3',
          from: { instanceId: 'res-1', pinId: 'B' },
          to: { instanceId: 'bb-1', pinId: 'T25' },
          netName: 'NET_LED_A',
          color: '#f97316',
          waypoints3d: [],
          signalType: 'passive',
        },
        {
          connectionId: 'wire-4',
          from: { instanceId: 'bb-1', pinId: 'T25_A' },
          to: { instanceId: 'led-1', pinId: 'ANODE' },
          netName: 'NET_LED_A',
          color: '#f97316',
          waypoints3d: [],
          signalType: 'passive',
        },
        {
          connectionId: 'wire-5',
          from: { instanceId: 'led-1', pinId: 'CATHODE' },
          to: { instanceId: 'bb-1', pinId: 'RAIL_TOP_NEG_3' },
          netName: 'GND',
          color: '#1e293b',
          waypoints3d: [],
          signalType: 'ground',
        },
        {
          connectionId: 'wire-6',
          from: { instanceId: 'bb-1', pinId: 'RAIL_TOP_NEG_1' },
          to: { instanceId: 'mcu-1', pinId: 'GND_TOP' },
          netName: 'GND',
          color: '#1e293b',
          waypoints3d: [],
          signalType: 'ground',
        },
      ],
    },
    code: `#include <Arduino.h>

void setup() {
  pinMode(13, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  digitalWrite(13, HIGH);
  Serial.println("LED ON");
  delay(1000);
  digitalWrite(13, LOW);
  Serial.println("LED OFF");
  delay(1000);
}
`,
  },
  {
    id: 'arduino-uno-button-led',
    name: 'Push Button Controlled LED',
    category: 'Input',
    difficulty: 'Beginner',
    description:
      'Reads a tactile push button on D2 with internal INPUT_PULLUP to drive a Green LED on D13 and log press/release events over Serial.',
    boardFqbn: 'arduino:avr:uno',
    partsSummary: ['Arduino Uno R3', 'Breadboard 830', 'Tactile Button', '220 Ω Resistor', 'Green LED'],
    recommendedPins: ['D2 -> SW1 -> GND', 'D13 -> R1 (220Ω) -> LED -> GND'],
    circuit: {
      schemaVersion: '1.0.0',
      units: 'mm',
      components: [
        {
          instanceId: 'mcu-1',
          componentId: 'mcu.arduino.uno_r3',
          label: 'U1',
          transform3d: { position: [-60.96, 0, 0], rotation: [0, 0, 0] },
          position2d: { x: 60, y: 120 },
          properties: {},
          locked: false,
        },
        {
          instanceId: 'bb-1',
          componentId: 'breadboard.full_830',
          label: 'BB1',
          transform3d: { position: [76.2, 0, 0], rotation: [0, 0, 0] },
          position2d: { x: 380, y: 380 },
          properties: {},
          locked: false,
        },
        {
          instanceId: 'btn-1',
          componentId: 'passive.pushbutton.tactile',
          label: 'SW1',
          transform3d: { position: [25.4, 9.5, 0], rotation: [0, 0, 0] },
          position2d: { x: 380, y: 230 },
          properties: { pressed: false },
          locked: false,
        },
        {
          instanceId: 'res-1',
          componentId: 'passive.resistor.through_hole',
          label: 'R1',
          transform3d: { position: [50.8, 9.5, -10.16], rotation: [0, 0, 0] },
          position2d: { x: 380, y: 70 },
          properties: { resistanceOhms: 220, tolerancePercent: 5, powerRatingWatts: 0.25 },
          locked: false,
        },
        {
          instanceId: 'led-1',
          componentId: 'actuator.led.5mm',
          label: 'D1',
          transform3d: { position: [71.12, 9.5, -10.16], rotation: [0, 0, 0] },
          position2d: { x: 640, y: 70 },
          properties: { color: 'green', forwardVoltage: 2.1, maxCurrentMa: 20 },
          locked: false,
        },
      ],
      connections: [
        {
          connectionId: 'wire-1',
          from: { instanceId: 'mcu-1', pinId: 'D2' },
          to: { instanceId: 'btn-1', pinId: '1A' },
          netName: 'NET_BTN',
          color: '#3b82f6',
          waypoints3d: [],
          signalType: 'digital',
        },
        {
          connectionId: 'wire-2',
          from: { instanceId: 'btn-1', pinId: '2A' },
          to: { instanceId: 'mcu-1', pinId: 'GND_1' },
          netName: 'GND',
          color: '#1e293b',
          waypoints3d: [],
          signalType: 'ground',
        },
        {
          connectionId: 'wire-3',
          from: { instanceId: 'mcu-1', pinId: 'D13' },
          to: { instanceId: 'res-1', pinId: 'A' },
          netName: 'NET_D13',
          color: '#10b981',
          waypoints3d: [],
          signalType: 'digital',
        },
        {
          connectionId: 'wire-4',
          from: { instanceId: 'res-1', pinId: 'B' },
          to: { instanceId: 'led-1', pinId: 'ANODE' },
          netName: 'NET_LED_A',
          color: '#f97316',
          waypoints3d: [],
          signalType: 'passive',
        },
        {
          connectionId: 'wire-5',
          from: { instanceId: 'led-1', pinId: 'CATHODE' },
          to: { instanceId: 'mcu-1', pinId: 'GND_TOP' },
          netName: 'GND',
          color: '#1e293b',
          waypoints3d: [],
          signalType: 'ground',
        },
      ],
    },
    code: `#include <Arduino.h>

const int BUTTON_PIN = 2;
const int LED_PIN = 13;

int lastButtonState = HIGH;

void setup() {
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("Push Button LED Ready (Button: D2, LED: D13)");
}

void loop() {
  int buttonState = digitalRead(BUTTON_PIN);
  bool pressed = (buttonState == LOW);

  digitalWrite(LED_PIN, pressed ? HIGH : LOW);

  if (buttonState != lastButtonState) {
    if (pressed) {
      Serial.println("BUTTON PRESSED -> LED ON");
    } else {
      Serial.println("BUTTON RELEASED -> LED OFF");
    }
    lastButtonState = buttonState;
  }

  delay(20);
}
`,
  },
  {
    id: 'arduino-uno-potentiometer-adc',
    name: 'Potentiometer Analog Read (A0)',
    category: 'Input',
    difficulty: 'Beginner',
    description:
      'Samples a 10 kΩ rotary potentiometer wiper on analog channel A0 every 250 ms, prints voltage to Serial, and illuminates an amber threshold LED on D13 above 2.5V.',
    boardFqbn: 'arduino:avr:uno',
    partsSummary: ['Arduino Uno R3', 'Breadboard 830', '10kΩ Potentiometer', '220 Ω Resistor', 'Amber LED'],
    recommendedPins: ['POT VCC -> 5V', 'POT Wiper -> A0', 'POT GND -> GND', 'D13 -> R1 -> LED'],
    circuit: {
      schemaVersion: '1.0.0',
      units: 'mm',
      components: [
        {
          instanceId: 'mcu-1',
          componentId: 'mcu.arduino.uno_r3',
          label: 'U1',
          transform3d: { position: [-60.96, 0, 0], rotation: [0, 0, 0] },
          position2d: { x: 60, y: 120 },
          properties: {},
          locked: false,
        },
        {
          instanceId: 'bb-1',
          componentId: 'breadboard.full_830',
          label: 'BB1',
          transform3d: { position: [76.2, 0, 0], rotation: [0, 0, 0] },
          position2d: { x: 380, y: 380 },
          properties: {},
          locked: false,
        },
        {
          instanceId: 'pot-1',
          componentId: 'passive.potentiometer.10k',
          label: 'RV1',
          transform3d: { position: [30.48, 9.5, 5.08], rotation: [0, 0, 0] },
          position2d: { x: 380, y: 220 },
          properties: { resistanceOhms: 10000, position: 0.65 },
          locked: false,
        },
        {
          instanceId: 'res-1',
          componentId: 'passive.resistor.through_hole',
          label: 'R1',
          transform3d: { position: [55.88, 9.5, -10.16], rotation: [0, 0, 0] },
          position2d: { x: 380, y: 70 },
          properties: { resistanceOhms: 220, tolerancePercent: 5, powerRatingWatts: 0.25 },
          locked: false,
        },
        {
          instanceId: 'led-1',
          componentId: 'actuator.led.5mm',
          label: 'D1',
          transform3d: { position: [76.2, 9.5, -10.16], rotation: [0, 0, 0] },
          position2d: { x: 640, y: 70 },
          properties: { color: 'yellow', forwardVoltage: 2.0, maxCurrentMa: 20 },
          locked: false,
        },
      ],
      connections: [
        {
          connectionId: 'wire-1',
          from: { instanceId: 'mcu-1', pinId: '5V' },
          to: { instanceId: 'pot-1', pinId: 'VCC' },
          netName: '5V',
          color: '#ef4444',
          waypoints3d: [],
          signalType: 'power',
        },
        {
          connectionId: 'wire-2',
          from: { instanceId: 'pot-1', pinId: 'WIPER' },
          to: { instanceId: 'mcu-1', pinId: 'A0' },
          netName: 'NET_A0',
          color: '#a855f7',
          waypoints3d: [],
          signalType: 'analog',
        },
        {
          connectionId: 'wire-3',
          from: { instanceId: 'pot-1', pinId: 'GND' },
          to: { instanceId: 'mcu-1', pinId: 'GND_1' },
          netName: 'GND',
          color: '#1e293b',
          waypoints3d: [],
          signalType: 'ground',
        },
        {
          connectionId: 'wire-4',
          from: { instanceId: 'mcu-1', pinId: 'D13' },
          to: { instanceId: 'res-1', pinId: 'A' },
          netName: 'NET_D13',
          color: '#f59e0b',
          waypoints3d: [],
          signalType: 'digital',
        },
        {
          connectionId: 'wire-5',
          from: { instanceId: 'res-1', pinId: 'B' },
          to: { instanceId: 'led-1', pinId: 'ANODE' },
          netName: 'NET_LED_A',
          color: '#f97316',
          waypoints3d: [],
          signalType: 'passive',
        },
        {
          connectionId: 'wire-6',
          from: { instanceId: 'led-1', pinId: 'CATHODE' },
          to: { instanceId: 'mcu-1', pinId: 'GND_TOP' },
          netName: 'GND',
          color: '#1e293b',
          waypoints3d: [],
          signalType: 'ground',
        },
      ],
    },
    code: `#include <Arduino.h>

const int POT_PIN = A0;
const int LED_PIN = 13;

void setup() {
  pinMode(POT_PIN, INPUT);
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("Potentiometer Analog Read Ready (Wiper: A0)");
}

void loop() {
  int rawAdc = analogRead(POT_PIN);
  float voltage = (rawAdc * 5.0f) / 1023.0f;

  digitalWrite(LED_PIN, rawAdc > 512 ? HIGH : LOW);

  Serial.print("ADC=");
  Serial.print(rawAdc);
  Serial.print(" | Voltage=");
  Serial.print(voltage, 2);
  Serial.println("V");

  delay(250);
}
`,
  },
  {
    id: 'arduino-uno-rgb-pwm',
    name: 'RGB LED Color Cycle (PWM)',
    category: 'PWM & RGB',
    difficulty: 'Intermediate',
    description:
      'Drives a 5mm Common-Cathode RGB LED across Red, Green, Blue, Cyan, and Magenta using three 220 Ω resistors wired to PWM pins D9, D10, and D11.',
    boardFqbn: 'arduino:avr:uno',
    partsSummary: ['Arduino Uno R3', 'Breadboard 830', 'RGB LED', '3x 220 Ω Resistors'],
    recommendedPins: ['D11 -> R1 -> RGB.R', 'D10 -> R2 -> RGB.G', 'D9 -> R3 -> RGB.B', 'RGB.CATHODE -> GND'],
    circuit: {
      schemaVersion: '1.0.0',
      units: 'mm',
      components: [
        {
          instanceId: 'mcu-1',
          componentId: 'mcu.arduino.uno_r3',
          label: 'U1',
          transform3d: { position: [-60.96, 0, 0], rotation: [0, 0, 0] },
          position2d: { x: 50, y: 120 },
          properties: {},
          locked: false,
        },
        {
          instanceId: 'bb-1',
          componentId: 'breadboard.full_830',
          label: 'BB1',
          transform3d: { position: [76.2, 0, 0], rotation: [0, 0, 0] },
          position2d: { x: 380, y: 390 },
          properties: {},
          locked: false,
        },
        {
          instanceId: 'res-r',
          componentId: 'passive.resistor.through_hole',
          label: 'R1',
          transform3d: { position: [30.48, 9.5, -12.7], rotation: [0, 0, 0] },
          position2d: { x: 360, y: 60 },
          properties: { resistanceOhms: 220, tolerancePercent: 5, powerRatingWatts: 0.25 },
          locked: false,
        },
        {
          instanceId: 'res-g',
          componentId: 'passive.resistor.through_hole',
          label: 'R2',
          transform3d: { position: [30.48, 9.5, -5.08], rotation: [0, 0, 0] },
          position2d: { x: 360, y: 165 },
          properties: { resistanceOhms: 220, tolerancePercent: 5, powerRatingWatts: 0.25 },
          locked: false,
        },
        {
          instanceId: 'res-b',
          componentId: 'passive.resistor.through_hole',
          label: 'R3',
          transform3d: { position: [30.48, 9.5, 5.08], rotation: [0, 0, 0] },
          position2d: { x: 360, y: 270 },
          properties: { resistanceOhms: 220, tolerancePercent: 5, powerRatingWatts: 0.25 },
          locked: false,
        },
        {
          instanceId: 'rgb-1',
          componentId: 'actuator.rgb_led.common_cathode',
          label: 'D1',
          transform3d: { position: [63.5, 9.5, -5.08], rotation: [0, 0, 0] },
          position2d: { x: 640, y: 150 },
          properties: { maxCurrentMa: 20 },
          locked: false,
        },
      ],
      connections: [
        {
          connectionId: 'wire-r1',
          from: { instanceId: 'mcu-1', pinId: 'D11' },
          to: { instanceId: 'res-r', pinId: 'A' },
          netName: 'PWM_R',
          color: '#ef4444',
          waypoints3d: [],
          signalType: 'pwm',
        },
        {
          connectionId: 'wire-r2',
          from: { instanceId: 'res-r', pinId: 'B' },
          to: { instanceId: 'rgb-1', pinId: 'R' },
          netName: 'RGB_R',
          color: '#ef4444',
          waypoints3d: [],
          signalType: 'passive',
        },
        {
          connectionId: 'wire-g1',
          from: { instanceId: 'mcu-1', pinId: 'D10' },
          to: { instanceId: 'res-g', pinId: 'A' },
          netName: 'PWM_G',
          color: '#22c55e',
          waypoints3d: [],
          signalType: 'pwm',
        },
        {
          connectionId: 'wire-g2',
          from: { instanceId: 'res-g', pinId: 'B' },
          to: { instanceId: 'rgb-1', pinId: 'G' },
          netName: 'RGB_G',
          color: '#22c55e',
          waypoints3d: [],
          signalType: 'passive',
        },
        {
          connectionId: 'wire-b1',
          from: { instanceId: 'mcu-1', pinId: 'D9' },
          to: { instanceId: 'res-b', pinId: 'A' },
          netName: 'PWM_B',
          color: '#3b82f6',
          waypoints3d: [],
          signalType: 'pwm',
        },
        {
          connectionId: 'wire-b2',
          from: { instanceId: 'res-b', pinId: 'B' },
          to: { instanceId: 'rgb-1', pinId: 'B' },
          netName: 'RGB_B',
          color: '#3b82f6',
          waypoints3d: [],
          signalType: 'passive',
        },
        {
          connectionId: 'wire-gnd',
          from: { instanceId: 'rgb-1', pinId: 'CATHODE' },
          to: { instanceId: 'mcu-1', pinId: 'GND_TOP' },
          netName: 'GND',
          color: '#1e293b',
          waypoints3d: [],
          signalType: 'ground',
        },
      ],
    },
    code: `#include <Arduino.h>

const int PIN_R = 11;
const int PIN_G = 10;
const int PIN_B = 9;

void setColor(uint8_t r, uint8_t g, uint8_t b, const char* name) {
  analogWrite(PIN_R, r);
  analogWrite(PIN_G, g);
  analogWrite(PIN_B, b);
  Serial.println(name);
}

void setup() {
  pinMode(PIN_R, OUTPUT);
  pinMode(PIN_G, OUTPUT);
  pinMode(PIN_B, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  setColor(255, 0, 0, "RGB: RED");
  delay(700);
  setColor(0, 255, 0, "RGB: GREEN");
  delay(700);
  setColor(0, 0, 255, "RGB: BLUE");
  delay(700);
  setColor(0, 255, 255, "RGB: CYAN");
  delay(700);
  setColor(255, 0, 255, "RGB: MAGENTA");
  delay(700);
}
`,
  },
  {
    id: 'arduino-uno-sg90-servo',
    name: 'SG90 Micro Servo Sweep (D9)',
    category: 'Robotics',
    difficulty: 'Intermediate',
    description:
      'Generates 50 Hz servo control pulses (1–2 ms) on D9 to sweep an SG90 micro servo smoothly between 0°, 90°, and 180° with live 3D horn rotation.',
    boardFqbn: 'arduino:avr:uno',
    partsSummary: ['Arduino Uno R3', 'SG90 Micro Servo'],
    recommendedPins: ['Servo VCC -> 5V', 'Servo GND -> GND', 'Servo SIG -> D9'],
    circuit: {
      schemaVersion: '1.0.0',
      units: 'mm',
      components: [
        {
          instanceId: 'mcu-1',
          componentId: 'mcu.arduino.uno_r3',
          label: 'U1',
          transform3d: { position: [-45.72, 0, 0], rotation: [0, 0, 0] },
          position2d: { x: 80, y: 120 },
          properties: {},
          locked: false,
        },
        {
          instanceId: 'servo-1',
          componentId: 'actuators.servo.sg90',
          label: 'M1',
          transform3d: { position: [45.72, 0, 0], rotation: [0, 0, 0] },
          position2d: { x: 460, y: 160 },
          properties: { angleDeg: 90 },
          locked: false,
        },
      ],
      connections: [
        {
          connectionId: 'wire-1',
          from: { instanceId: 'mcu-1', pinId: '5V' },
          to: { instanceId: 'servo-1', pinId: 'VCC' },
          netName: '5V',
          color: '#ef4444',
          waypoints3d: [],
          signalType: 'power',
        },
        {
          connectionId: 'wire-2',
          from: { instanceId: 'mcu-1', pinId: 'GND_1' },
          to: { instanceId: 'servo-1', pinId: 'GND' },
          netName: 'GND',
          color: '#1e293b',
          waypoints3d: [],
          signalType: 'ground',
        },
        {
          connectionId: 'wire-3',
          from: { instanceId: 'mcu-1', pinId: 'D9' },
          to: { instanceId: 'servo-1', pinId: 'SIG' },
          netName: 'SERVO_PWM',
          color: '#f97316',
          waypoints3d: [],
          signalType: 'pwm',
        },
      ],
    },
    code: `#include <Arduino.h>

const int SERVO_PIN = 9;

void pulseServoAngle(int angleDeg, int pulses) {
  int pulseUs = map(angleDeg, 0, 180, 1000, 2000);
  for (int i = 0; i < pulses; i++) {
    digitalWrite(SERVO_PIN, HIGH);
    delayMicroseconds(pulseUs);
    digitalWrite(SERVO_PIN, LOW);
    delayMicroseconds(20000 - pulseUs);
  }
}

void setup() {
  pinMode(SERVO_PIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("SG90 Micro Servo Sweep Ready (SIG: D9)");
}

void loop() {
  Serial.println("Servo -> 0 deg");
  pulseServoAngle(0, 25);
  Serial.println("Servo -> 90 deg");
  pulseServoAngle(90, 25);
  Serial.println("Servo -> 180 deg");
  pulseServoAngle(180, 25);
}
`,
  },
  {
    id: 'arduino-uno-ultrasonic-alarm',
    name: 'HC-SR04 Ultrasonic + Buzzer Alarm',
    category: 'Sensors',
    difficulty: 'Intermediate',
    description:
      'Triggers an HC-SR04 ultrasonic rangefinder on D9/D10, prints measured distance (cm) to Serial, and sounds a Piezo Buzzer on D8 + warning LED when an object is closer than 50 cm.',
    boardFqbn: 'arduino:avr:uno',
    partsSummary: ['Arduino Uno R3', 'HC-SR04 Ultrasonic', 'Piezo Buzzer', '220 Ω Resistor', 'Red LED'],
    recommendedPins: ['HC-SR04 TRIG -> D9', 'HC-SR04 ECHO -> D10', 'Buzzer POS -> D8', 'D13 -> R1 -> LED'],
    circuit: {
      schemaVersion: '1.0.0',
      units: 'mm',
      components: [
        {
          instanceId: 'mcu-1',
          componentId: 'mcu.arduino.uno_r3',
          label: 'U1',
          transform3d: { position: [-55.88, 0, 0], rotation: [0, 0, 0] },
          position2d: { x: 60, y: 120 },
          properties: {},
          locked: false,
        },
        {
          instanceId: 'us-1',
          componentId: 'sensors.ultrasonic.hc_sr04',
          label: 'US1',
          transform3d: { position: [38.1, 0, -25.4], rotation: [0, 0, 0] },
          position2d: { x: 420, y: 60 },
          properties: { distanceCm: 35 },
          locked: false,
        },
        {
          instanceId: 'bz-1',
          componentId: 'actuator.buzzer.piezo',
          label: 'BZ1',
          transform3d: { position: [25.4, 0, 20.32], rotation: [0, 0, 0] },
          position2d: { x: 420, y: 240 },
          properties: { frequencyHz: 0 },
          locked: false,
        },
        {
          instanceId: 'res-1',
          componentId: 'passive.resistor.through_hole',
          label: 'R1',
          transform3d: { position: [63.5, 0, 15.24], rotation: [0, 0, 0] },
          position2d: { x: 420, y: 360 },
          properties: { resistanceOhms: 220, tolerancePercent: 5, powerRatingWatts: 0.25 },
          locked: false,
        },
        {
          instanceId: 'led-1',
          componentId: 'actuator.led.5mm',
          label: 'D1',
          transform3d: { position: [81.28, 0, 15.24], rotation: [0, 0, 0] },
          position2d: { x: 650, y: 360 },
          properties: { color: 'red', forwardVoltage: 2.0, maxCurrentMa: 20 },
          locked: false,
        },
      ],
      connections: [
        {
          connectionId: 'wire-vcc',
          from: { instanceId: 'mcu-1', pinId: '5V' },
          to: { instanceId: 'us-1', pinId: 'VCC' },
          netName: '5V',
          color: '#ef4444',
          waypoints3d: [],
          signalType: 'power',
        },
        {
          connectionId: 'wire-trig',
          from: { instanceId: 'mcu-1', pinId: 'D9' },
          to: { instanceId: 'us-1', pinId: 'TRIG' },
          netName: 'US_TRIG',
          color: '#06b6d4',
          waypoints3d: [],
          signalType: 'digital',
        },
        {
          connectionId: 'wire-echo',
          from: { instanceId: 'mcu-1', pinId: 'D10' },
          to: { instanceId: 'us-1', pinId: 'ECHO' },
          netName: 'US_ECHO',
          color: '#f59e0b',
          waypoints3d: [],
          signalType: 'digital',
        },
        {
          connectionId: 'wire-ugnd',
          from: { instanceId: 'us-1', pinId: 'GND' },
          to: { instanceId: 'mcu-1', pinId: 'GND_1' },
          netName: 'GND',
          color: '#1e293b',
          waypoints3d: [],
          signalType: 'ground',
        },
        {
          connectionId: 'wire-bz1',
          from: { instanceId: 'mcu-1', pinId: 'D8' },
          to: { instanceId: 'bz-1', pinId: 'POS' },
          netName: 'BUZZER',
          color: '#a855f7',
          waypoints3d: [],
          signalType: 'digital',
        },
        {
          connectionId: 'wire-bz2',
          from: { instanceId: 'bz-1', pinId: 'NEG' },
          to: { instanceId: 'mcu-1', pinId: 'GND_2' },
          netName: 'GND',
          color: '#1e293b',
          waypoints3d: [],
          signalType: 'ground',
        },
        {
          connectionId: 'wire-l1',
          from: { instanceId: 'mcu-1', pinId: 'D13' },
          to: { instanceId: 'res-1', pinId: 'A' },
          netName: 'ALARM_LED',
          color: '#ef4444',
          waypoints3d: [],
          signalType: 'digital',
        },
        {
          connectionId: 'wire-l2',
          from: { instanceId: 'res-1', pinId: 'B' },
          to: { instanceId: 'led-1', pinId: 'ANODE' },
          netName: 'LED_A',
          color: '#f97316',
          waypoints3d: [],
          signalType: 'passive',
        },
        {
          connectionId: 'wire-l3',
          from: { instanceId: 'led-1', pinId: 'CATHODE' },
          to: { instanceId: 'mcu-1', pinId: 'GND_TOP' },
          netName: 'GND',
          color: '#1e293b',
          waypoints3d: [],
          signalType: 'ground',
        },
      ],
    },
    code: `#include <Arduino.h>

const int TRIG_PIN = 9;
const int ECHO_PIN = 10;
const int BUZZER_PIN = 8;
const int LED_PIN = 13;

void setup() {
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("HC-SR04 Ultrasonic Proximity Alarm Ready");
}

void loop() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);

  unsigned long duration = pulseIn(ECHO_PIN, HIGH, 30000);
  unsigned long cm = duration / 58;

  Serial.print("Distance: ");
  Serial.print(cm);
  Serial.println(" cm");

  if (cm > 0 && cm < 50) {
    digitalWrite(LED_PIN, HIGH);
    tone(BUZZER_PIN, 1200, 180);
  } else {
    digitalWrite(LED_PIN, LOW);
    noTone(BUZZER_PIN);
  }

  delay(300);
}
`,
  },
];
