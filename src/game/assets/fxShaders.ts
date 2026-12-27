import * as THREE from 'three';

export interface VolumetricBeamOptions {
  color: number;
  opacity: number;
  waterClip?: boolean;
  waterY?: number;
}

/**
 * Shared volumetric flashlight beam ShaderMaterial:
 * - Soft radial Fresnel edge fade so cone silhouette never shows hard glass edges
 * - Smooth axial fade near emitter tip and smoothly to zero at far end (vUv.y: 1 = tip, 0 = base)
 * - Optional soft water-surface clip so beams on the pool cover terminate smoothly on the water
 */
export function createVolumetricBeamMaterial(options: VolumetricBeamOptions): THREE.ShaderMaterial {
  const { color, opacity, waterClip = false, waterY = -0.22 } = options;

  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uWaterClip: { value: waterClip ? 1.0 : 0.0 },
      uWaterY: { value: waterY },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        vec4 mvPosition = viewMatrix * worldPosition;
        vViewPos = -mvPosition.xyz;
        vViewNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uWaterClip;
      uniform float uWaterY;

      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vViewNormal);
        vec3 V = normalize(vViewPos);

        // Soft volumetric edge fade (zero hard silhouette edges)
        float ndotv = abs(dot(N, V));
        float edgeFade = pow(clamp(ndotv, 0.0, 1.0), 1.85);

        // Axial fade: ConeGeometry uv.y = 1.0 at apex/tip, 0.0 at far base
        float farFade = pow(smoothstep(0.0, 0.85, vUv.y), 1.35);
        float tipFade = smoothstep(1.0, 0.91, vUv.y);
        float coreBoost = 0.65 + 0.55 * smoothstep(0.35, 0.95, vUv.y);

        // Soft clip on water surface when enabled
        float waterMask = mix(1.0, smoothstep(uWaterY - 0.04, uWaterY + 0.24, vWorldPos.y), uWaterClip);

        float alpha = uOpacity * edgeFade * farFade * tipFade * coreBoost * waterMask;
        if (alpha < 0.001) discard;

        gl_FragColor = vec4(uColor * (0.9 + 0.35 * vUv.y), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

export function setBeamMaterialOpacity(material: THREE.Material | THREE.Material[], opacity: number): void {
  const mat = Array.isArray(material) ? material[0] : material;
  if (mat instanceof THREE.ShaderMaterial && mat.uniforms.uOpacity) {
    mat.uniforms.uOpacity.value = Math.max(0, opacity);
  } else if ('opacity' in mat && typeof mat.opacity === 'number') {
    mat.opacity = Math.max(0, opacity);
  }
}

export interface SoftSporeOptions {
  map: THREE.Texture;
  color: number;
  size: number;
  opacity: number;
  maxPointSize?: number;
  nearFadeStart?: number;
  nearFadeEnd?: number;
  farFadeStart?: number;
  farFadeEnd?: number;
}

/**
 * Custom Points ShaderMaterial that clamps screen-space point size and fades particles
 * near the camera so drifting ash/spores never turn into giant blobs.
 */
export function createSoftSporeMaterial(options: SoftSporeOptions): THREE.ShaderMaterial {
  const {
    map,
    color,
    size,
    opacity,
    maxPointSize = 15.0,
    nearFadeStart = 0.75,
    nearFadeEnd = 2.6,
    farFadeStart = 22.0,
    farFadeEnd = 42.0,
  } = options;

  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uColor: { value: new THREE.Color(color) },
      uSize: { value: size },
      uOpacity: { value: opacity },
      uPixelRatio: { value: 1.0 },
      uMaxPointSize: { value: maxPointSize },
      uNearFadeStart: { value: nearFadeStart },
      uNearFadeEnd: { value: nearFadeEnd },
      uFarFadeStart: { value: farFadeStart },
      uFarFadeEnd: { value: farFadeEnd },
    },
    vertexShader: /* glsl */ `
      uniform float uSize;
      uniform float uPixelRatio;
      uniform float uMaxPointSize;
      uniform float uNearFadeStart;
      uniform float uNearFadeEnd;
      uniform float uFarFadeStart;
      uniform float uFarFadeEnd;

      varying float vDistanceFade;

      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(0.05, -mvPosition.z);

        float nearFade = smoothstep(uNearFadeStart, uNearFadeEnd, dist);
        float farFade = 1.0 - smoothstep(uFarFadeStart, uFarFadeEnd, dist);
        vDistanceFade = nearFade * farFade;

        float rawSize = uSize * (300.0 * uPixelRatio / dist);
        gl_PointSize = clamp(rawSize, 1.25, uMaxPointSize * uPixelRatio);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uColor;
      uniform float uOpacity;

      varying float vDistanceFade;

      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float alpha = tex.a * uOpacity * vDistanceFade;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(uColor * tex.rgb, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

export function setSoftSporeOpacity(material: THREE.Material | THREE.Material[], opacity: number): void {
  const mat = Array.isArray(material) ? material[0] : material;
  if (mat instanceof THREE.ShaderMaterial && mat.uniforms.uOpacity) {
    mat.uniforms.uOpacity.value = Math.max(0, opacity);
  }
}

export function setSoftSporePixelRatio(material: THREE.Material | THREE.Material[], pixelRatio: number): void {
  const mat = Array.isArray(material) ? material[0] : material;
  if (mat instanceof THREE.ShaderMaterial && mat.uniforms.uPixelRatio) {
    mat.uniforms.uPixelRatio.value = Math.max(0.75, pixelRatio);
  }
}

export interface PoolWaterUniforms {
  uTime: { value: number };
  uChurn: { value: number };
  uLampFactor: { value: number };
  uWaterDarkness: { value: number };
  uEmergencyIntensity: { value: number };
  uDaylight: { value: number };
}

/**
 * Enhances the pool water MeshStandardMaterial with:
 * - Fine multi-directional procedural micro-ripples & perturbed normals
 * - Grazing-angle Fresnel sheen (keeps steep views transparent for clear demon/cat reflections)
 * - Crisp animated specular glints from the 4 overhead pool lamps + shack red emergency light (night)
 *   or warm summer sun sparkles & turquoise sky reflection (daylight)
 */
export function enhancePoolWaterMaterial(waterMat: THREE.MeshStandardMaterial): PoolWaterUniforms {
  const uniforms: PoolWaterUniforms = {
    uTime: { value: 0 },
    uChurn: { value: 0.4 },
    uLampFactor: { value: 1.0 },
    uWaterDarkness: { value: 0.0 },
    uEmergencyIntensity: { value: 0.2 },
    uDaylight: { value: 0.0 },
  };

  waterMat.customProgramCacheKey = () => 'umbral84_pool_water_v2';
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uChurn = uniforms.uChurn;
    shader.uniforms.uLampFactor = uniforms.uLampFactor;
    shader.uniforms.uWaterDarkness = uniforms.uWaterDarkness;
    shader.uniforms.uEmergencyIntensity = uniforms.uEmergencyIntensity;
    shader.uniforms.uDaylight = uniforms.uDaylight;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vWaterWorldPos;
        `,
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uTime;
        uniform float uChurn;
        uniform float uLampFactor;
        uniform float uWaterDarkness;
        uniform float uEmergencyIntensity;
        uniform float uDaylight;
        varying vec3 vWaterWorldPos;

        vec3 evalWaterRippleNormal(vec2 p, float t, float amp) {
          float s1 = cos(p.x * 3.4 + p.y * 1.9 + t * 1.85);
          float s2 = cos(p.x * -2.7 + p.y * 4.1 - t * 2.15);
          float s3 = cos(p.x * 6.8 - p.y * 5.2 + t * 2.9);
          float s4 = sin(p.x * 9.5 + p.y * 8.2 - t * 3.4);

          float dHx = (s1 * 0.045 - s2 * 0.036 + s3 * 0.022 + s4 * 0.012) * amp;
          float dHz = (s1 * 0.025 + s2 * 0.052 - s3 * 0.018 + s4 * 0.011) * amp;
          return normalize(vec3(-dHx, 1.0, -dHz));
        }

        float lampGlint(vec3 worldPos, vec3 N, vec3 V, vec3 lightPos, float power) {
          vec3 L = normalize(lightPos - worldPos);
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), power);
          float dist = length(lightPos - worldPos);
          float atten = 1.0 / (1.0 + dist * dist * 0.022);
          return spec * atten;
        }
        `,
      )
      .replace(
        '#include <dithering_fragment>',
        /* glsl */ `
        {
          vec3 viewVec = normalize(cameraPosition - vWaterWorldPos);
          float rippleAmp = mix(0.65, 1.55, clamp(uChurn * 0.65, 0.0, 1.0));
          vec3 rN = evalWaterRippleNormal(vWaterWorldPos.xz, uTime, rippleAmp);
          if (!gl_FrontFacing) rN = -rN;

          // Fresnel grazing reflection (stronger at low angles, clear when looking down)
          float ndotv = clamp(abs(dot(rN, viewVec)), 0.0, 1.0);
          float fresnel = pow(1.0 - ndotv, 3.1);

          // Sky reflection color: cool night-sky vs clear summer afternoon sky
          vec3 nightSkyRefl = mix(vec3(0.14, 0.30, 0.46), vec3(0.03, 0.06, 0.11), uWaterDarkness);
          vec3 daySkyRefl = mix(vec3(0.36, 0.72, 0.90), vec3(0.10, 0.24, 0.36), uWaterDarkness);
          vec3 skyReflColor = mix(nightSkyRefl, daySkyRefl, uDaylight);
          float subtleRipples = (rN.x * 0.5 + rN.z * 0.5) * 0.08 * (1.0 - uWaterDarkness * 0.6);

          // 4 overhead pool lamps specular glints on water ripples (night)
          float lampSpec = 0.0;
          lampSpec += lampGlint(vWaterWorldPos, rN, viewVec, vec3(-5.85, 4.75, -6.5), 72.0);
          lampSpec += lampGlint(vWaterWorldPos, rN, viewVec, vec3( 5.85, 4.75, -6.5), 72.0);
          lampSpec += lampGlint(vWaterWorldPos, rN, viewVec, vec3(-5.85, 4.75,  6.5), 72.0);
          lampSpec += lampGlint(vWaterWorldPos, rN, viewVec, vec3( 5.85, 4.75,  6.5), 72.0);

          float lampBroad = 0.0;
          lampBroad += lampGlint(vWaterWorldPos, rN, viewVec, vec3(-5.85, 4.75, -6.5), 14.0);
          lampBroad += lampGlint(vWaterWorldPos, rN, viewVec, vec3( 5.85, 4.75, -6.5), 14.0);
          lampBroad += lampGlint(vWaterWorldPos, rN, viewVec, vec3(-5.85, 4.75,  6.5), 14.0);
          lampBroad += lampGlint(vWaterWorldPos, rN, viewVec, vec3( 5.85, 4.75,  6.5), 14.0);

          // Lifeguard shack red light shimmer
          float redSpec = lampGlint(vWaterWorldPos, rN, viewVec, vec3(-7.4, 2.35, -1.9), 42.0);
          float redBroad = lampGlint(vWaterWorldPos, rN, viewVec, vec3(-7.4, 2.35, -1.9), 10.0);

          float lampScale = clamp(uLampFactor, 0.0, 1.5);
          vec3 glintColor = vec3(0.76, 0.92, 1.0) * (lampSpec * 1.15 + lampBroad * 0.22) * lampScale;
          vec3 redGlint = vec3(0.95, 0.22, 0.22) * (redSpec * 0.55 + redBroad * 0.14) * clamp(uEmergencyIntensity * 0.3, 0.0, 1.2);

          // Afternoon sun sparkle on daytime turquoise water (kept below bloom threshold)
          vec3 sunDir = normalize(vec3(20.0, 26.0, 14.0));
          vec3 sunH = normalize(sunDir + viewVec);
          float sunSpec = pow(max(dot(rN, sunH), 0.0), 86.0) * uDaylight * (1.0 - uWaterDarkness * 0.45);
          float sunBroad = pow(max(dot(rN, sunH), 0.0), 14.0) * uDaylight * (1.0 - uWaterDarkness * 0.35);
          vec3 sunGlint = vec3(0.92, 0.94, 0.86) * (sunSpec * 0.52 + sunBroad * 0.11);

          // Subtle luminous water-edge contact line along pool tile rim
          float edgeX = smoothstep(4.55, 4.98, abs(vWaterWorldPos.x));
          float edgeZ = smoothstep(7.55, 7.98, abs(vWaterWorldPos.z));
          float edgeStrength = mix(0.14 * lampScale + 0.03, 0.20, uDaylight);
          float edgeLine = max(edgeX, edgeZ) * edgeStrength * (1.0 - uWaterDarkness * 0.75);
          vec3 edgeTint = mix(vec3(0.32, 0.66, 0.85), vec3(0.55, 0.86, 0.92), uDaylight);

          gl_FragColor.rgb += skyReflColor * (fresnel * mix(0.62, 0.48, uDaylight) + max(0.0, subtleRipples));
          gl_FragColor.rgb += glintColor + redGlint + sunGlint + edgeTint * edgeLine;

          float glintAlpha = clamp((lampSpec * 0.35 * lampScale) + (redSpec * 0.18) + (sunSpec * 0.22), 0.0, 0.35);
          gl_FragColor.a = clamp(gl_FragColor.a + fresnel * mix(0.22, 0.18, uDaylight) + glintAlpha, 0.0, 0.96);
        }
        #include <dithering_fragment>
        `,
      );
  };
  waterMat.needsUpdate = true;

  return uniforms;
}

export interface PoolCausticsUniforms {
  uTime: { value: number };
  uCausticsStrength: { value: number };
  uDaylight: { value: number };
}

/**
 * Adds soft animated underwater caustics to pool basin walls & floor below y = -0.22.
 * Attenuates smoothly to zero as darkness rises or pool lights switch off.
 */
export function enhancePoolCausticsMaterial(
  mat: THREE.MeshStandardMaterial,
  cacheKey: string,
): PoolCausticsUniforms {
  const uniforms: PoolCausticsUniforms = {
    uTime: { value: 0 },
    uCausticsStrength: { value: 0.45 },
    uDaylight: { value: 0.0 },
  };

  mat.customProgramCacheKey = () => `${cacheKey}_v2`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uCausticsStrength = uniforms.uCausticsStrength;
    shader.uniforms.uDaylight = uniforms.uDaylight;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vCausticWorldPos;
        `,
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vCausticWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uTime;
        uniform float uCausticsStrength;
        uniform float uDaylight;
        varying vec3 vCausticWorldPos;

        float evalCaustics(vec3 wp, float t) {
          vec2 uv = wp.xz * 0.72 + vec2(wp.y * 0.45, -wp.y * 0.35);
          float a = sin(uv.x * 2.6 + t * 1.35 + sin(uv.y * 2.1 - t * 1.1));
          float b = sin(uv.y * 2.9 - t * 1.25 + cos(uv.x * 2.4 + t * 0.95));
          float c = sin((uv.x + uv.y) * 2.0 + t * 1.6);
          float pattern = (a + b + c) / 3.0;
          return pow(clamp(pattern * 0.5 + 0.5, 0.0, 1.0), 3.2);
        }
        `,
      )
      .replace(
        '#include <dithering_fragment>',
        /* glsl */ `
        {
          float subMask = smoothstep(-0.20, -0.45, vCausticWorldPos.y);
          if (subMask > 0.001 && uCausticsStrength > 0.001) {
            float c = evalCaustics(vCausticWorldPos, uTime);
            float depthFade = mix(0.65, 1.0, smoothstep(-2.4, -0.5, vCausticWorldPos.y));
            vec3 causticTint = mix(vec3(0.24, 0.78, 0.96), vec3(0.72, 0.94, 0.96), uDaylight);
            vec3 causticColor = causticTint * c * uCausticsStrength * subMask * depthFade;
            gl_FragColor.rgb += causticColor;
          }
        }
        #include <dithering_fragment>
        `,
      );
  };
  mat.needsUpdate = true;

  return uniforms;
}
