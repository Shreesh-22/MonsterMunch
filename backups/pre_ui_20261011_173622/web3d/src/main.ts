import { Game } from './core/Game';
import { loadSavedQuality, type QualityLevel } from './core/Quality';

const app = document.getElementById('app')!;
const hud = document.getElementById('hud')!;
const loading = document.getElementById('loading')!;
const loadText = document.getElementById('loadText')!;
const loadFill = document.getElementById('loadFill') as HTMLElement;
const qualitySel = document.getElementById('quality') as HTMLSelectElement;

const quality = loadSavedQuality();
qualitySel.value = quality;

const game = new Game(app, hud, quality);
const toast = document.getElementById('toast')!;
let toastTimer = 0;
game.onMessage = (text) => {
  toast.textContent = text; toast.style.display = 'block';
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => { toast.style.display = 'none'; }, 3500);
};
qualitySel.addEventListener('change', () => game.setQuality(qualitySel.value as QualityLevel));

game.load((f, label) => {
  loadFill.style.width = `${Math.round(f * 100)}%`;
  loadText.textContent = label;
}).then(() => {
  loading.style.display = 'none';
  game.start();
}).catch((err: unknown) => {
  console.error(err);
  loadText.textContent = `Could not load the city: ${err instanceof Error ? err.message : String(err)}. Check that public/assets contains the exported files.`;
  loadFill.style.background = '#ff8a8a';
});
