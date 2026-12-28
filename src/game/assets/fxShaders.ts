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
  uTitleMode: { value: number };
  uTitleLampFactor: { value: number };
}

/**
 * Enhances the pool water MeshStandardMaterial with:
 * - Fine multi-directional procedural micro-ripples & perturbed normals
 * - Grazing-angle Fresnel sheen (keeps steep views transparent for clear demon/cat reflections)
 * - Crisp animated specular glints from the 4 overhead pool lamps + shack red emergency light (night)
 *   or warm summer sun sparkles & turquoise sky reflection (daylight)
 * - Optional title-cover mirror mode (uTitleMode = 1): deep midnight blue-black, slow mirror ripples,
 *   no lamp/red washes, single narrow moonlight streak away from the left menu, scaled by uTitleLampFactor.
 */
export function enhancePoolWaterMaterial(waterMat: THREE.MeshStandardMaterial): PoolWaterUniforms {
  const uniforms: PoolWaterUniforms = {
    uTime: { value: 0 },
    uChurn: { value: 0.4 },
    uLampFactor: { value: 1.0 },
    uWaterDarkness: { value: 0.0 },
    uEmergencyIntensity: { value: 0.2 },
    uDaylight: { value: 0.0 },
    uTitleMode: { value: 0.0 },
    uTitleLampFactor: { value: 1.0 },
  };

  waterMat.customProgramCacheKey = () => 'umbral84_pool_water_v4';
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uChurn = uniforms.uChurn;
    shader.uniforms.uLampFactor = uniforms.uLampFactor;
    shader.uniforms.uWaterDarkness = uniforms.uWaterDarkness;
    shader.uniforms.uEmergencyIntensity = uniforms.uEmergencyIntensity;
    shader.uniforms.uDaylight = uniforms.uDaylight;
    shader.uniforms.uTitleMode = uniforms.uTitleMode;
    shader.uniforms.uTitleLampFactor = uniforms.uTitleLampFactor;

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
        uniform float uTitleMode;
        uniform float uTitleLampFactor;
        varying vec3 vWaterWorldPos;

        vec3 evalWaterRippleNormal(vec2 p, float t, float amp) {
          float s1 = cos(p.x * 3.2 + p.y * 1.85 + t * 2.05);
          float s2 = cos(p.x * -2.6 + p.y * 3.9 - t * 2.35);
          float s3 = cos(p.x * 6.4 - p.y * 5.0 + t * 3.15);
          float s4 = sin(p.x * 9.8 + p.y * 8.4 - t * 3.7);
          float s5 = cos(length(p - vec2(0.2, 0.3)) * 5.6 - t * 3.6);

          float dHx = (s1 * 0.056 - s2 * 0.046 + s3 * 0.028 + s4 * 0.016 + s5 * 0.020) * amp;
          float dHz = (s1 * 0.032 + s2 * 0.064 - s3 * 0.024 + s4 * 0.015 + s5 * 0.020) * amp;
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
          if (uTitleMode > 0.5) {
            // Cover mirror mode: ignore PBR direct specular from moonLight/coldBackRim/flashlight
            // so zero burned white spots or bloom bleed can appear on the water.
            vec3 rN = evalWaterRippleNormal(vWaterWorldPos.xz, uTime * 0.2, 0.22);
            if (!gl_FrontFacing) rN = -rN;

            float ndotv = clamp(abs(dot(rN, viewVec)), 0.0, 1.0);
            float fresnel = pow(1.0 - ndotv, 4.0);

            // One narrow, dim, soft moonlight streak far from the menu & clear of the cat
            float moonMaskX = exp(-pow((vWaterWorldPos.x - 2.75) / 0.40, 2.0));
            float moonMaskZ = smoothstep(-7.9, -4.6, vWaterWorldPos.z) * (1.0 - smoothstep(-0.2, 4.6, vWaterWorldPos.z));
            float moonRipple = 0.58 + 0.42 * sin(vWaterWorldPos.z * 7.8 - uTime * 0.55 + rN.x * 14.0);
            vec3 moonStreak = vec3(0.32, 0.48, 0.72) * (moonMaskX * moonMaskZ * moonRipple * 0.34);

            // Subtle dim spot beside the reflection suggesting the cat's lowered flashlight (no glare)
            float flashDist2 = dot(vWaterWorldPos.xz - vec2(0.88, -5.85), vWaterWorldPos.xz - vec2(0.88, -5.85));
            vec3 flashSpot = vec3(0.14, 0.22, 0.34) * (exp(-flashDist2 / 0.55) * 0.36);

            // Very faint pool rim contour
            float edgeX = smoothstep(4.7, 4.98, abs(vWaterWorldPos.x));
            float edgeZ = smoothstep(7.7, 7.98, abs(vWaterWorldPos.z));
            float edgeRim = max(edgeX, edgeZ) * 0.045;

            vec3 mirrorBase = vec3(0.003, 0.009, 0.024);
            vec3 reflTint = vec3(0.018, 0.042, 0.088) * fresnel;
            vec3 litMirror = (reflTint + moonStreak + flashSpot + vec3(0.07, 0.14, 0.26) * edgeRim) * clamp(uTitleLampFactor, 0.0, 1.0);
            gl_FragColor.rgb = clamp(mirrorBase + litMirror, vec3(0.0), vec3(0.30));
            gl_FragColor.a = clamp(gl_FragColor.a + (fresnel * 0.10 + moonMaskX * moonMaskZ * 0.08 + exp(-flashDist2 / 0.55) * 0.05) * clamp(uTitleLampFactor, 0.0, 1.0), 0.0, 0.54);
          } else {
            float rippleAmp = mix(0.75, 1.65, clamp(uChurn * 0.68, 0.0, 1.0)) * mix(1.0, 1.48, uDaylight);
            vec3 rN = evalWaterRippleNormal(vWaterWorldPos.xz, uTime, rippleAmp);
            if (!gl_FrontFacing) rN = -rN;

            // Fresnel grazing reflection (stronger at low angles, clear when looking down)
            float ndotv = clamp(abs(dot(rN, viewVec)), 0.0, 1.0);
            float fresnel = pow(1.0 - ndotv, 2.8);

            // Sky reflection color: cool night-sky vs clear turquoise summer afternoon sky
            vec3 nightSkyRefl = mix(vec3(0.14, 0.30, 0.46), vec3(0.03, 0.06, 0.11), uWaterDarkness);
            vec3 daySkyRefl = mix(vec3(0.16, 0.78, 0.90), vec3(0.06, 0.22, 0.34), uWaterDarkness);
            vec3 skyReflColor = mix(nightSkyRefl, daySkyRefl, uDaylight);
            float subtleRipples = (rN.x * 0.55 + rN.z * 0.45) * mix(0.08, 0.22, uDaylight) * (1.0 - uWaterDarkness * 0.65);

            // 4 overhead pool lamps specular glints on water ripples (night, aligned with relocated corner poles)
            float lampSpec = 0.0;
            lampSpec += lampGlint(vWaterWorldPos, rN, viewVec, vec3(-7.45, 4.75, -8.8), 72.0);
            lampSpec += lampGlint(vWaterWorldPos, rN, viewVec, vec3( 7.45, 4.75, -8.8), 72.0);
            lampSpec += lampGlint(vWaterWorldPos, rN, viewVec, vec3(-7.65, 4.75,  9.4), 72.0);
            lampSpec += lampGlint(vWaterWorldPos, rN, viewVec, vec3( 7.65, 4.75,  9.4), 72.0);

            float lampBroad = 0.0;
            lampBroad += lampGlint(vWaterWorldPos, rN, viewVec, vec3(-7.45, 4.75, -8.8), 14.0);
            lampBroad += lampGlint(vWaterWorldPos, rN, viewVec, vec3( 7.45, 4.75, -8.8), 14.0);
            lampBroad += lampGlint(vWaterWorldPos, rN, viewVec, vec3(-7.65, 4.75,  9.4), 14.0);
            lampBroad += lampGlint(vWaterWorldPos, rN, viewVec, vec3( 7.65, 4.75,  9.4), 14.0);

            // Lifeguard shack red light shimmer
            float redSpec = lampGlint(vWaterWorldPos, rN, viewVec, vec3(-7.4, 2.35, -1.9), 42.0);
            float redBroad = lampGlint(vWaterWorldPos, rN, viewVec, vec3(-7.4, 2.35, -1.9), 10.0);

            float lampScale = clamp(uLampFactor, 0.0, 1.5);
            vec3 glintColor = vec3(0.76, 0.92, 1.0) * (lampSpec * 1.15 + lampBroad * 0.22) * lampScale;
            vec3 redGlint = vec3(0.95, 0.22, 0.22) * (redSpec * 0.55 + redBroad * 0.14) * clamp(uEmergencyIntensity * 0.3, 0.0, 1.2);

            // Crisp afternoon sun glints & shimmering wave crests on daytime turquoise water
            vec3 sunDir = normalize(vec3(24.0, 21.0, 15.0));
            vec3 sunH = normalize(sunDir + viewVec);
            float sunSpec = pow(max(dot(rN, sunH), 0.0), 68.0) * uDaylight * (1.0 - uWaterDarkness * 0.45);
            float sunSharp = pow(max(dot(rN, sunH), 0.0), 210.0) * uDaylight * (1.0 - uWaterDarkness * 0.5);
            float sunBroad = pow(max(dot(rN, sunH), 0.0), 12.0) * uDaylight * (1.0 - uWaterDarkness * 0.35);
            float waveCrest = smoothstep(0.055, 0.16, rN.x * 0.65 + rN.z * 0.65) * uDaylight * (1.0 - uWaterDarkness * 0.65);
            vec3 sunGlint = vec3(1.0, 0.98, 0.88) * (sunSharp * 0.85 + sunSpec * 0.56 + sunBroad * 0.16)
                          + vec3(0.32, 0.90, 0.96) * (waveCrest * 0.26);

            // Crisp animated waterline foam/meniscus where the water meets all 4 pool walls
            float edgeWave = sin(vWaterWorldPos.x * 2.4 + vWaterWorldPos.z * 2.1 + uTime * 2.6) * 0.055;
            float edgeX = smoothstep(4.48 + edgeWave, 4.96, abs(vWaterWorldPos.x));
            float edgeZ = smoothstep(7.48 + edgeWave, 7.96, abs(vWaterWorldPos.z));
            float edgeRim = max(edgeX, edgeZ);
            float edgeInner = max(
              smoothstep(4.22 + edgeWave, 4.78, abs(vWaterWorldPos.x)),
              smoothstep(7.22 + edgeWave, 7.78, abs(vWaterWorldPos.z))
            );
            float edgeStrength = mix(0.14 * lampScale + 0.03, 0.52, uDaylight);
            float edgeLine = (edgeRim * 0.85 + edgeInner * 0.25) * edgeStrength * (1.0 - uWaterDarkness * 0.72);
            vec3 edgeTint = mix(vec3(0.32, 0.66, 0.85), vec3(0.78, 0.97, 1.0), uDaylight);

            gl_FragColor.rgb += skyReflColor * (fresnel * mix(0.62, 0.44, uDaylight) + max(0.0, subtleRipples));
            gl_FragColor.rgb += glintColor + redGlint + sunGlint + edgeTint * edgeLine;

            float glintAlpha = clamp(
              (lampSpec * 0.35 * lampScale) + (redSpec * 0.18) + (sunSpec * 0.26) + (sunSharp * 0.24) + (edgeRim * 0.24 * uDaylight),
              0.0,
              0.42
            );
            gl_FragColor.a = clamp(gl_FragColor.a + fresnel * mix(0.22, 0.18, uDaylight) + glintAlpha, 0.0, 0.96);
          }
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
  uWaterLevelY: { value: number };
  uWaterEnabled: { value: number };
}

/**
 * Adds soft animated underwater caustics to pool basin walls & floor below uWaterLevelY (default -0.22).
 * Attenuates smoothly to zero as darkness rises, pool lights switch off, or water is hidden.
 */
export function enhancePoolCausticsMaterial(
  mat: THREE.MeshStandardMaterial,
  cacheKey: string,
): PoolCausticsUniforms {
  const uniforms: PoolCausticsUniforms = {
    uTime: { value: 0 },
    uCausticsStrength: { value: 0.45 },
    uDaylight: { value: 0.0 },
    uWaterLevelY: { value: -0.22 },
    uWaterEnabled: { value: 1.0 },
  };

  mat.customProgramCacheKey = () => `${cacheKey}_v4`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uCausticsStrength = uniforms.uCausticsStrength;
    shader.uniforms.uDaylight = uniforms.uDaylight;
    shader.uniforms.uWaterLevelY = uniforms.uWaterLevelY;
    shader.uniforms.uWaterEnabled = uniforms.uWaterEnabled;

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
        uniform float uWaterLevelY;
        uniform float uWaterEnabled;
        varying vec3 vCausticWorldPos;

        float evalCaustics(vec3 wp, float t) {
          vec2 uv = wp.xz * 0.72 + vec2(wp.y * 0.45, -wp.y * 0.35);
          float a = sin(uv.x * 2.6 + t * 1.35 + sin(uv.y * 2.1 - t * 1.1));
          float b = sin(uv.y * 2.9 - t * 1.25 + cos(uv.x * 2.4 + t * 0.95));
          float c = sin((uv.x + uv.y) * 2.0 + t * 1.6);
          float pattern = (a + b + c) / 3.0;
          return pow(clamp(pattern * 0.5 + 0.5, 0.0, 1.0), 3.0);
        }
        `,
      )
      .replace(
        '#include <dithering_fragment>',
        /* glsl */ `
        if (uWaterEnabled > 0.001) {
          float waveY = uWaterLevelY + (sin(vCausticWorldPos.x * 1.6 + uTime * 2.3) * 0.032 + cos(vCausticWorldPos.z * 1.3 - uTime * 1.9) * 0.028) * mix(0.4, 1.0, uDaylight);
          float subMask = smoothstep(waveY + 0.02, waveY - 0.14, vCausticWorldPos.y);

          // Daylight underwater turquoise tint + wet-tile rim + crisp luminous waterline along pool walls
          if (uDaylight > 0.01) {
            float wetBand = smoothstep(waveY + 0.16, waveY + 0.02, vCausticWorldPos.y) * (1.0 - subMask);
            gl_FragColor.rgb *= mix(1.0, 0.80, wetBand * uDaylight * uWaterEnabled);
            gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.44, 0.88, 0.96), subMask * 0.52 * uDaylight * uWaterEnabled);
            float meniscus = exp(-pow((vCausticWorldPos.y - waveY) * 22.0, 2.0));
            gl_FragColor.rgb += vec3(0.55, 0.92, 0.98) * meniscus * 0.42 * uDaylight * uWaterEnabled * clamp(uCausticsStrength * 1.5, 0.25, 1.0);
          }

          if (subMask > 0.001 && uCausticsStrength > 0.001) {
            float c = evalCaustics(vCausticWorldPos, uTime);
            float depthFade = mix(0.68, 1.0, smoothstep(-2.4, -0.45, vCausticWorldPos.y));
            vec3 causticTint = mix(vec3(0.24, 0.78, 0.96), vec3(0.68, 0.96, 1.0), uDaylight);
            vec3 causticColor = causticTint * c * uCausticsStrength * subMask * depthFade * uWaterEnabled;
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
