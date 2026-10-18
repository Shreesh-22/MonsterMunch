import * as THREE from 'three';
import { QUALITY_PRESETS, type QualityLevel, type QualitySettings } from './Quality';
import { Input } from './Input';
import { PerfOverlay } from './PerfOverlay';
import { CharacterOcclusion } from '../world/Occlusion';
import { loadFullCity, optimizeCity, windUniforms, type LoadedCity, type OptimizeStats } from '../world/CityLoader';
import { CollisionGrid } from '../world/Collision';
import { createRouteOutline } from '../world/RouteVisuals';
import { devFlag } from './devFlags';
import { createOcean } from '../world/Ocean';
import { PlaceholderCharacter, NO_ANIMATIONS, type CharacterAnimations, type CharacterView } from '../player/Character';
import { MunchCharacter } from '../player/MunchCharacter';
import { MunchDevPanel, devAnimationPanelEnabled } from '../player/MunchDevPanel';
import { PlayerController } from '../player/PlayerController';
import { CinematicCamera } from './CinematicCamera';
import { timeUniform, type Effect } from '../world/effects/shared';
import { Fountain } from '../world/effects/Fountain';
import { LampGlow } from '../world/effects/LampGlow';
import { spatialAudio } from '../audio/SpatialAudioManager';
import { CarAlarmSystem, unlockAudio, audioState } from '../world/effects/CarAlarm';
import { waterUniforms } from '../world/effects/WaterMaterials';
import { oceanUniforms } from '../world/Ocean';

// Full city: one manifest lists every district GLB, the palette, the collision grid and the Low-preset vegetation LOD.
const ASSETS = {
  manifest: `${import.meta.env.BASE_URL}assets/city/mmc_city_manifest.json`,
};

