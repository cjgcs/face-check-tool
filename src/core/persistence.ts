import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import {
  applyPersistedAppState,
  exportPersistedAppState,
  subscribeRuleStorageChange,
  type PersistedAppState,
} from './ruleStorage';

export type StorageBackendKind = 'desktop-file' | 'android-file' | 'browser-local';
export type StorageSyncStatus = 'loading' | 'saved' | 'saving' | 'error';

export interface StorageStatusInfo {
  backend: StorageBackendKind;
  storageMode?: string;
  locationLabel: string;
  syncStatus: StorageSyncStatus;
  lastSavedAt?: string;
  errorMessage?: string;
}

const ANDROID_DATA_FILE = 'face-check-data.json';
const DESKTOP_STORAGE_ENDPOINT = './api/storage';

let currentStatus: StorageStatusInfo = {
  backend: 'browser-local',
  locationLabel: '浏览器本地存储',
  syncStatus: 'loading',
};

let initialized = false;
let unsubRuleStorage: (() => void) | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let fetchImpl: typeof fetch | null = null;

const statusListeners = new Set<(status: StorageStatusInfo) => void>();

function formatClockNow(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function updateStatus(patch: Partial<StorageStatusInfo>): void {
  currentStatus = { ...currentStatus, ...patch };
  statusListeners.forEach((cb) => {
    try {
      cb(currentStatus);
    } catch {
      // ignore
    }
  });
}

export function getStorageStatus(): StorageStatusInfo {
  return currentStatus;
}

export function subscribeStorageStatus(listener: (status: StorageStatusInfo) => void): () => void {
  statusListeners.add(listener);
  listener(currentStatus);
  return () => {
    statusListeners.delete(listener);
  };
}

function getFetchFn(): typeof fetch | null {
  if (fetchImpl) return fetchImpl;
  if (typeof fetch === 'function') return fetch;
  return null;
}

interface DesktopGetResponse {
  ok?: boolean;
  storageMode?: string;
  dataPath?: string;
  exists?: boolean;
  data?: unknown;
  error?: string;
}

interface DesktopSaveResponse {
  ok?: boolean;
  storageMode?: string;
  dataPath?: string;
  savedAt?: string;
  error?: string;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit,
  timeoutMs = 4000,
): Promise<{ ok: boolean; status: number; json: T | null }> {
  const fn = getFetchFn();
  if (!fn) return { ok: false, status: 0, json: null };

  const hasAbort = typeof AbortController !== 'undefined';
  const controller = hasAbort ? new AbortController() : null;
  const timer = setTimeout(() => {
    if (controller) controller.abort();
  }, timeoutMs);

  try {
    const res = await fn(url, {
      ...init,
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    });
    const ct = (res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-type') : '') || '';
    if (!ct.toLowerCase().includes('application/json')) {
      return { ok: false, status: res.status, json: null };
    }
    const json = (await res.json()) as T;
    return { ok: res.ok, status: res.status, json };
  } catch {
    return { ok: false, status: 0, json: null };
  } finally {
    clearTimeout(timer);
  }
}

export async function persistStateNow(): Promise<boolean> {
  const snapshot = exportPersistedAppState();
  const payloadText = JSON.stringify(snapshot, null, 2);

  if (currentStatus.backend === 'desktop-file') {
    updateStatus({ syncStatus: 'saving', errorMessage: undefined });
    const res = await fetchJsonWithTimeout<DesktopSaveResponse>(
      DESKTOP_STORAGE_ENDPOINT,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: payloadText,
      },
      5000,
    );
    if (res.ok && res.json && res.json.ok) {
      updateStatus({
        syncStatus: 'saved',
        storageMode: res.json.storageMode || currentStatus.storageMode,
        locationLabel: res.json.dataPath || currentStatus.locationLabel,
        lastSavedAt: res.json.savedAt ? res.json.savedAt.slice(11) : formatClockNow(),
        errorMessage: undefined,
      });
      return true;
    }
    updateStatus({
      syncStatus: 'error',
      errorMessage: res.json?.error || '写入本地规则文件失败，当前已暂存浏览器缓存',
    });
    return false;
  }

  if (currentStatus.backend === 'android-file') {
    updateStatus({ syncStatus: 'saving', errorMessage: undefined });
    try {
      await Filesystem.writeFile({
        path: ANDROID_DATA_FILE,
        data: payloadText,
        directory: Directory.Data,
        encoding: Encoding.UTF8,
        recursive: true,
      });
      updateStatus({
        syncStatus: 'saved',
        lastSavedAt: formatClockNow(),
        errorMessage: undefined,
      });
      return true;
    } catch (err) {
      updateStatus({
        syncStatus: 'error',
        errorMessage: `写入手机持久文件失败：${err instanceof Error ? err.message : String(err)}`,
      });
      return false;
    }
  }

  // 浏览器本地存储模式已在 ruleStorage 同步写入 localStorage
  updateStatus({
    syncStatus: 'saved',
    lastSavedAt: formatClockNow(),
    errorMessage: undefined,
  });
  return true;
}

export function schedulePersistState(delayMs = 150): void {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
  }
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void persistStateNow();
  }, delayMs);
}

