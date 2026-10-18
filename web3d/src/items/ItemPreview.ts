import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * Small, self-contained 3D viewer for the Training Lab item card. It owns its own canvas, scene and camera, so it
 * never touches the city camera, the player or Munch. It renders only while it is active and visible.
 * Drag (mouse / touch / pen) to turn the item; it eases back into a gentle auto-rotation when released.
 */
export class ItemPreview {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
  private stage = new THREE.Group();     // drag/auto rotation
  private holder = new THREE.Group();    // appear/disappear scale
  private current: THREE.Object3D | null = null;
  private next: THREE.Object3D | null = null;
  private pending = false;
  private transition = 1;                // 0 = swapping out, 1 = fully shown
  private yaw = -0.5; private pitch = 0.18; private yawVel = 0;
  private dragging = false; private lastX = 0; private lastY = 0; private idle = 0;
  private raf = 0; private lastT = 0; private active = false;
  private observer: ResizeObserver | null = null;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private reduceMotion = false;
  private readonly box = new THREE.Box3(); private readonly sphere = new THREE.Sphere();
  /** Fires when a drag rotates the model (for "student examined the object" analytics, if wanted). */
  onInspect: (() => void) | null = null;
  /** Number of frames rendered (tests/diagnostics). */
  frames = 0;

