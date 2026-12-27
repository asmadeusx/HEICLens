import type { Page } from '@playwright/test';

export const MOCK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800" viewBox="0 0 1280 800">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#8b5cf6"/>
      <stop offset="0.5" stop-color="#22d3ee"/>
      <stop offset="1" stop-color="#f472b6"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="800" fill="url(#g)"/>
  <circle cx="960" cy="180" r="120" fill="#ffffff" opacity="0.25"/>
  <path d="M0 620 L320 380 L620 560 L900 320 L1280 600 L1280 800 L0 800Z" fill="#0b1024" opacity="0.55"/>
  <text x="64" y="120" font-family="Segoe UI, sans-serif" font-size="56" fill="#ffffff" opacity="0.9">HEICLens</text>
</svg>`;

export async function mockImages(page: Page): Promise<void> {
  await page.route('**/__img/**', route => {
    const url = route.request().url();
    if (url.includes('broken')) {
      return route.fulfill({ status: 404, body: 'not found' });
    }
    return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: MOCK_SVG });
  });
}

export interface MockOptions {
  openDialogPath?: string;
  frames?: Record<string, number>;
  live?: Record<string, string>;
}

export async function installMock(page: Page, opts: MockOptions = {}): Promise<void> {
  await page.addInitScript((options: MockOptions) => {
    const photosDir = 'C:\\photos';
    const files = [
      `${photosDir}\\a.heic`,
      `${photosDir}\\b.webp`,
      `${photosDir}\\c.avif`,
    ];
    const dirs = new Set<string>([photosDir]);
    const calls: { method: string; args: unknown[] }[] = [];
    const listeners: Record<string, ((...a: unknown[]) => void)[]> = {};
    const settings: Record<string, string> = {
      'jpeg.quality': '80',
      'cache.max_mb': '100',
      'cache.purge_on_exit': '1',
      'log.enabled': '0',
      'slideshow.sec': '3',
    };
    const state = {
      calls,
      listeners,
      files,
      dirs,
      settings,
      clipboard: '',
      openDialogPath: options.openDialogPath ?? `${photosDir}\\a.heic`,
      frames: options.frames ?? {},
      live: options.live ?? {},
      deleteFile(path: string) {
        const i = files.findIndex(f => f.toLowerCase() === path.toLowerCase());
        if (i >= 0) files.splice(i, 1);
      },
      addFile(path: string) {
        if (!files.some(f => f.toLowerCase() === path.toLowerCase())) files.push(path);
        files.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
      },
      emit(name: string, ...args: unknown[]) {
        for (const cb of listeners[name] ?? []) cb(...args);
      },
    };
    (window as unknown as { __mock: typeof state }).__mock = state;

    const base = (p: string) => {
      const i = Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/'));
      return i >= 0 ? p.slice(i + 1) : p;
    };
    const dirOf = (p: string) => {
      const i = Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/'));
      return i >= 0 ? p.slice(0, i) : '';
    };
    const listDir = (p: string) => {
      const d = dirs.has(p) ? p : dirOf(p);
      return files.filter(f => dirOf(f).toLowerCase() === d.toLowerCase());
    };
    const call = (method: string, args: unknown[], result?: unknown) => {
      calls.push({ method, args });
      return Promise.resolve(result);
    };
    const App = {
      CheckUpdate: () => call('CheckUpdate', [], { hasUpdate: false, latest: '', downloadUrl: '', notes: '' }),
      CopyPath: (p: string) => { state.clipboard = p; return call('CopyPath', [p]); },
      CopyText: (t: string) => { state.clipboard = t; return call('CopyText', [t]); },
      DeleteFile: (p: string) => { state.deleteFile(p); return call('DeleteFile', [p]); },
      ExportDiagnostics: () => call('ExportDiagnostics', [], 'C:\\photos\\HEICLens-diagnostics.txt'),
      FindLiveVideo: (p: string) => call('FindLiveVideo', [p], state.live[p] ?? ''),
      GetExif: (p: string) => call('GetExif', [p], {
        Geometry: '1280x800',
        Make: 'Apple',
        Model: 'iPhone 15 Pro',
        Software: '17.5',
        DateTimeOriginal: '2026:12:27 15:04:05',
        Orientation: '6',
        FNumber: '28/10',
        ExposureTime: '1/125',
        ISOSpeedRatings: '100',
        FocalLength: '52/10',
        ColorSpace: '1',
        ...(p.endsWith('a.heic') ? {} : {}),
      }),
      GetFileStamp: (p: string) => call('GetFileStamp', [p], `stamp-${base(p)}`),
      GetFrameCount: (p: string) => call('GetFrameCount', [p], state.frames[p] ?? 1),
      GetImage: (p: string, frame: number, rot: number) => call('GetImage', [p, frame, rot], `/__img/full-${base(p)}?f=${frame}&r=${rot}`),
      GetImagePrefetch: (p: string) => call('GetImagePrefetch', [p], `/__img/full-${base(p)}`),
      GetPreview: (p: string, frame: number, rot: number) => call('GetPreview', [p, frame, rot], `/__img/${base(p)}?f=${frame}&r=${rot}`),
      GetPreviewPrefetch: (p: string) => call('GetPreviewPrefetch', [p], `/__img/${base(p)}`),
      GetThumb: (p: string) => call('GetThumb', [p], `/__img/thumb-${base(p)}`),
      GetVersion: () => call('GetVersion', [], { version: '1.3.1', commit: 'abc1234', date: '2026-12-27' }),
      Health: () => call('Health', [], []),
      IsDir: (p: string) => call('IsDir', [p], dirs.has(p)),
      ListDir: (p: string) => call('ListDir', [p], listDir(p)),
      OpenFileDialog: () => call('OpenFileDialog', [], state.openDialogPath),
      OpenHEIC: (p: string) => {
        const items = listDir(p);
        const idx = items.findIndex(f => f.toLowerCase() === p.toLowerCase());
        return call('OpenHEIC', [p], {
          name: base(p),
          prev: idx >= 0 ? items[(idx - 1 + items.length) % items.length] : '',
          next: idx >= 0 ? items[(idx + 1) % items.length] : '',
          index: idx,
          total: items.length,
        });
      },
      OpenInExplorer: (p: string) => call('OpenInExplorer', [p]),
      OpenWithSystem: (p: string) => call('OpenWithSystem', [p]),
      SaveJPG: (p: string, frame: number, rot: number) => call('SaveJPG', [p, frame, rot], 'C:\\photos\\out.jpg'),
      SetSettingValue: (k: string, v: string) => { settings[k] = v; return call('SetSettingValue', [k, v]); },
      Settings: () => call('Settings', [], { ...settings }),
      TakeOpenPath: () => call('TakeOpenPath', [], ''),
      WatchFolder: (p: string) => call('WatchFolder', [p]),
    };
    (window as unknown as { go: unknown }).go = { main: { App } };
    (window as unknown as { runtime: unknown }).runtime = {
      EventsOnMultiple: (name: string, cb: (...a: unknown[]) => void) => {
        (listeners[name] ??= []).push(cb);
        return () => {
          listeners[name] = (listeners[name] ?? []).filter(f => f !== cb);
        };
      },
      EventsOff: (name: string) => { listeners[name] = []; },
      EventsOffAll: () => { for (const k of Object.keys(listeners)) delete listeners[k]; },
      EventsEmit: (name: string, ...args: unknown[]) => state.emit(name, ...args),
      OnFileDrop: () => {},
      OnFileDropOff: () => {},
      ClipboardSetText: (t: string) => { state.clipboard = t; return Promise.resolve(true); },
      ClipboardGetText: () => Promise.resolve(state.clipboard),
    };
  }, opts);
}

export function callsOf(page: Page, method: string): Promise<unknown[][]> {
  return page.evaluate((m: string) => {
    const mock = (window as unknown as { __mock: { calls: { method: string; args: unknown[] }[] } }).__mock;
    return mock.calls.filter(c => c.method === m).map(c => c.args);
  }, method);
}