/**
 * 启动时自动探测运行环境并加载持久化数据：
 * 1. Android 10+ 原生 App：读写 Directory.Data/face-check-data.json（卸载前永久保留）
 * 2. Windows 桌面绿色版 (.exe)：读写同级目录 face-check-data.json（只读时降级 %APPDATA%）
 * 3. 在线/纯静态浏览器：使用浏览器 localStorage
 */
export async function hydratePersistentState(options?: {
  fetchOverride?: typeof fetch;
}): Promise<{ state: PersistedAppState; status: StorageStatusInfo }> {
  if (options?.fetchOverride) {
    fetchImpl = options.fetchOverride;
  }

  if (!initialized) {
    initialized = true;
    unsubRuleStorage = subscribeRuleStorageChange(() => {
      schedulePersistState(150);
    });
  }

  // 1. Android Capacitor 原生模式
  if (Capacitor.isNativePlatform()) {
    updateStatus({
      backend: 'android-file',
      storageMode: 'android-app-data',
      locationLabel: `手机应用私有目录 / ${ANDROID_DATA_FILE}`,
      syncStatus: 'loading',
      errorMessage: undefined,
    });
    try {
      const readRes = await Filesystem.readFile({
        path: ANDROID_DATA_FILE,
        directory: Directory.Data,
        encoding: Encoding.UTF8,
      });
      const text = typeof readRes.data === 'string' ? readRes.data : '';
      if (text.trim()) {
        const parsed = JSON.parse(text);
        const state = applyPersistedAppState(parsed);
        updateStatus({ syncStatus: 'saved', lastSavedAt: formatClockNow() });
        return { state, status: currentStatus };
      }
    } catch {
      // 文件尚未创建，首次使用或从旧版升级，写入当前状态
    }
    await persistStateNow();
    return { state: exportPersistedAppState(), status: currentStatus };
  }

  // 2. 尝试连接 Windows 桌面绿色版 Go 本地持久化接口
  const desktopRes = await fetchJsonWithTimeout<DesktopGetResponse>(
    DESKTOP_STORAGE_ENDPOINT,
    { method: 'GET' },
    2500,
  );

  if (desktopRes.ok && desktopRes.json && desktopRes.json.ok) {
    const dataPath = desktopRes.json.dataPath || 'face-check-data.json';
    const storageMode = desktopRes.json.storageMode || 'exe-dir';
    updateStatus({
      backend: 'desktop-file',
      storageMode,
      locationLabel: dataPath,
      syncStatus: 'loading',
      errorMessage: undefined,
    });

    if (desktopRes.json.exists && desktopRes.json.data) {
      const state = applyPersistedAppState(desktopRes.json.data);
      updateStatus({ syncStatus: 'saved', lastSavedAt: formatClockNow() });
      return { state, status: currentStatus };
    }

    // 本地文件尚不存在：将当前初始规则（或旧 localStorage 规则）自动落盘创建文件
    await persistStateNow();
    return { state: exportPersistedAppState(), status: currentStatus };
  }

  // 3. 回退普通浏览器本地存储（如 GitHub Pages）
  updateStatus({
    backend: 'browser-local',
    storageMode: 'localStorage',
    locationLabel: '浏览器本地存储',
    syncStatus: 'saved',
    lastSavedAt: formatClockNow(),
    errorMessage: undefined,
  });
  return { state: exportPersistedAppState(), status: currentStatus };
}

export function __resetPersistenceForTest(): void {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (unsubRuleStorage) {
    unsubRuleStorage();
    unsubRuleStorage = null;
  }
  initialized = false;
  fetchImpl = null;
  statusListeners.clear();
  currentStatus = {
    backend: 'browser-local',
    locationLabel: '浏览器本地存储',
    syncStatus: 'loading',
  };
}
