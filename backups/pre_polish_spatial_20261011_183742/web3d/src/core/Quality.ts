export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualitySettings {
  maxPixelRatio: number;
  antialias: boolean;
  shadows: boolean;
  shadowMapSize: number;
  vegetationSway: boolean;
  standardMaterials: boolean; // false = cheaper Lambert shading
  oceanWaves: boolean;
  fountainParticles: number; // splash droplets (0 = off)
  lampPools: boolean;        // additive light pools on the pavement
  waterDetail: number;       // 0 = no sparkles, 1 = full
}

export const QUALITY_PRESETS: Record<QualityLevel, QualitySettings> = {
  low: { maxPixelRatio: 1, antialias: false, shadows: false, shadowMapSize: 512, vegetationSway: false, standardMaterials: false, oceanWaves: false, fountainParticles: 0, lampPools: false, waterDetail: 0 },
  medium: { maxPixelRatio: 1.25, antialias: true, shadows: true, shadowMapSize: 1024, vegetationSway: true, standardMaterials: false, oceanWaves: true, fountainParticles: 320, lampPools: true, waterDetail: 1 },
  high: { maxPixelRatio: 2, antialias: true, shadows: true, shadowMapSize: 2048, vegetationSway: true, standardMaterials: true, oceanWaves: true, fountainParticles: 700, lampPools: true, waterDetail: 1 },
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
