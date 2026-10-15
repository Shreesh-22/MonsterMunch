import * as THREE from 'three';

/** Lightweight animated ocean: one low-poly plane, waves and colour variation in the shader. */
export function createOcean(animated: boolean): { mesh: THREE.Mesh; update: (t: number) => void } {
  const geo = new THREE.PlaneGeometry(600, 600, animated ? 96 : 1, animated ? 96 : 1).rotateX(-Math.PI / 2);
  const uniforms = { uTime: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      uniform float uTime; varying vec3 vW; varying float vH;
      void main(){
        vec3 p = position;
        float h = sin(p.x*0.11 + uTime*0.9)*0.12 + sin(p.z*0.07 - uTime*0.6)*0.10 + sin((p.x+p.z)*0.23 + uTime*1.4)*0.04;
        p.y += h; vH = h;
        vec4 w = modelMatrix * vec4(p,1.0); vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform float uTime; varying vec3 vW; varying float vH;
      void main(){
        float r = length(vW.xz - vec2(20.0,-6.0));
        vec3 deep = vec3(0.02,0.16,0.34), shallow = vec3(0.06,0.38,0.50);
        vec3 c = mix(shallow, deep, smoothstep(30.0, 90.0, r));
        float glint = smoothstep(0.17, 0.26, vH + 0.06*sin(vW.x*0.9+uTime*1.7)*sin(vW.z*0.8-uTime*1.3));
        c += glint * vec3(0.18,0.22,0.24);
        gl_FragColor = vec4(c,1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(20, -3.0, -6);
  mesh.name = 'Ocean';
  return { mesh, update: (t) => { uniforms.uTime.value = t; } };
}
