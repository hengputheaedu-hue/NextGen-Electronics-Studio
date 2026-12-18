import { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import jsonWorker from 'monaco-editor/language/json/json.worker.js?worker';

interface MonacoEnvironmentGlobal {
  MonacoEnvironment?: {
    getWorker: (_moduleId: unknown, label: string) => Worker;
  };
}

let isInitialized = false;

/**
 * Configures Monaco Editor to run 100% offline using bundled Vite Web Workers
 * and the locally installed `monaco-editor` package (zero CDN requests).
 * Safe to invoke multiple times.
 */
export function initOfflineMonaco(): typeof monaco {
  if (isInitialized) {
    return monaco;
  }

  const globalScope = globalThis as unknown as MonacoEnvironmentGlobal;
  globalScope.MonacoEnvironment = {
    getWorker(_moduleId: unknown, label: string): Worker {
      if (label === 'json') {
        return new jsonWorker();
      }
      return new editorWorker();
    },
  };

  loader.config({ monaco });
  isInitialized = true;
  return monaco;
}

// Configure eagerly so any consumer importing this module is guaranteed offline setup
// before `@monaco-editor/react` attempts to resolve a loader.
initOfflineMonaco();

export { monaco };
