import { check, type Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { isTauriRuntime } from './studioApi';

export interface AvailableUpdateInfo {
  version: string;
  currentVersion: string;
  date?: string;
  body?: string;
}

export interface UpdateDownloadProgress {
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number | null;
}

let cachedPendingUpdate: Update | null = null;

export const updaterService = {
  async checkForUpdate(): Promise<AvailableUpdateInfo | null> {
    if (!isTauriRuntime()) {
      throw new Error(
        'In-app updates are only available inside the installed Windows desktop application.'
      );
    }

    const update = await check();
    if (!update) {
      cachedPendingUpdate = null;
      return null;
    }

    cachedPendingUpdate = update;
    return {
      version: update.version,
      currentVersion: update.currentVersion,
      date: update.date,
      body: update.body,
    };
  },

  async installPendingUpdateAndRestart(
    onProgress?: (progress: UpdateDownloadProgress) => void
  ): Promise<void> {
    if (!isTauriRuntime()) {
      throw new Error('Cannot install update outside Tauri desktop runtime.');
    }

    const update = cachedPendingUpdate ?? (await check());
    if (!update) {
      throw new Error('No pending update is available to install.');
    }

    let downloadedBytes = 0;
    let totalBytes: number | null = null;

    await update.downloadAndInstall((event) => {
      if (event.event === 'Started') {
        totalBytes = event.data.contentLength ?? null;
        downloadedBytes = 0;
        onProgress?.({
          downloadedBytes,
          totalBytes,
          percent: totalBytes ? 0 : null,
        });
      } else if (event.event === 'Progress') {
        downloadedBytes += event.data.chunkLength;
        const percent =
          totalBytes && totalBytes > 0
            ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100))
            : null;
        onProgress?.({ downloadedBytes, totalBytes, percent });
      } else if (event.event === 'Finished') {
        onProgress?.({
          downloadedBytes: totalBytes ?? downloadedBytes,
          totalBytes,
          percent: 100,
        });
      }
    });

    cachedPendingUpdate = null;
    await relaunch();
  },
};
