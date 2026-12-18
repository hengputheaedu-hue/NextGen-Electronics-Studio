import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export class PathGuardError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'PathGuardError';
    this.code = code;
  }
}

function normalizeForComparison(filePath: string): string {
  const normalized = path.resolve(filePath);
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

function isWithinRoot(canonicalRoot: string, candidateCanonical: string): boolean {
  const rootCmp = normalizeForComparison(canonicalRoot);
  const candidateCmp = normalizeForComparison(candidateCanonical);
  if (candidateCmp === rootCmp) {
    return true;
  }
  const rootWithSep = rootCmp.endsWith(path.sep) ? rootCmp : `${rootCmp}${path.sep}`;
  return candidateCmp.startsWith(rootWithSep);
}

/**
 * Resolves and verifies that the configured workspace root exists and is a directory.
 */
export function canonicalizeWorkspaceRoot(workspaceRoot: string): string {
  if (!workspaceRoot || typeof workspaceRoot !== 'string' || workspaceRoot.trim().length === 0) {
    throw new PathGuardError('INVALID_WORKSPACE', 'Workspace root path must be a non-empty string.');
  }
  if (workspaceRoot.includes('\0')) {
    throw new PathGuardError('INVALID_WORKSPACE', 'Workspace root path must not contain NUL bytes.');
  }

  let canonicalRoot: string;
  try {
    canonicalRoot = fs.realpathSync(workspaceRoot);
  } catch {
    throw new PathGuardError(
      'WORKSPACE_NOT_FOUND',
      `Workspace root does not exist or is inaccessible: "${workspaceRoot}".`
    );
  }

  const stat = fs.statSync(canonicalRoot);
  if (!stat.isDirectory()) {
    throw new PathGuardError(
      'WORKSPACE_NOT_DIRECTORY',
      `Workspace root must be a directory: "${canonicalRoot}".`
    );
  }

  return canonicalRoot;
}

/**
 * Strictly confines a relative path inside `workspaceRoot`.
 * Rejects NUL bytes, UNC paths, absolute paths, Windows drive letters,
 * `..` parent traversal segments, colon-bearing segments (NTFS ADS / drive prefixes),
 * and symlink/junction escapes verified via `fs.realpathSync`.
 */
export function resolveSafeWorkspacePath(workspaceRoot: string, relativePath: string): string {
  const canonicalRoot = canonicalizeWorkspaceRoot(workspaceRoot);

  if (typeof relativePath !== 'string' || relativePath.trim().length === 0) {
    throw new PathGuardError('EMPTY_PATH', 'Path must be a non-empty relative path.');
  }

  if (relativePath.includes('\0')) {
    throw new PathGuardError('INVALID_PATH_NUL', 'Path must not contain NUL bytes.');
  }

  const trimmed = relativePath.trim();

  // Reject UNC paths (\\server\share or //server/share)
  if (trimmed.startsWith('\\\\') || trimmed.startsWith('//')) {
    throw new PathGuardError('UNC_PATH_FORBIDDEN', `UNC paths are forbidden: "${relativePath}".`);
  }

  // Reject Windows drive letters (C:\..., C:foo)
  if (/^[a-zA-Z]:/.test(trimmed)) {
    throw new PathGuardError(
      'DRIVE_PATH_FORBIDDEN',
      `Windows drive-letter paths are forbidden: "${relativePath}".`
    );
  }

  // Reject leading slash / backslash or OS absolute paths
  if (trimmed.startsWith('/') || trimmed.startsWith('\\') || path.isAbsolute(trimmed)) {
    throw new PathGuardError(
      'ABSOLUTE_PATH_FORBIDDEN',
      `Absolute paths are forbidden: "${relativePath}".`
    );
  }

  const rawSegments = trimmed.split(/[/\\]+/);
  const cleanSegments: string[] = [];

  for (const segment of rawSegments) {
    if (segment === '' || segment === '.') {
      continue;
    }
    if (segment === '..') {
      throw new PathGuardError(
        'PATH_TRAVERSAL_FORBIDDEN',
        `Parent directory traversal ("..") is forbidden: "${relativePath}".`
      );
    }
    if (segment.includes(':')) {
      throw new PathGuardError(
        'INVALID_PATH_SEGMENT',
        `Path segment must not contain ":": "${relativePath}".`
      );
    }
    cleanSegments.push(segment);
  }

  if (cleanSegments.length === 0) {
    throw new PathGuardError(
      'EMPTY_PATH',
      `Path must reference a target inside the workspace: "${relativePath}".`
    );
  }

  const candidatePath = path.resolve(canonicalRoot, ...cleanSegments);

  // Lexical confinement check first
  if (!isWithinRoot(canonicalRoot, candidatePath)) {
    throw new PathGuardError(
      'PATH_ESCAPE_FORBIDDEN',
      `Resolved path escapes workspace root: "${relativePath}".`
    );
  }

  // Symlink / junction escape check along every existing path prefix
  let probe = canonicalRoot;
  for (const segment of cleanSegments) {
    probe = path.join(probe, segment);
    let lstat: fs.Stats | null = null;
    try {
      lstat = fs.lstatSync(probe);
    } catch {
      // Does not exist yet; remaining segments will be created inside the verified parent.
      break;
    }

    let resolvedProbe: string;
    try {
      resolvedProbe = fs.realpathSync(probe);
    } catch {
      // Dangling symlink or inaccessible entry
      if (lstat.isSymbolicLink()) {
        throw new PathGuardError(
          'SYMLINK_ESCAPE_FORBIDDEN',
          `Dangling or unresolvable symbolic link is forbidden: "${relativePath}".`
        );
      }
      throw new PathGuardError(
        'PATH_INACCESSIBLE',
        `Path cannot be canonicalized safely: "${relativePath}".`
      );
    }

    if (!isWithinRoot(canonicalRoot, resolvedProbe)) {
      throw new PathGuardError(
        'SYMLINK_ESCAPE_FORBIDDEN',
        `Symbolic link target escapes workspace root: "${relativePath}".`
      );
    }
  }

  // If the full candidate exists, return its canonical realpath; otherwise return the
  // canonical nearest ancestor joined with the remaining non-existent segments.
  try {
    const finalReal = fs.realpathSync(candidatePath);
    if (!isWithinRoot(canonicalRoot, finalReal)) {
      throw new PathGuardError(
        'SYMLINK_ESCAPE_FORBIDDEN',
        `Target path escapes workspace root: "${relativePath}".`
      );
    }
    return finalReal;
  } catch (err) {
    if (err instanceof PathGuardError) {
      throw err;
    }
    return candidatePath;
  }
}

/**
 * Atomically writes UTF-8 content to `targetFilePath` by writing to a sibling
 * temporary file, flushing via `fsyncSync`, and renaming into place.
 */
export function writeFileAtomicUtf8(targetFilePath: string, content: string): void {
  const dir = path.dirname(targetFilePath);
  fs.mkdirSync(dir, { recursive: true });

  const tmpPath = path.join(
    dir,
    `.${path.basename(targetFilePath)}.${process.pid}.${randomUUID()}.tmp`
  );

  let fd: number | null = null;
  try {
    fd = fs.openSync(tmpPath, 'wx', 0o644);
    fs.writeFileSync(fd, content, { encoding: 'utf8' });
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmpPath, targetFilePath);
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close error on cleanup path
      }
    }
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {
      // Ignore temp cleanup error
    }
    throw err;
  }
}

/**
 * Resolves a relative path safely inside `workspaceRoot` and atomically writes UTF-8 text.
 */
export function writeSafeWorkspaceFileUtf8(
  workspaceRoot: string,
  relativePath: string,
  content: string
): string {
  const safePath = resolveSafeWorkspacePath(workspaceRoot, relativePath);
  writeFileAtomicUtf8(safePath, content);
  return safePath;
}
