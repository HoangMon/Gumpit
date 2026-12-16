import * as THREE from 'three';

/**
 * Shared GLSL noise & aerial perspective functions.
 */
const GLSL_NOISE = `
float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float vnoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise2(p);
    p = rot * p * 2.03;
    a *= 0.5;
  }
  return v;
}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0,0,0));
  float n100 = hash31(i + vec3(1,0,0));
  float n010 = hash31(i + vec3(0,1,0));
  float n110 = hash31(i + vec3(1,1,0));
  float n001 = hash31(i + vec3(0,0,1));
  float n101 = hash31(i + vec3(1,0,1));
  float n011 = hash31(i + vec3(0,1,1));
  float n111 = hash31(i + vec3(1,1,1));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}

vec3 aerate(vec3 col, vec3 worldPos, vec3 eyePos, vec3 sunDir, vec3 horizonCol, vec3 sunCol) {
  vec3 toP = worldPos - eyePos;
  float dist = length(toP);
  vec3 dir = toP / max(dist, 0.001);
  float sunAmt = max(dot(dir, normalize(sunDir)), 0.0);
  float heightFade = exp(-max(0.0, worldPos.y - 160.0) * 0.0011);
  float fog = 1.0 - exp(-dist * (0.00018 + 0.00014 * heightFade));
  vec3 haze = mix(horizonCol, sunCol * 0.95, pow(sunAmt, 4.0) * 0.55);
  return mix(col, haze, clamp(fog, 0.0, 0.94));
}
`;

/**
 * 1. Atmospheric Sky Dome with Rayleigh + Mie Sun Halo + High Cirrus Clouds.
 */
export function createSkyMaterial(sunDir) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDir.clone() },
      uZenith: { value: new THREE.Color(0x163966) },
      uHorizon: { value: new THREE.Color(0x9bc7e3) },
      uSunColor: { value: new THREE.Color(0xffe7b3) },
      uNight: { value: 0.0 },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      uniform float uNight;
      uniform float uTime;
      varying vec3 vDir;
      ${GLSL_NOISE}

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(h, 0.52));

        if (d.y < 0.0) {
          col = mix(uHorizon, uZenith * 0.55, clamp(-d.y * 2.8, 0.0, 1.0));
        }

        // Subtle high-altitude cirrus wisps
        if (d.y > 0.04) {
          vec2 cuv = d.xz / (d.y + 0.14) * 1.35 + vec2(uTime * 0.004, -uTime * 0.002);
          float cirrus = smoothstep(0.48, 0.84, fbm2(cuv) * 0.72 + fbm2(cuv * 2.4) * 0.35);
          float fade = smoothstep(0.04, 0.25, d.y) * (1.0 - smoothstep(0.55, 0.95, d.y));
          vec3 cirrusCol = mix(mix(vec3(0.95, 0.97, 1.0), uSunColor, 0.35), vec3(0.28, 0.38, 0.56), uNight);
          col = mix(col, cirrusCol, cirrus * fade * mix(0.38, 0.22, uNight));
        }

        // Crisp twinkling starfield at dusk & night!
        if (uNight > 0.05 && d.y > 0.02) {
          vec3 starCell = floor(d * 210.0);
          float rnd = hash31(starCell);
          if (rnd > 0.992) {
            float twinkle = 0.55 + 0.45 * sin(uTime * (2.5 + fract(rnd * 91.7) * 5.0) + rnd * 100.0);
            float starVis = smoothstep(0.02, 0.22, d.y) * smoothstep(0.08, 0.85, uNight);
            vec3 starTint = mix(vec3(0.75, 0.88, 1.0), vec3(1.0, 0.93, 0.78), fract(rnd * 37.3));
            col += starTint * twinkle * starVis * 1.45;
          }
        }

        float mu = max(dot(d, normalize(uSunDir)), 0.0);
        // Mie scattering glow + Sun (day/dusk) or Silver Moon (night)
        float glowMul = mix(1.0, 0.48, uNight);
        col += uSunColor * (pow(mu, 6.0) * 0.32 + pow(mu, 32.0) * 0.55) * glowMul;
        vec3 discCol = mix(vec3(1.0, 0.97, 0.9) * 2.8, vec3(0.88, 0.94, 1.0) * 2.1, uNight);
        col += discCol * smoothstep(0.9985, 0.9995, mu);

        // Warm horizon atmospheric band
        float band = exp(-abs(d.y) * 8.5) * (0.28 + 0.72 * pow(mu, 2.0));
        col += uSunColor * band * mix(0.28, 0.14, uNight);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * 2. Volumetric Raymarched Sea of Clouds Slab (Beer-Powder + Mie Silver Lining + Sun Self-Shadow).
 */
