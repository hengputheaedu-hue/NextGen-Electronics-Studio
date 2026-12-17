# ADR-0003: Simulation Engine Strategy & Licensing Boundaries

- **Status:** Accepted
- **Date:** 2026-12-18

## Context
The MVP requires genuine compiled Arduino Uno (ATmega328P) firmware execution offline on Windows with permissive commercial-friendly licensing, while supporting future expansion to ESP32, ARM Cortex-M (STM32, RP2040), and analog SPICE circuits. We evaluated `avr8js`, `simavr`, `Renode`, `QEMU` (upstream AVR + Espressif ESP32 fork), `ngspice`, and `Wokwi`.

## Decision
Implement an adapter-based simulation framework (`SimulationEngineAdapter`) running all simulation engines **out-of-process** via Rust-supervised child processes:
1. **MVP Primary AVR8 Engine — `avr8js` (MIT License):** Run real compiled ATmega328P `.hex` firmware inside an isolated Node.js worker process (`simulation/workers/avr8-worker`) communicating over NDJSON stdio. Covers CPU, GPIO PORTB/C/D, Timers 0/1/2, PWM, USART0 serial, 10-bit ADC, and PCINT 100% offline with zero native C/Linux build dependencies.
2. **Phase 6 ARM/RISC-V Engine — Renode (MIT License):** External adapter for STM32 and Raspberry Pi Pico (RP2040).
3. **Phase 6 ESP32 Engine — Espressif QEMU (GPLv2 core / Apache-2.0 models):** Invoked strictly as an external standalone process (aggregation boundary, never linked) to prevent GPL contamination of NEXTGEN's codebase.
4. **Phase 6 Analog Engine — ngspice (Modified BSD License):** External worker adapter for analog RC/RLC/transistor circuits.
5. **Wokwi Platform — Rejected for Core Engine:** Requires paid commercial Pro subscription and periodic online verification; incompatible with offline-first commercial/open distribution goals (though Wokwi's open-source MIT `avr8js` library is adopted directly).
6. **Visual Simulation Mode:** Kept strictly separated and visibly badged so visual-only animations are never mistaken for firmware execution.

## Consequences
- **Positive:** Genuine cycle-accurate Arduino Uno simulation on Windows out of the box with MIT licensing, clean path to ESP32/STM32/analog in Phase 6, and strict copyleft isolation.
- **Negative:** Peripheral models (LED, button, potentiometer, sensors) must be authored cleanly in `simulation/models/` and bound to `avr8js` pin/port/ADC hooks.
