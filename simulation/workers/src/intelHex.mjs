/**
 * Intel HEX parser for ATmega328P (32 KB / 16,384 16-bit program words).
 *
 * Supports record types:
 *  - 00: Data
 *  - 01: End Of File (EOF)
 *  - 02: Extended Segment Address (address offset = segment << 4)
 *  - 04: Extended Linear Address (address offset = upper16 << 16)
 *  - 03 / 05: Start Segment / Linear Address (parsed & validated, ignored for flash load)
 */

export const ATMEGA328P_FLASH_WORDS = 0x4000; // 16,384 words = 32,768 bytes

const HEX_RE = /^[0-9a-fA-F]+$/;

/**
 * Parses an Intel HEX string and loads little-endian 16-bit AVR program words
 * into `targetUint16Array`.
 *
 * @param {string} hexText
 * @param {Uint16Array} [targetUint16Array]
 * @returns {{
 *   flash: Uint16Array,
 *   bytesWritten: number,
 *   wordsWritten: number,
 *   highestByteAddress: number,
 *   eofReached: boolean
 * }}
 */
export function parseIntelHex(hexText, targetUint16Array) {
  if (typeof hexText !== 'string') {
    throw new Error('Intel HEX input must be a string.');
  }

  const flash = targetUint16Array ?? new Uint16Array(ATMEGA328P_FLASH_WORDS);
  if (!(flash instanceof Uint16Array)) {
    throw new Error('targetUint16Array must be an instance of Uint16Array.');
  }

  const maxFlashBytes = flash.length * 2;
  const lines = hexText.split(/\r?\n/);

  let baseAddress = 0;
  let bytesWritten = 0;
  let highestByteAddress = -1;
  let eofReached = false;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const rawLine = lines[lineIdx].trim();
    if (rawLine.length === 0) {
      continue;
    }

    const lineNumber = lineIdx + 1;
    if (!rawLine.startsWith(':')) {
      throw new Error(`Invalid Intel HEX record on line ${lineNumber}: missing leading ':'.`);
    }

    const hexBody = rawLine.slice(1);
    if (hexBody.length < 10 || hexBody.length % 2 !== 0 || !HEX_RE.test(hexBody)) {
      throw new Error(`Malformed Intel HEX record on line ${lineNumber}.`);
    }

    const byteCount = parseInt(hexBody.slice(0, 2), 16);
    const expectedHexLen = (byteCount + 5) * 2;
    if (hexBody.length !== expectedHexLen) {
      throw new Error(
        `Invalid Intel HEX length on line ${lineNumber}: expected ${expectedHexLen} hex chars, got ${hexBody.length}.`
      );
    }

    // Validate 8-bit two's complement checksum over all bytes in record
    let checksumSum = 0;
    for (let i = 0; i < hexBody.length; i += 2) {
      checksumSum = (checksumSum + parseInt(hexBody.slice(i, i + 2), 16)) & 0xff;
    }
    if (checksumSum !== 0) {
      throw new Error(`Intel HEX checksum mismatch on line ${lineNumber}.`);
    }

    const address = parseInt(hexBody.slice(2, 6), 16);
    const recordType = parseInt(hexBody.slice(6, 8), 16);

    switch (recordType) {
      case 0x00: {
        // Data record
        for (let i = 0; i < byteCount; i++) {
          const byteVal = parseInt(hexBody.slice(8 + i * 2, 10 + i * 2), 16);
          const absByteAddr = baseAddress + address + i;

          if (absByteAddr < 0 || absByteAddr >= maxFlashBytes) {
            throw new Error(
              `Intel HEX address 0x${absByteAddr.toString(16)} on line ${lineNumber} exceeds target flash size (${maxFlashBytes} bytes).`
            );
          }

          const wordIndex = absByteAddr >> 1;
          if ((absByteAddr & 1) === 0) {
            // Low byte of 16-bit little-endian AVR instruction word
            flash[wordIndex] = (flash[wordIndex] & 0xff00) | byteVal;
          } else {
            // High byte of 16-bit little-endian AVR instruction word
            flash[wordIndex] = (flash[wordIndex] & 0x00ff) | (byteVal << 8);
          }

          bytesWritten++;
          if (absByteAddr > highestByteAddress) {
            highestByteAddress = absByteAddr;
          }
        }
        break;
      }

      case 0x01: {
        // End Of File record
        eofReached = true;
        return {
          flash,
          bytesWritten,
          wordsWritten: Math.ceil(bytesWritten / 2),
          highestByteAddress,
          eofReached,
        };
      }

      case 0x02: {
        // Extended Segment Address record (segment * 16)
        if (byteCount !== 2) {
          throw new Error(
            `Invalid Extended Segment Address record on line ${lineNumber}: expected 2 data bytes, got ${byteCount}.`
          );
        }
        const segment = parseInt(hexBody.slice(8, 12), 16);
        baseAddress = segment << 4;
        break;
      }

      case 0x04: {
        // Extended Linear Address record (upper 16 bits << 16)
        if (byteCount !== 2) {
          throw new Error(
            `Invalid Extended Linear Address record on line ${lineNumber}: expected 2 data bytes, got ${byteCount}.`
          );
        }
        const upper16 = parseInt(hexBody.slice(8, 12), 16);
        baseAddress = (upper16 << 16) >>> 0;
        break;
      }

      case 0x03:
      case 0x05: {
        // Start Segment / Linear Address metadata (valid Intel HEX, not flash data)
        break;
      }

      default:
        throw new Error(
          `Unsupported Intel HEX record type 0x${recordType.toString(16).padStart(2, '0')} on line ${lineNumber}.`
        );
    }
  }

  return {
    flash,
    bytesWritten,
    wordsWritten: Math.ceil(bytesWritten / 2),
    highestByteAddress,
    eofReached,
  };
}