export function createVolumetricCloudMaterial(sunDir, cloudBaseY) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone() },
      uEyePos: { value: new THREE.Vector3() },
      uCloudLight: { value: new THREE.Color(0xfff9f0) },
      uCloudShadow: { value: new THREE.Color(0x4b6b8f) },
      uHorizon: { value: new THREE.Color(0x9bc7e3) },
      uSunColor: { value: new THREE.Color(0xffe7b3) },
      uStormPos: { value: new THREE.Vector2(120.0, -2320.0) },
      uBaseY: { value: cloudBaseY - 45.0 },
      uTopY: { value: cloudBaseY + 75.0 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uEyePos;
      uniform vec3 uCloudLight;
      uniform vec3 uCloudShadow;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      uniform vec2 uStormPos;
      uniform float uBaseY;
      uniform float uTopY;
      varying vec3 vWorldPos;
      ${GLSL_NOISE}

      float cloudDensity(vec3 p) {
        float h = (p.y - uBaseY) / (uTopY - uBaseY);
        if (h <= 0.0 || h >= 1.0) return 0.0;
        // Billowy vertical profile (flat-ish bottom, puffed tops)
        float vProfile = smoothstep(0.0, 0.22, h) * (1.0 - smoothstep(0.48, 1.0, h));

        vec2 wind = vec2(uTime * 11.0, uTime * 6.5);
        vec2 uv = (p.xz + wind) * 0.00145;
        float base = fbm2(uv);
        float detail = vnoise3(vec3((p.xz + wind * 1.4) * 0.0042, p.y * 0.015));

        float d = (base * 0.72 + detail * 0.34) * vProfile;
        return smoothstep(0.24, 0.74, d);
      }

      void main() {
        vec3 ro = uEyePos;
        vec3 rd = normalize(vWorldPos - uEyePos);

        // Intersect ray with horizontal slab [uBaseY, uTopY]
        float invY = 1.0 / (abs(rd.y) < 0.0005 ? 0.0005 * sign(rd.y + 0.0001) : rd.y);
        float t0 = (uBaseY - ro.y) * invY;
        float t1 = (uTopY - ro.y) * invY;
        float tMin = max(0.0, min(t0, t1));
        float tMax = min(6800.0, max(t0, t1));
        if (tMax <= tMin) discard;

        const int STEPS = 18;
        float marchLen = min(tMax - tMin, 2200.0);
        float dt = marchLen / float(STEPS);
        float jitter = hash21(gl_FragCoord.xy + fract(uTime));
        float t = tMin + dt * jitter;

        vec3 sun = normalize(uSunDir);
        float mu = max(dot(rd, sun), 0.0);
        // Mie forward scattering + silver lining phase
        float phase = 0.58 + 1.55 * pow(mu, 4.0) + 3.2 * pow(mu, 18.0);

        vec3 accum = vec3(0.0);
        float trans = 1.0;

        for (int i = 0; i < STEPS; i++) {
          if (trans < 0.04) break;
          vec3 pos = ro + rd * t;
          float dens = cloudDensity(pos);

          if (dens > 0.01) {
            // 2-step sun shadow probe
            float occ = cloudDensity(pos + sun * 38.0) * 1.2 + cloudDensity(pos + sun * 115.0) * 0.85;
            float light = exp(-occ * 1.65);
            float powder = 1.0 - exp(-dens * 2.8);
            float hFrac = clamp((pos.y - uBaseY) / (uTopY - uBaseY), 0.0, 1.0);

            // Storm tint near Thunder Lake
            float storm = 1.0 - smoothstep(450.0, 1450.0, length(pos.xz - uStormPos));
            vec3 cShadow = mix(uCloudShadow, vec3(0.14, 0.2, 0.34), storm * 0.78);
            vec3 cLight = mix(uCloudLight, vec3(0.58, 0.7, 0.88), storm * 0.65);

            vec3 lit = mix(cShadow, cLight, clamp(light * 0.75 + hFrac * 0.35, 0.0, 1.0));
            // Golden silver-lining edge glow
            float silver = pow(mu, 3.0) * (1.0 - powder * 0.55) * (0.25 + light * 0.75);
            lit += uSunColor * (0.14 * phase * light + silver * 0.65) * (1.0 - storm * 0.55);

            float alpha = 1.0 - exp(-dens * dt * 0.016);
            accum += trans * lit * alpha;
            trans *= (1.0 - alpha);
          }
          t += dt;
        }

        float totalAlpha = 1.0 - trans;
        if (totalAlpha < 0.015) discard;

        vec3 finalCol = accum / max(totalAlpha, 0.001);
        vec3 hitPos = ro + rd * (tMin + marchLen * 0.35);
        finalCol = aerate(finalCol, hitPos, ro, sun, uHorizon, uSunColor);

        float distFade = 1.0 - smoothstep(4200.0, 6800.0, tMin);
        gl_FragColor = vec4(finalCol, totalAlpha * distFade);
      }
    `,
  });
}

/**
 * 3. Triplanar + Slope + Altitude + Rock-Strata + Detail-Texture + Aerial-Perspective Terrain Shader.
 */
export function createTerrainMaterial({ rockColor, topColor, sunDir, cloudY, detailTex }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uRockColor: { value: new THREE.Color(rockColor) },
      uTopColor: { value: new THREE.Color(topColor) },
      uSunDir: { value: sunDir.clone() },
      uEyePos: { value: new THREE.Vector3() },
      uHorizon: { value: new THREE.Color(0x9bc7e3) },
      uSunColor: { value: new THREE.Color(0xffe7b3) },
      uCloudY: { value: cloudY },
      uDetailTex: { value: detailTex },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uRockColor;
      uniform vec3 uTopColor;
      uniform vec3 uSunDir;
      uniform vec3 uEyePos;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      uniform float uCloudY;
      uniform sampler2D uDetailTex;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      ${GLSL_NOISE}

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(uEyePos - vWorldPos);

        // Triplanar high-resolution detail sampling (no stretching on vertical cliffs!)
        vec3 blendW = abs(N);
        blendW = pow(blendW, vec3(4.0));
        blendW /= max(blendW.x + blendW.y + blendW.z, 0.001);

        vec3 dX = texture2D(uDetailTex, vWorldPos.zy * 0.011).rgb;
        vec3 dY = texture2D(uDetailTex, vWorldPos.xz * 0.011).rgb;
        vec3 dZ = texture2D(uDetailTex, vWorldPos.xy * 0.011).rgb;
        vec3 det = dX * blendW.x + dY * blendW.y + dZ * blendW.z;

        // Secondary fine close-up rock grit
        float micro = texture2D(uDetailTex, vWorldPos.xz * 0.045 + vWorldPos.y * 0.025).r;

        // Stratified cliff rock + dark crevice shading
        float strata = sin(vWorldPos.y * 0.16 + det.r * 5.2) * 0.5 + 0.5;
        float crevice = smoothstep(0.22, 0.78, det.r * 0.65 + micro * 0.45);
        vec3 rock = uRockColor * (0.58 + 0.48 * strata) * (0.68 + 0.52 * crevice);

        // Slope + altitude blend for emerald moss / alpine snow with crisp micro-grain
        float slope = smoothstep(0.54, 0.83, N.y + (det.g - 0.5) * 0.28);
        float altMask = smoothstep(uCloudY + 22.0, uCloudY + 135.0, vWorldPos.y);
        vec3 topCol = uTopColor * (0.82 + 0.34 * det.g);
        // Subtle snow / dew sparkle on sunlit top surfaces
        float specSparkle = pow(max(dot(reflect(-L, N), V), 0.0), 18.0) * smoothstep(0.65, 0.95, micro) * 0.35;
        vec3 albedo = mix(rock, topCol, slope * (0.45 + 0.55 * altMask));

        // Key sunlight / moonlight + sky hemisphere ambient + soft rim
        float ndl = max(dot(N, L) + (det.r - 0.5) * 0.18, 0.0);
        float wrap = max(0.0, (dot(N, L) + 0.35) / 1.35);
        vec3 hemi = mix(uHorizon * 0.38, uHorizon * 0.92, N.y * 0.5 + 0.5);
        vec3 col = albedo * (hemi * 0.65 + uSunColor * (ndl * 0.85 + wrap * 0.18)) + uSunColor * specSparkle * slope;

        // Rim atmospheric sheen on ridge silhouettes
        float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * max(0.0, dot(V, -L) * 0.5 + 0.5);
        col += uSunColor * rim * 0.24;

        // Soft cloud-deck mist hugging the mountain base
        float baseMist = 1.0 - smoothstep(uCloudY - 35.0, uCloudY + 55.0, vWorldPos.y);
        col = mix(col, mix(uHorizon, vec3(0.94, 0.97, 1.0), 0.45), baseMist * 0.72);

        // Aerial perspective distance scattering
        col = aerate(col, vWorldPos, uEyePos, L, uHorizon, uSunColor);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * 4. Animated Parabolic Waterfall Shader (Multi-speed Foam Texture + Mist + Rim Glow).
 */
export function createWaterfallMaterial(sunDir, detailTex) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone() },
      uSunColor: { value: new THREE.Color(0xffe7b3) },
      uDetailTex: { value: detailTex },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      void main() {
        vUv = uv;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform sampler2D uDetailTex;
      varying vec2 vUv;
      varying vec3 vNormal;

      void main() {
        float fall = 1.0 - vUv.y;
        vec3 t1 = texture2D(uDetailTex, vec2(vUv.x * 2.4, fall * 2.2 - uTime * 0.95)).rgb;
        vec3 t2 = texture2D(uDetailTex, vec2(vUv.x * 5.2 + 0.31, fall * 4.5 - uTime * 1.65)).rgb;
        float strands = smoothstep(0.28, 0.78, t1.b * 0.62 + t2.b * 0.52);
        float bubble = smoothstep(0.45, 0.85, t2.g * 0.7 + t1.r * 0.4);

        float edgeX = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
        float topLip = smoothstep(0.0, 0.08, fall);
        float bottomMist = 1.0 - smoothstep(0.72, 1.0, fall);

        vec3 waterCol = mix(vec3(0.2, 0.5, 0.66), vec3(0.95, 0.99, 1.0), 0.3 + strands * 0.55 + bubble * 0.35);
        waterCol += uSunColor * (0.18 + strands * 0.24 + bubble * 0.15);

        float alpha = edgeX * topLip * bottomMist * (0.44 + 0.54 * strands);
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(waterCol, alpha);
      }
    `,
  });
}
