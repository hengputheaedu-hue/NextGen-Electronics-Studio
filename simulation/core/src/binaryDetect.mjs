/**
 * Safe, shell-free external binary detection utility for out-of-process simulation engines.
 *
 * Strictly enforces GEMINI.md process isolation rules:
 * - Never invokes `cmd.exe /c` or shell interpolation.
 * - Verifies executable files directly on PATH or explicit user-configured paths.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Checks whether `filePath` is an existing regular file (not a directory).
 *
 * @param {string} filePath
 * @returns {boolean}
 */
function isRegularFile(filePath) {
  try {
    return fs.existsSync(filePath) && fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

/**
 * Probes an executable's version string safely without shell interpolation.
 *
 * @param {string} executablePath
 * @param {string[]} [versionArgs]
 * @returns {string | null}
 */
function probeBinaryVersion(executablePath, versionArgs = ['--version']) {
  try {
    const output = execFileSync(executablePath, versionArgs, {
      timeout: 2000,
      windowsHide: true,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const firstLine = String(output ?? '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 0);
    return firstLine ?? null;
  } catch {
    return null;
  }
}

/**
 * Honestly detects whether an external simulator binary exists on the host machine.
 *
 * @param {string} binaryName Base executable name (e.g. 'renode', 'qemu-system-xtensa', 'ngspice')
 * @param {{
 *   binaryPath?: string | null,
 *   searchPaths?: string[] | null,
 *   versionArgs?: string[],
 *   probeVersion?: boolean,
 *   platform?: NodeJS.Platform,
 * }} [options]
 * @returns {{
 *   available: boolean,
 *   binaryName: string,
 *   path: string | null,
 *   version: string | null,
 *   reason: string,
 * }}
 */
export function detectExternalBinary(binaryName, options = {}) {
  const platform = options.platform ?? process.platform;
  const shouldProbeVersion = options.probeVersion !== false;
  const versionArgs = Array.isArray(options.versionArgs) ? options.versionArgs : ['--version'];

  // 1. Explicit binaryPath override (must be a real existing file)
  if (typeof options.binaryPath === 'string' && options.binaryPath.trim().length > 0) {
    const resolved = path.resolve(options.binaryPath.trim());
    if (isRegularFile(resolved)) {
      return {
        available: true,
        binaryName,
        path: resolved,
        version: shouldProbeVersion ? probeBinaryVersion(resolved, versionArgs) : null,
        reason: `Located configured executable at ${resolved}.`,
      };
    }
    return {
      available: false,
      binaryName,
      path: null,
      version: null,
      reason: `Configured executable not found at ${resolved}.`,
    };
  }

  // 2. Scan searchPaths (or host PATH) directly without spawning a shell
  const dirs = Array.isArray(options.searchPaths)
    ? options.searchPaths
    : String(process.env.PATH ?? '')
        .split(path.delimiter)
        .filter((d) => d.trim().length > 0);

  const candidateNames =
    platform === 'win32'
      ? binaryName.toLowerCase().endsWith('.exe')
        ? [binaryName]
        : [`${binaryName}.exe`, binaryName]
      : [binaryName];

  for (const dir of dirs) {
    for (const candidate of candidateNames) {
      const fullPath = path.join(dir, candidate);
      if (isRegularFile(fullPath)) {
        return {
          available: true,
          binaryName,
          path: fullPath,
          version: shouldProbeVersion ? probeBinaryVersion(fullPath, versionArgs) : null,
          reason: `Located ${candidate} on PATH at ${fullPath}.`,
        };
      }
    }
  }

  return {
    available: false,
    binaryName,
    path: null,
    version: null,
    reason: `External binary '${binaryName}' was not found on PATH.`,
  };
}

/**
 * Validates that a CLI argument string contains no NUL bytes or control newlines.
 *
 * @param {string} value
 * @param {string} fieldName
 * @returns {string}
 */
export function sanitizeArgString(value, fieldName = 'argument') {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Invalid ${fieldName}: expected non-empty string.`);
  }
  if (/[\0\r\n]/.test(value)) {
    throw new Error(`Unsafe ${fieldName}: control characters are not allowed.`);
  }
  return value.trim();
}

/**
 * Builds a structured EXTERNAL_BINARY_MISSING error when an out-of-process
 * simulator executable is absent on the host.
 *
 * @param {string} engineId
 * @param {string} binaryName
 * @param {string} installHint
 * @returns {Error & { code: 'EXTERNAL_BINARY_MISSING', engineId: string, binaryName: string }}
 */
export function createExternalBinaryMissingError(engineId, binaryName, installHint) {
  const err = new Error(
    `EXTERNAL_BINARY_MISSING: Cannot start '${engineId}' simulation because external binary '${binaryName}' is not installed or not on PATH. ${installHint}`
  );
  err.code = 'EXTERNAL_BINARY_MISSING';
  err.engineId = engineId;
  err.binaryName = binaryName;
  return err;
}
