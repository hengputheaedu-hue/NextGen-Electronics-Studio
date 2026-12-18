export interface FirmwareTemplate {
  id: string;
  name: string;
  description: string;
  boardFqbn: string;
  recommendedPins: readonly string[];
  code: string;
}

export const FIRMWARE_TEMPLATES: readonly FirmwareTemplate[] = [
  {
    id: 'arduino-uno-led-blink-serial',
    name: 'LED Blink + Serial (Pin 13)',
    description:
      'Canonical Arduino Uno sketch toggling an LED on digital pin D13 every second while streaming state over 9600-baud UART Serial.',
    boardFqbn: 'arduino:avr:uno',
    recommendedPins: ['D13 -> 220Ω -> LED Anode', 'LED Cathode -> GND'],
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
    description:
      'Reads a tactile push button on D2 using internal INPUT_PULLUP to control an LED on D13 and report transitions over Serial.',
    boardFqbn: 'arduino:avr:uno',
    recommendedPins: [
      'D2 -> Push Button -> GND',
      'D13 -> 220Ω -> LED Anode -> GND',
    ],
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
    description:
      'Samples a 10kΩ potentiometer wiper on analog channel A0 every 250ms and prints both raw 10-bit ADC counts and calculated voltage.',
    boardFqbn: 'arduino:avr:uno',
    recommendedPins: [
      'Potentiometer VCC -> 5V',
      'Potentiometer Wiper -> A0',
      'Potentiometer GND -> GND',
    ],
    code: `#include <Arduino.h>

const int POT_PIN = A0;

void setup() {
  pinMode(POT_PIN, INPUT);
  Serial.begin(9600);
  Serial.println("Potentiometer Analog Read Ready (Wiper: A0)");
}

void loop() {
  int rawAdc = analogRead(POT_PIN);
  float voltage = (rawAdc * 5.0f) / 1023.0f;

  Serial.print("ADC=");
  Serial.print(rawAdc);
  Serial.print(" | Voltage=");
  Serial.print(voltage, 2);
  Serial.println("V");

  delay(250);
}
`,
  },
];
