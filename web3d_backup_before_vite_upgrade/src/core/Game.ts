import * as THREE from 'three';
import { QUALITY_PRESETS, type QualityLevel, type QualitySettings, saveQuality } from './Quality';
import { Input } from './Input';
import { PerfOverlay } from './PerfOverlay';
import { loadCity, windUniforms } from '../world/CityLoader';
import { CollisionGrid } from '../world/Collision';
import { createOcean } from '../world/Ocean';
import { PlaceholderCharacter, type CharacterView } from '../player/Character';
import { PlayerController } from '../player/PlayerController';
import { telemetry } from '../telemetry/Telemetry';

const ASSETS = {
  city: '/assets/mmc_city_section_v01.glb',
  palette: '/assets/mmc_material_palette.json',
  collision: '/assets/mmc_city_section_v01_collision.json',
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
  private ocean?: { mesh: THREE.Mesh; update: (t: number) => void };
  private perf: PerfOverlay;
  private input = new Input();
  private viewWidth = 36; // metres visible horizontally (Q/E to zoom)
  private camTarget = new THREE.Vector3();
  quality: QualitySettings;
  private debugGrid?: THREE.Object3D;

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

    window.addEventListener('resize', () => this.onResize());
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyQ') this.viewWidth = Math.max(16, this.viewWidth - 4);
      if (e.code === 'KeyE') this.viewWidth = Math.min(90, this.viewWidth + 4);
      if (e.code === 'KeyG' && this.debugGrid) this.debugGrid.visible = !this.debugGrid.visible;
      if (e.code === 'KeyQ' || e.code === 'KeyE') this.onResize();
    });
    this.onResize();
  }

  private setupLights(): void {
    this.scene.add(new THREE.HemisphereLight(0xdfeeff, 0x6b7a4a, 1.25));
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
    onProgress(0.02, 'Loading collision map…');
    const grid = await CollisionGrid.load(ASSETS.collision);
    onProgress(0.05, 'Loading city geometry…');
    const city = await loadCity(ASSETS.city, ASSETS.palette, this.quality, (f) => onProgress(0.05 + f * 0.9, 'Loading city geometry…'));
    this.scene.add(city.root);
    this.ocean = createOcean(this.quality.oceanWaves);
    this.scene.add(this.ocean.mesh);
    this.debugGrid = grid.createDebugMesh();
    this.scene.add(this.debugGrid);

    this.camera.position.copy(grid.spawn).addScaledVector(ISO_OFFSET, 120);
    this.camera.lookAt(grid.spawn);
    this.camera.updateMatrixWorld(true);
    this.character = new PlaceholderCharacter();
    this.scene.add(this.character.object);
    this.player = new PlayerController(this.character, this.input, grid, this.camera);
    this.camTarget.copy(this.player.position);
    onProgress(1, 'Ready');
    telemetry.startSession({ appVersion: '0.1.0', quality: this.qualityLevel });
    (window as unknown as Record<string, unknown>).__mmc = { game: this, player: this.player, grid };
  }

  start(): void {
    this.renderer.setAnimationLoop(() => this.frame());
  }

  private frame(): void {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;
    windUniforms.uTime.value = t;
    this.ocean?.update(t);
    if (this.player) {
      this.player.update(dt);
      this.camTarget.lerp(this.player.position, 1 - Math.exp(-6 * dt));
    }
    this.camera.position.copy(this.camTarget).addScaledVector(ISO_OFFSET, 120);
    this.camera.lookAt(this.camTarget);
    // keep the shadow frustum centred on the player so a small shadow map stays sharp
    this.sun.position.copy(this.camTarget).add(new THREE.Vector3(30, 45, 18));
    this.sun.target.position.copy(this.camTarget);
    this.renderer.render(this.scene, this.camera);
    this.perf.update(dt);
  }

  private onResize(): void {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    const aspect = w / h;
    const halfW = this.viewWidth / 2, halfH = halfW / aspect;
    this.camera.left = -halfW; this.camera.right = halfW; this.camera.top = halfH; this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  /** Quality changes that need new materials/renderer flags reload the page (simple + robust). */
  setQuality(q: QualityLevel): void {
    saveQuality(q);
    location.reload();
  }
}
