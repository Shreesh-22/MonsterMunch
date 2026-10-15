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
    const stored=saved as Record<string,unknown>;
    // A version distinguishes old Large (now Default) from a newly chosen Large.
    const minimapSize=stored.minimapSize==='medium'||stored.minimapSize==='large'&&stored.minimapSizeVersion!==2?'default':stored.minimapSize;
    const enums: Record<string, readonly string[]> = { minimapSize: ['small','default','large'], quality: ['low','medium','high'], fps: ['30','60','max'], textSize: ['100','125','150'], textSpeed: ['slow','normal','fast'] };
    for (const [key, storedValue] of Object.entries(stored)) {
      const value=key==='minimapSize'?minimapSize:storedValue;
      if (!(key in result) || key === 'fullscreen') continue;
      if (enums[key] ? typeof value === 'string' && enums[key].includes(value) : typeof value === typeof result[key] && (typeof value !== 'number' || Number.isFinite(value) && value >= 0 && value <= 100)) result[key] = value as SettingsState[string];
    }
    if(typeof minimapSize==='string'&&enums.minimapSize.includes(minimapSize)&&(stored.minimapSizeVersion!==2||stored.minimapSize!==minimapSize)){
      try{localStorage.setItem('mmc.preferences',JSON.stringify({...stored,minimapSize,minimapSizeVersion:2}));}catch{/* Keep loaded preferences when storage is read-only. */}
    }
  } catch { /* preferences are optional */ }
  return result;
}
export function savePreferences(state: SettingsState): void {
  try { const { fullscreen: _fullscreen, ...safe } = state; localStorage.setItem('mmc.preferences', JSON.stringify({...safe,minimapSizeVersion:2})); localStorage.setItem('mmc.quality', state.quality); } catch { /* storage unavailable */ }
}
