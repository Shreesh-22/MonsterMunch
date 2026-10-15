import type * as THREE from 'three';

/** Lightweight FPS + renderer.info readout. Values are measured live, not estimated. */
export class PerfOverlay {
  private frames = 0;
  private acc = 0;
  fps = 0;
  last = { calls: 0, triangles: 0, geometries: 0, textures: 0 };
  constructor(private el: HTMLElement, private renderer: THREE.WebGLRenderer, private extra: () => string) {}
  update(dt: number): void {
    this.frames++; this.acc += dt;
    const info = this.renderer.info;
    this.last = { calls: info.render.calls, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures };
    if (this.acc >= 0.5) {
      this.fps = this.frames / this.acc; this.frames = 0; this.acc = 0;
      this.el.textContent =
        `FPS ${this.fps.toFixed(0)}\nDraw calls ${this.last.calls}\nTriangles ${this.last.triangles.toLocaleString()}\n` +
        `Geometries ${this.last.geometries}  Textures ${this.last.textures}\n${this.extra()}`;
      (window as unknown as { __mmcPerf: unknown }).__mmcPerf = { fps: this.fps, ...this.last };
    }
  }
}
