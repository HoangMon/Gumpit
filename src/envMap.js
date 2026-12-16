import * as THREE from 'three';

/**
 * Generates a crisp procedural Sky + Warm Cloud + Studio Lightbox PMREM environment texture
 * so Pearl (珠光釉), Brushed Titanium (拉丝钛), and Chrome (镜面铬) armor surfaces catch
 * realistic sky-blue highlights, golden sun glints, and warm cloud bounce light.
 */
export function createSkyEnvMap(renderer, { studio = false } = {}) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();

  // Gradient sky dome
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uTop: { value: new THREE.Color(studio ? 0x2a4e78 : 0x1e4c82) },
      uMid: { value: new THREE.Color(studio ? 0x7ea6cb : 0x9ac6e4) },
      uBot: { value: new THREE.Color(studio ? 0x182b40 : 0x6c86a1) },
    },
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uBot;
      varying vec3 vPos;
      void main() {
        float y = vPos.y;
        vec3 col = y >= 0.0
          ? mix(uMid, uTop, pow(y, 0.55))
          : mix(uMid, uBot, pow(-y, 0.5));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), domeMat));

  // Bright overhead softbox / sun highlight panel
  const sunPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 3.8, 3.1), side: THREE.DoubleSide })
  );
  sunPanel.position.set(8, 10, 8);
  sunPanel.lookAt(0, 0, 0);
  envScene.add(sunPanel);

  // Cool cyan rim light panel
  const rimPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 2.5, 3.6), side: THREE.DoubleSide })
  );
  rimPanel.position.set(-10, 4, -8);
  rimPanel.lookAt(0, 0, 0);
  envScene.add(rimPanel);

  // Warm golden horizon bounce strip
  const warmPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 3),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.9, 1.2), side: THREE.DoubleSide })
  );
  warmPanel.position.set(0, -5, 10);
  warmPanel.lookAt(0, 0, 0);
  envScene.add(warmPanel);

  const rt = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  return rt.texture;
}
