import { DEFAULT_SETTINGS, type SettingsState } from './mmc-ui';
import { loadSavedQuality } from '../core/Quality';
export function defaults(): SettingsState {
  const memory=(navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return { ...DEFAULT_SETTINGS, quality: memory!==undefined && memory<=4?'low':'medium', showFps: false, reduceMotion: matchMedia('(prefers-reduced-motion: reduce)').matches };
}
export function loadPreferences(): SettingsState {
  const result: SettingsState = { ...defaults(), quality: loadSavedQuality() };
  try {
    const saved: unknown = JSON.parse(localStorage.getItem('mmc.preferences') ?? '{}');
    if (!saved || typeof saved !== 'object') return result;
    const enums: Record<string, readonly string[]> = { minimapSize: ['small','medium','large'], quality: ['low','medium','high'], fps: ['30','60','max'], textSize: ['100','125','150'], textSpeed: ['slow','normal','fast'] };
    for (const [key, value] of Object.entries(saved)) {
      if (!(key in result) || key === 'fullscreen') continue;
      if (enums[key] ? typeof value === 'string' && enums[key].includes(value) : typeof value === typeof result[key] && (typeof value !== 'number' || Number.isFinite(value) && value >= 0 && value <= 100)) result[key] = value;
    }
  } catch { /* preferences are optional */ }
  return result;
}
export function savePreferences(state: SettingsState): void {
  try { const { fullscreen: _fullscreen, ...safe } = state; localStorage.setItem('mmc.preferences', JSON.stringify(safe)); localStorage.setItem('mmc.quality', state.quality); } catch { /* storage unavailable */ }
}
