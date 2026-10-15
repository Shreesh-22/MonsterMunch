export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualitySettings {
  maxPixelRatio: number;
  antialias: boolean;
  shadows: boolean;
  shadowMapSize: number;
  vegetationSway: boolean;
  standardMaterials: boolean; // false = cheaper Lambert shading
  oceanWaves: boolean;
}

export const QUALITY_PRESETS: Record<QualityLevel, QualitySettings> = {
  low: { maxPixelRatio: 1, antialias: false, shadows: false, shadowMapSize: 512, vegetationSway: false, standardMaterials: false, oceanWaves: false },
  medium: { maxPixelRatio: 1.25, antialias: true, shadows: true, shadowMapSize: 1024, vegetationSway: true, standardMaterials: false, oceanWaves: true },
  high: { maxPixelRatio: 2, antialias: true, shadows: true, shadowMapSize: 2048, vegetationSway: true, standardMaterials: true, oceanWaves: true },
};

export function loadSavedQuality(): QualityLevel {
  try {
    const q = localStorage.getItem('mmc.quality');
    if (q === 'low' || q === 'medium' || q === 'high') return q;
  } catch { /* storage unavailable */ }
  // Conservative default for school laptops: low on small / low-memory devices.
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (mem !== undefined && mem <= 4) return 'low';
  return 'medium';
}

export function saveQuality(q: QualityLevel): void {
  try { localStorage.setItem('mmc.quality', q); } catch { /* ignore */ }
}