  constructor(private readonly host: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'mmc-item-preview__canvas';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'Item preview. Drag or use the left and right arrow keys to turn it around.');
    this.canvas.tabIndex = 0;
    host.append(this.canvas);
    this.scene.add(this.stage); this.stage.add(this.holder);
    const hemi = new THREE.HemisphereLight(0xfff6e8, 0xb9c7e6, 1.4);
    const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(2.5, 4, 3);
    const rim = new THREE.DirectionalLight(0xcfe4ff, 1.2); rim.position.set(-3, 2, -2.5);
    this.scene.add(hemi, key, rim);
    this.canvas.addEventListener('pointerdown', (e) => { this.dragging = true; this.lastX = e.clientX; this.lastY = e.clientY; this.canvas.setPointerCapture(e.pointerId); e.preventDefault(); });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX, dy = e.clientY - this.lastY; this.lastX = e.clientX; this.lastY = e.clientY;
      this.yaw += dx * 0.012; this.yawVel = dx * 0.012 * 30; this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.008, -0.35, 0.9); this.idle = 0;
      this.onInspect?.(); this.kick();
    });
    const up = () => { this.dragging = false; };
    this.canvas.addEventListener('pointerup', up); this.canvas.addEventListener('pointercancel', up);
    this.canvas.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { this.yaw += e.key === 'ArrowLeft' ? -0.3 : 0.3; this.idle = 0; this.onInspect?.(); e.preventDefault(); e.stopPropagation(); this.kick(); }
    });
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.disposeRenderer(); });
    this.canvas.addEventListener('webglcontextrestored', () => this.kick());
  }

  private ensureRenderer(): THREE.WebGLRenderer | null {
    if (this.renderer) return this.renderer;
    try {
      const r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'low-power', preserveDrawingBuffer: true });
      r.setPixelRatio(Math.min(window.devicePixelRatio, 2)); r.outputColorSpace = THREE.SRGBColorSpace;
      r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0; r.setClearColor(0x000000, 0);
      const pmrem = new THREE.PMREMGenerator(r); this.envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04); pmrem.dispose();
      this.scene.environment = this.envTarget.texture; this.scene.environmentIntensity = 0.45;
      this.renderer = r;
      this.observer = new ResizeObserver(() => this.resize()); this.observer.observe(this.host); this.resize();
    } catch (err) { console.warn('[items] 3D preview unavailable; the item name and features are still shown.', err); }
    return this.renderer;
  }

  private resize(): void {
    const r = this.renderer; if (!r) return;
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    r.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.frame(this.current); this.kick();
  }

  setReduceMotion(on: boolean): void { this.reduceMotion = on; }

  /** Show a model (a clone owned by the caller's cache; never disposed here). Null clears the stage. */
  setModel(model: THREE.Object3D | null): void {
    this.next = model; this.pending = true;
    if (!this.current) this.swap();
    this.kick();
  }

  private swap(): void {
    if (this.current) this.holder.remove(this.current);
    this.current = this.next; this.next = null; this.pending = false;
    if (this.current) { this.holder.add(this.current); this.frame(this.current); this.yaw = -0.5; this.pitch = 0.18; this.yawVel = 0; }
    this.transition = 0;
  }

  /** Centre the model on the turntable and fit it to the view (uniform scale — proportions untouched). */
  private frame(model: THREE.Object3D | null): void {
    if (!model) return;
    // measure in turntable space: the holder's appear-scale and the stage rotation must not affect the fit
    const hs = this.holder.scale.x, rot = this.stage.rotation.clone();
    this.holder.scale.setScalar(1); this.stage.rotation.set(0, 0, 0);
    model.position.set(0, 0, 0); model.scale.setScalar(1); this.scene.updateMatrixWorld(true);
    this.box.setFromObject(model, true); this.box.getBoundingSphere(this.sphere);
    this.holder.scale.setScalar(hs); this.stage.rotation.copy(rot);
    const r = Math.max(this.sphere.radius, 1e-4);
    model.position.sub(this.sphere.center);
    const fov = THREE.MathUtils.degToRad(this.camera.fov); const fit = Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * this.camera.aspect));
    const dist = (r / Math.sin(fit / 2)) * 1.12;
    this.camera.position.set(0, dist * 0.12, dist); this.camera.near = dist / 50; this.camera.far = dist * 4; this.camera.lookAt(0, 0, 0); this.camera.updateProjectionMatrix();
  }

  setActive(active: boolean): void { this.active = active; if (active) { this.ensureRenderer(); this.kick(); } }

  private kick(): void {
    if (!this.active || this.raf) return;
    this.lastT = performance.now();
    this.raf = requestAnimationFrame((t) => this.loop(t));
  }

  private loop(t: number): void {
    this.raf = 0;
    if (!this.active || !this.host.isConnected || this.host.closest('[hidden]')) return;
    const dt = Math.min(0.05, (t - this.lastT) / 1000); this.lastT = t;
    this.render(dt);
    this.raf = requestAnimationFrame((tt) => this.loop(tt));
  }

  /** One frame (also used by tests for deterministic screenshots). */
  render(dt = 1 / 60): void {
    const r = this.ensureRenderer(); if (!r) return;
    if (this.pending) {
      // shrink the old model out, then grow the new one in
      this.transition = Math.max(0, this.transition - dt / 0.18);
      if (this.transition <= 0) this.swap();
    } else this.transition = Math.min(1, this.transition + dt / 0.35);
    const s = this.transition; const e = s >= 1 ? 1 : 1 - Math.pow(1 - s, 3);
    this.holder.scale.setScalar(Math.max(0.001, e));
    if (!this.dragging) {
      this.idle += dt;
      this.yawVel *= Math.exp(-dt * 3);
      const auto = this.reduceMotion ? 0.12 : 0.4;   // gentle turntable
      this.yaw += (this.yawVel + (this.idle > 1.2 ? auto : 0)) * dt;
    }
    this.stage.rotation.set(this.pitch, this.yaw, 0, 'XYZ');
    r.render(this.scene, this.camera); this.frames++;
  }

  private disposeRenderer(): void { this.observer?.disconnect(); this.observer = null; this.envTarget?.dispose(); this.envTarget = null; this.renderer?.dispose(); this.renderer = null; }
  dispose(): void { this.active = false; cancelAnimationFrame(this.raf); this.raf = 0; this.holder.clear(); this.current = this.next = null; this.pending = false; this.disposeRenderer(); this.canvas.remove(); }
}