// Matches the Blender ISO_Camera: rotation (60°, 0, 45°) -> offset direction in Three.js (y-up).
const ISO_OFFSET = new THREE.Vector3(Math.sin(Math.PI / 4) * Math.sin(Math.PI / 3), Math.cos(Math.PI / 3), Math.cos(Math.PI / 4) * Math.sin(Math.PI / 3));

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.OrthographicCamera;
  private clock = new THREE.Clock();
  private sun!: THREE.DirectionalLight;
  private player?: PlayerController;
  private character?: CharacterView;
  private munch?: MunchCharacter;
  private devPanel?: MunchDevPanel;
  private occlusion?: CharacterOcclusion;
  private ocean?: { mesh: THREE.Mesh; update: (t: number) => void };
  private perf: PerfOverlay;
  private input = new Input();
  private viewWidth = 44; // metres visible horizontally (Q/E to zoom); wider than before to frame the larger Munch and items
  private camTarget = new THREE.Vector3();
  /** Frontal close-up of Munch while he makes a decision (see CinematicCamera). The gameplay camera is untouched. */
  readonly cinematic = new CinematicCamera(ISO_OFFSET);
  private cinematicWanted = false;
  private cityRoot?: THREE.Object3D;
  quality: QualitySettings;
  private debugGrid?: THREE.Object3D;
  /** Soft outline along the designated routes (null when no route mask is loaded). */
  routeOutline?: THREE.Mesh;
  private effects: Effect[] = [];
  private audioForward=new THREE.Vector3();
  private audioUp=new THREE.Vector3(0,1,0);
  private fountain?: Fountain;
  private lamps?: LampGlow;
  alarms?: CarAlarmSystem;
  private hemi!: THREE.HemisphereLight;
  private night = 0;          // 0 = day, 1 = night (N key)
  private nightTarget = 0;
  private time = 0;
  private frozen = false;
  private events = new AbortController();
  private gameplayEnabled = false;
  private encounterLocked = false;
  private fpsCap = 60;
  private lastRender = -Infinity;
  private renderElapsed = 0;
  private spawn = new THREE.Vector3();
  /** Walkability grid of the loaded city (read-only use by gameplay systems such as item encounters). */
  grid?: CollisionGrid;
  /** Per-frame hooks for gameplay systems (item encounters). Run every frame, after the player moves. */
  readonly updaters = new Set<(t: number, dt: number) => void>();
  onMessage: (text: string) => void = () => {};
  autoAlarmCars: string[] = [];
  city?: LoadedCity;
  optimizeStats?: OptimizeStats;

  constructor(private container: HTMLElement, private hud: HTMLElement, public qualityLevel: QualityLevel) {
    this.quality = QUALITY_PRESETS[qualityLevel];
    this.renderer = new THREE.WebGLRenderer({ antialias: this.quality.antialias, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.quality.maxPixelRatio));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.5, 400);
    this.scene.background = new THREE.Color(0x7fb7d6);
    this.scene.fog = new THREE.Fog(0x9cc7de, 160, 320);
    this.setupLights();
    this.perf = new PerfOverlay(hud, this.renderer, () => `Quality ${this.qualityLevel}  (G: collision debug)`);

    window.addEventListener('resize', () => this.onResize(), { signal: this.events.signal });
    window.addEventListener('keydown', (e) => {
      if (!this.input.accepts(e)) return;
      if (e.code === 'KeyQ') this.viewWidth = Math.max(16, this.viewWidth - 4);
      if (e.code === 'KeyE') this.viewWidth = Math.min(90, this.viewWidth + 4);
      if (e.code === 'KeyG' && this.debugGrid) this.debugGrid.visible = !this.debugGrid.visible;
      if (e.code === 'KeyQ' || e.code === 'KeyE') this.onResize();
      if (e.code === 'KeyN') this.nightTarget = this.nightTarget > 0.5 ? 0 : 1;
      unlockAudio();
    }, { signal: this.events.signal });
    this.onResize();
  }

  private setupLights(): void {
    this.hemi = new THREE.HemisphereLight(0xdfeeff, 0x6b7a4a, 1.25);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffe2c0, 2.4);
    this.sun.position.set(30, 45, 18);
    this.sun.castShadow = this.quality.shadows;
    const s = this.sun.shadow;
    s.mapSize.set(this.quality.shadowMapSize, this.quality.shadowMapSize);
    s.camera.left = -30; s.camera.right = 30; s.camera.top = 30; s.camera.bottom = -30;
    s.camera.near = 1; s.camera.far = 140; s.bias = -0.0008; s.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);
  }

  async load(onProgress: (f: number, label: string) => void): Promise<void> {
    onProgress(0.02, 'Loading city…');
    const city = await loadFullCity(ASSETS.manifest, this.quality, (f, label) => onProgress(0.05 + f * 0.85, label));
    onProgress(0.92, 'Loading collision map…');
    const base = ASSETS.manifest.slice(0, ASSETS.manifest.lastIndexOf('/') + 1);
    const grid = await CollisionGrid.load(base + city.manifest.collision);
    // Designated routes (roads, sidewalks/paths, plazas, bridges, gameplay zones). If the mask cannot load the game
    // keeps the original collision grid rather than failing.
    try { grid.applyRouteMask(await CollisionGrid.loadRouteMask(base + 'mmc_city_route_mask.json')); }
    catch (err) { console.warn('[routes] route mask unavailable; movement uses the collision grid only.', err); }
    this.city = city;
    this.grid = grid;
    this.scene.add(city.root);
    this.ocean = createOcean(this.quality.oceanWaves);
    this.scene.add(this.ocean.mesh);
    // --- recreated environmental effects (see documentation/EFFECTS_AUDIT.md)
    waterUniforms.uDetail.value = this.quality.waterDetail;
    this.fountain = new Fountain(this.quality.fountainParticles);
    this.scene.add(this.fountain.group);
    this.lamps = new LampGlow(city.root, this.quality.lampPools, (x, z) => grid.heightAt(x, z));
    this.scene.add(this.lamps.group);
    this.alarms = new CarAlarmSystem(city.root);
    // three parked cars loop their alarms automatically, staggered so they never overlap (5 s on, every 24 s)
    // same three cars as the section build (Lake Park car park); if Blender renames them, fall back to the car of
    // that colour nearest the spawn point
    const pick = (exact: RegExp, any: RegExp) => (this.alarms!.alarms.some((a) => exact.test(a.car.name)) ? exact : any);
    this.autoAlarmCars = this.alarms.autoLoop([
      { match: pick(/^Prop_Car_Red_004$/, /^Prop_Car_Red/), offset: 3 },
      { match: pick(/^Prop_Car_Blue_003$/, /^Prop_Car_Blue/), offset: 11 },
      { match: pick(/^Prop_Car_White_005$/, /^Prop_Car_White/), offset: 19 },
    ], 24, 5, grid.spawn);
    window.addEventListener('pointerdown', () => unlockAudio(), { signal: this.events.signal }); // horn becomes audible after any click/tap or key
    for (const a of this.alarms.alarms) grid.blockBox(new THREE.Box3().setFromObject(a.car)); // parked cars are solid
    this.effects.push(this.fountain, this.lamps, this.alarms);
    // instancing + merging (after lamps/cars have been read so their references stay valid)
    onProgress(0.96, 'Optimising…');
    this.occlusion = new CharacterOcclusion(city);
    this.cityRoot = city.root;
    this.optimizeStats = optimizeCity(city, { bakeVegetation: !this.quality.vegetationSway, cell: 24 });
    this.debugGrid = grid.createDebugMesh();
    this.scene.add(this.debugGrid);
    const outline = createRouteOutline(grid); if (outline) { this.routeOutline = outline; this.scene.add(outline); }
    // developer-only route geometry view: dev build + ?devRoutes, toggled with R
    if (import.meta.env.DEV && devFlag('devRoutes')) {
      const dbg = grid.createRouteDebugMesh(); dbg.visible = true; this.scene.add(dbg);
      window.addEventListener('keydown', (e) => { if (e.code === 'KeyV' && !e.repeat) dbg.visible = !dbg.visible; }, { signal: this.events.signal });
    }

    this.camera.position.copy(grid.spawn).addScaledVector(ISO_OFFSET, 120);
    this.camera.lookAt(grid.spawn);
    this.camera.updateMatrixWorld(true);
    this.character = await this.loadCharacter(onProgress);
    this.scene.add(this.character.object);
    this.player = new PlayerController(this.character, this.input, grid, this.camera);
    this.character.setMovementConfig?.(this.player.config.walkSpeed);
    if (this.munch && devAnimationPanelEnabled()) this.devPanel = new MunchDevPanel(this.munch, this.scene);
    this.camTarget.copy(this.player.position);
    onProgress(1, 'Ready');
    this.spawn.copy(grid.spawn);
    (window as unknown as Record<string, unknown>).__mmc = { game: this, player: this.player, grid, alarms: this.alarms, lamps: this.lamps, fountain: this.fountain, audioState, spatialAudio, city: this.city, optimizeStats: this.optimizeStats, occlusion: this.occlusion, character: this.character, munch: this.munch };
  }

  /** Rodin Munch (final playable character). Falls back to the temporary placeholder if the GLB cannot load,
   *  or when the URL has ?character=placeholder. Movement/camera never depend on which one is used. */
  private async loadCharacter(onProgress: (f: number, label: string) => void): Promise<CharacterView> {
    if (new URLSearchParams(location.search).get('character') === 'placeholder') return new PlaceholderCharacter();
    onProgress(0.98, 'Loading Munch…');
    try {
      this.munch = await MunchCharacter.load(this.renderer, this.quality.shadows);
      return this.munch;
    } catch (err) {
      console.error('[Munch] could not load the character GLB; using the placeholder character instead.', err);
      this.munch = undefined;
      return new PlaceholderCharacter();
    }
  }

  /** Gameplay animation API (Thinking / Eating / Happy / CoughPuke / Confused / outcome sequences). */
  get characterAnimations(): CharacterAnimations { return this.munch ?? NO_ANIMATIONS; }

  start(): void {
    this.renderer.setAnimationLoop(() => this.frame());
  }

  /** Deterministic single frame for previews/tests: advance to time t and render (no real-time loop). */
  renderAt(t: number, dt = 1 / 30): void {
    this.frozen = true;
    this.renderer.setAnimationLoop(null);
    this.step(t, dt);
  }

  private frame(): void {
    if (this.frozen) return;
    const elapsed = this.clock.getDelta();
    const dt = Math.min(elapsed, 0.05);
    this.renderElapsed += elapsed;
    const now = performance.now();
    const render = !this.fpsCap || now - this.lastRender >= 1000 / this.fpsCap - 0.5;
    this.step(this.time + dt, dt, render);
    if (render) { this.lastRender = now; this.perf.update(this.renderElapsed); this.renderElapsed = 0; }
  }

  private step(t: number, dt: number, render = true): void {
    this.time = t;
    timeUniform.value = t;
    windUniforms.uTime.value = t;
    this.ocean?.update(t);
    // day / night blend
    this.night += (this.nightTarget - this.night) * Math.min(1, dt * 1.5);
    const n = this.night;
    this.sun.intensity = 2.4 * (1 - n) + 0.15 * n;
    this.hemi.intensity = 1.25 * (1 - n) + 0.45 * n;
    this.hemi.color.setRGB(0.87 + (0.35 - 0.87) * n, 0.93 + (0.45 - 0.93) * n, 1.0 + (0.75 - 1.0) * n);
    (this.scene.background as THREE.Color).setRGB(0.5 * (1 - n) + 0.05 * n, 0.72 * (1 - n) + 0.08 * n, 0.84 * (1 - n) + 0.18 * n);
    waterUniforms.uNight.value = n; oceanUniforms.uNight.value = n;
    this.fountain?.setNight(n); this.lamps?.setNight(n); this.character?.setLighting?.(n);
    const ppm = this.renderer.domElement.height / (this.camera.top - this.camera.bottom);
    this.fountain?.setPixelsPerMetre(ppm); this.lamps?.setPixelsPerMetre(ppm);

    if (this.player && this.gameplayEnabled) {
      if (this.encounterLocked) this.character?.update(dt, 0); else this.player.update(dt);
      const follow = this.player.position;
      this.camTarget.lerp(follow, 1 - Math.exp(-6 * dt));
    }
    this.camera.position.copy(this.camTarget).addScaledVector(ISO_OFFSET, 120);
    this.camera.lookAt(this.camTarget);
    // the decision camera moves while the game runs (and always finishes a return, e.g. behind the Results screen)
    const aspect = this.renderer.domElement.width / Math.max(1, this.renderer.domElement.height);
    this.cinematic.update(this.gameplayEnabled || this.cinematic.state === 'out' ? dt : 0, this.camera, this.camTarget, aspect);
    const view = this.viewCamera;
    if(this.occlusion)this.occlusion.heightScale=this.munch ? this.munch.height / 1.45 : 1;
    if(this.player)this.occlusion?.update(view,this.player.position,dt,this.gameplayEnabled);
    view.getWorldDirection(this.audioForward);this.audioForward.y=0;this.audioForward.normalize();
    spatialAudio.updateListener(this.player?.position??this.spawn,this.audioForward,this.audioUp);
    for (const e of this.effects) e.update(t,dt);
    for (const u of this.updaters) u(t, dt);
    // keep the shadow frustum centred on the player so a small shadow map stays sharp
    this.sun.position.copy(this.camTarget).add(new THREE.Vector3(30, 45, 18));
    this.sun.target.position.copy(this.camTarget);
    if (render) this.renderer.render(this.scene, view);
  }

  private onResize(): void {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    const aspect = w / h;
    const halfW = this.viewWidth / 2, halfH = halfW / aspect;
    this.camera.left = -halfW; this.camera.right = halfW; this.camera.top = halfH; this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  setGameplayEnabled(enabled: boolean): void {
    this.gameplayEnabled = enabled;
    this.input.setEnabled(enabled && !this.encounterLocked);
  }
  setEncounterLocked(locked: boolean): void { this.encounterLocked = locked; this.input.setEnabled(this.gameplayEnabled && !locked); }
  /** Ask for (true) or release (false) the cinematic decision camera. Repeated calls with the same value do nothing. */
  setCinematic(on: boolean, extraOccluders: THREE.Object3D[] = []): void {
    if (on === this.cinematicWanted) return; this.cinematicWanted = on;
    if (!on) { this.cinematic.exit(this.camera, this.camTarget); return; }
    if (!this.player) return;
    const aspect = this.renderer.domElement.width / Math.max(1, this.renderer.domElement.height);
    const munchRoot = this.character?.object;
    this.cinematic.enter({ position: this.player.position, heading: this.player.facingRadians, height: this.munch?.height ?? 3 }, this.camera, this.camTarget, aspect,
      [...(this.cityRoot ? [this.cityRoot] : []), ...extraOccluders], (o) => o === munchRoot);
  }
  /** Back to the gameplay camera at once (new round, Play Again, session restore). */
  resetCinematic(): void { this.cinematicWanted = false; this.cinematic.reset(); }
  /** The camera actually being rendered (the cinematic close-up while it is active). */
  get viewCamera(): THREE.Camera { return this.cinematic.active ? this.cinematic.camera : this.camera; }
  setFpsCap(cap: number): void { this.fpsCap = cap; }
  showFpsCounter(show: boolean): void { this.hud.hidden = !show; }
  /** The Rodin Munch character when loaded (undefined with the placeholder). */
  get munchCharacter(): MunchCharacter | undefined { return this.munch; }
  get isGameplayEnabled(): boolean { return this.gameplayEnabled; }
  get playerPose(): {position: Readonly<THREE.Vector3>; heading:number} | null {return this.player?{position:this.player.position,heading:this.player.facingRadians}:null;}
  snapshot(): { position: THREE.Vector3; viewWidth: number; night: number; time: number } {
    return { position: this.player?.position.clone() ?? this.spawn.clone(), viewWidth: this.viewWidth, night: this.nightTarget, time: this.time };
  }
  restore(snapshot: ReturnType<Game['snapshot']>): void {
    this.player?.position.copy(snapshot.position); this.camTarget.copy(snapshot.position); this.resetCinematic();
    this.viewWidth = snapshot.viewWidth; this.nightTarget = snapshot.night; this.time = snapshot.time; this.onResize();
  }
  restartPreview(): void { this.resetCinematic(); if (this.player) { this.player.position.copy(this.spawn); this.camTarget.copy(this.spawn); } }
  dispose(): void {
    this.renderer.setAnimationLoop(null); this.events.abort(); this.input.destroy(); this.updaters.clear();
    this.occlusion?.dispose();
    this.devPanel?.dispose();
    this.character?.dispose();
    for (const effect of this.effects) effect.dispose();
    const geometries = new Set<THREE.BufferGeometry>(); const materials = new Set<THREE.Material>();
    this.scene.traverse(o => { const mesh = o as THREE.Mesh; if (mesh.geometry) geometries.add(mesh.geometry); if (mesh.material) for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(m); });
    geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose());
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
