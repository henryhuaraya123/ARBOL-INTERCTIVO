import { useState, useMemo, useRef, useEffect, Suspense, useCallback } from 'react';
import { Canvas, useFrame, extend } from '@react-three/fiber';
import {
  OrbitControls,
  Environment,
  PerspectiveCamera,
  shaderMaterial,
  Float,
  Stars,
  Sparkles,
  useTexture
} from '@react-three/drei';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import { MathUtils } from 'three';
import * as random from 'maath/random';
import { GestureRecognizer, FilesetResolver, DrawingUtils } from "@mediapipe/tasks-vision";



// --- Generación DINÁMICA de fotos --- 
const photoModules = import.meta.glob('./photos/*.{jpg,jpeg,png,webp,JPG,JPEG}', { eager: true });

const bodyPhotoPaths = Object.keys(photoModules)
  .sort((a, b) => {
    if (a.toLowerCase().includes('top.jpg')) return -1;
    if (b.toLowerCase().includes('top.jpg')) return 1;
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  })
  .map(path => {
    const mod = photoModules[path] as any;
    return mod.default || mod;
  })
  .filter(Boolean); // Ensure no undefined paths

// --- 视觉配置 ---
const CONFIG = {
  colors: {
    emerald: '#004225', // 纯正祖母绿
    gold: '#FFD700',
    silver: '#ECEFF1',
    red: '#D32F2F',
    green: '#2E7D32',
    white: '#FFFFFF',   // 纯白色
    warmLight: '#FFD54F',
    lights: ['#FF0000', '#00FF00', '#0000FF', '#FFFF00'], // 彩灯
    // 拍立得边框颜色池 (复古柔和色系)
    borders: ['#FFFAF0', '#F0E68C', '#E6E6FA', '#FFB6C1', '#98FB98', '#87CEFA', '#FFDAB9'],
    // 圣诞元素颜色
    giftColors: ['#D32F2F', '#FFD700', '#1976D2', '#2E7D32'],
    candyColors: ['#FF0000', '#FFFFFF']
  },
  counts: {
    foliage: 15000,
    ornaments: 300,   // 拍立得照片数量
    elements: 200,    // 圣诞元素数量
    lights: 400       // 彩灯数量
  },
  tree: { height: 22, radius: 9 }, // 树体尺寸
  photos: {
    body: bodyPhotoPaths
  },
  cameraUrl: 'http://192.168.18.22:4747/video' // Added DroidCam support
};

// --- Shader Material (Foliage) ---
const FoliageMaterial = shaderMaterial(
  { uTime: 0, uColor: new THREE.Color(CONFIG.colors.emerald), uProgress: 0 },
  `uniform float uTime; uniform float uProgress; attribute vec3 aTargetPos; attribute float aRandom;
  varying vec2 vUv; varying float vMix;
  float cubicInOut(float t) { return t < 0.5 ? 4.0 * t * t * t : 0.5 * pow(2.0 * t - 2.0, 3.0) + 1.0; }
  void main() {
    vUv = uv;
    vec3 noise = vec3(sin(uTime * 1.5 + position.x), cos(uTime + position.y), sin(uTime * 1.5 + position.z)) * 0.15;
    float t = cubicInOut(uProgress);
    vec3 finalPos = mix(position, aTargetPos + noise, t);
    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    gl_PointSize = (60.0 * (1.0 + aRandom)) / -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
    vMix = t;
  }`,
  `uniform vec3 uColor; varying float vMix;
  void main() {
    float r = distance(gl_PointCoord, vec2(0.5)); if (r > 0.5) discard;
    vec3 finalColor = mix(uColor * 0.3, uColor * 1.2, vMix);
    gl_FragColor = vec4(finalColor, 1.0);
  }`
);
extend({ FoliageMaterial });

// --- Helper: Tree Shape ---
const getTreePosition = () => {
  const h = CONFIG.tree.height; const rBase = CONFIG.tree.radius;
  const y = (Math.random() * h) - (h / 2); const normalizedY = (y + (h / 2)) / h;
  const currentRadius = rBase * (1 - normalizedY); const theta = Math.random() * Math.PI * 2;
  const r = Math.random() * currentRadius;
  return [r * Math.cos(theta), y, r * Math.sin(theta)];
};

// --- Component: Foliage ---
const Foliage = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const materialRef = useRef<any>(null);
  const { positions, targetPositions, randoms } = useMemo(() => {
    const count = CONFIG.counts.foliage;
    const positions = new Float32Array(count * 3); const targetPositions = new Float32Array(count * 3); const randoms = new Float32Array(count);
    const spherePoints = random.inSphere(new Float32Array(count * 3), { radius: 25 }) as Float32Array;
    for (let i = 0; i < count; i++) {
      positions[i * 3] = spherePoints[i * 3]; positions[i * 3 + 1] = spherePoints[i * 3 + 1]; positions[i * 3 + 2] = spherePoints[i * 3 + 2];
      const [tx, ty, tz] = getTreePosition();
      targetPositions[i * 3] = tx; targetPositions[i * 3 + 1] = ty; targetPositions[i * 3 + 2] = tz;
      randoms[i] = Math.random();
    }
    return { positions, targetPositions, randoms };
  }, []);
  useFrame((rootState, delta) => {
    if (materialRef.current) {
      materialRef.current.uTime = rootState.clock.elapsedTime;
      const targetProgress = state === 'FORMED' ? 1 : 0;
      materialRef.current.uProgress = MathUtils.damp(materialRef.current.uProgress, targetProgress, 1.5, delta);
    }
  });
  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aTargetPos" args={[targetPositions, 3]} />
        <bufferAttribute attach="attributes-aRandom" args={[randoms, 1]} />
      </bufferGeometry>
      {/* @ts-ignore */}
      <foliageMaterial ref={materialRef} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  );
};

// --- Component: Photo Ornaments (Double-Sided Polaroid) ---
const PhotoOrnaments = ({ state, handData }: { state: 'CHAOS' | 'FORMED', handData: any }) => {
  const texturePaths = CONFIG.photos.body;
  // Using object-based useTexture for more reliable mapping
  const textureMap = useTexture(Object.fromEntries(texturePaths.map((path, idx) => [idx, path])));
  const count = CONFIG.counts.ornaments;
  const groupRef = useRef<THREE.Group>(null);

  const borderGeometry = useMemo(() => new THREE.PlaneGeometry(1.2, 1.5), []);
  const photoGeometry = useMemo(() => new THREE.PlaneGeometry(1, 1), []);

  const data = useMemo(() => {
    return new Array(count).fill(0).map((_, i) => {
      const chaosPos = new THREE.Vector3((Math.random() - 0.5) * 70, (Math.random() - 0.5) * 70, (Math.random() - 0.5) * 70);
      const h = CONFIG.tree.height; const y = (Math.random() * h) - (h / 2);
      const rBase = CONFIG.tree.radius;
      const currentRadius = (rBase * (1 - (y + (h / 2)) / h)) + 0.5;
      const theta = Math.random() * Math.PI * 2;
      const targetPos = new THREE.Vector3(currentRadius * Math.cos(theta), y, currentRadius * Math.sin(theta));

      const isBig = Math.random() < 0.2;
      const baseScale = isBig ? 2.2 : 0.8 + Math.random() * 0.6;
      const weight = 0.8 + Math.random() * 1.2;
      const borderColor = CONFIG.colors.borders[Math.floor(Math.random() * CONFIG.colors.borders.length)];

      const rotationSpeed = {
        x: (Math.random() - 0.5) * 1.0,
        y: (Math.random() - 0.5) * 1.0,
        z: (Math.random() - 0.5) * 1.0
      };
      const chaosRotation = new THREE.Euler(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);

      return {
        chaosPos, targetPos, scale: baseScale, weight,
        textureIndex: i % texturePaths.length,
        borderColor,
        currentPos: chaosPos.clone(),
        chaosRotation,
        rotationSpeed,
        wobbleOffset: Math.random() * 10,
        wobbleSpeed: 0.5 + Math.random() * 0.5,
        originalScale: baseScale
      };
    });
  }, [texturePaths, count]);

  // Focused photo logic simplified - handled by parent overlay

  useFrame((stateObj, delta) => {
    if (!groupRef.current) return;
    const isFormed = state === 'FORMED';
    const time = stateObj.clock.elapsedTime;

    groupRef.current.children.forEach((group, i) => {
      const objData = data[i];

      const target = isFormed ? objData.targetPos : objData.chaosPos;
      const targetScale = objData.originalScale;
      const lerpSpeed = isFormed ? 0.8 * objData.weight : 0.5;

      objData.currentPos.lerp(target, delta * lerpSpeed);
      group.position.copy(objData.currentPos);

      const currentScale = group.scale.x;
      const newScale = MathUtils.damp(currentScale, targetScale, 4, delta);
      group.scale.set(newScale, newScale, newScale);

      // Interactive glow with hand
      let extraIntensity = 0;
      if (handData && handData.indexTip) {
        const hX = (handData.indexTip.x - 0.5) * -60;
        const hY = (0.5 - handData.indexTip.y) * 40 - 6;
        const hZ = (handData.indexTip.z - 0.5) * 20;
        const dist = group.position.distanceTo(new THREE.Vector3(hX, hY, hZ));
        if (dist < 12) extraIntensity = (1 - dist / 12) * 6;
      }

      if (isFormed) {
        const targetLookPos = new THREE.Vector3(group.position.x * 2, group.position.y + 0.5, group.position.z * 2);
        group.lookAt(targetLookPos);

        const wobbleX = Math.sin(time * objData.wobbleSpeed + objData.wobbleOffset) * 0.05;
        const wobbleZ = Math.cos(time * objData.wobbleSpeed * 0.8 + objData.wobbleOffset) * 0.05;
        group.rotation.x += wobbleX;
        group.rotation.z += wobbleZ;
      } else {
        group.rotation.x += delta * objData.rotationSpeed.x;
        group.rotation.y += delta * objData.rotationSpeed.y;
        group.rotation.z += delta * objData.rotationSpeed.z;
        // Optionally lerp towards original chaos rotation if needed, but simple increment is usually fine for chaos
      }

      // Update materials
      group.traverse((child) => {
        if ((child as THREE.Mesh).isMesh && (child as THREE.Mesh).material) {
          const mat = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
          if (mat.emissiveMap) { // Only photos have emissiveMap
            mat.emissiveIntensity = 1.0 + extraIntensity;
          }
        }
      });
    });
  });

  // Safety: If no paths, don't render anything
  if (!texturePaths || texturePaths.length === 0) return null;

  return (
    <group ref={groupRef}>
      {data.map((obj, i) => {
        const tex = textureMap[obj.textureIndex] || textureMap[0];
        if (!tex) return null;
        return (
          <group key={i}>
            {/*正面 */}
            <group position={[0, 0, 0.015]}>
              <mesh geometry={photoGeometry}>
                <meshStandardMaterial
                  map={tex}
                  roughness={0.5} metalness={0}
                  emissive={CONFIG.colors.white} emissiveMap={tex} emissiveIntensity={1.5}
                  side={THREE.FrontSide}
                />
              </mesh>
              <mesh geometry={borderGeometry} position={[0, -0.15, -0.01]}>
                <meshStandardMaterial color={obj.borderColor} roughness={0.3} metalness={0.2} side={THREE.FrontSide} />
              </mesh>
            </group>
            {/*背面 */}
            <group position={[0, 0, -0.015]} rotation={[0, Math.PI, 0]}>
              <mesh geometry={photoGeometry}>
                <meshStandardMaterial
                  map={tex}
                  roughness={0.5} metalness={0}
                  emissive={CONFIG.colors.white} emissiveMap={tex} emissiveIntensity={1.5}
                  side={THREE.FrontSide}
                />
              </mesh>
              <mesh geometry={borderGeometry} position={[0, -0.15, -0.01]}>
                <meshStandardMaterial color={obj.borderColor} roughness={0.3} metalness={0.2} side={THREE.FrontSide} />
              </mesh>
            </group>
          </group>
        );
      })}
    </group>
  );
};

// --- Component: Christmas Elements ---
const ChristmasElements = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const count = CONFIG.counts.elements;
  const groupRef = useRef<THREE.Group>(null);

  const boxGeometry = useMemo(() => new THREE.BoxGeometry(0.8, 0.8, 0.8), []);
  const sphereGeometry = useMemo(() => new THREE.SphereGeometry(0.5, 16, 16), []);
  const caneGeometry = useMemo(() => new THREE.CylinderGeometry(0.15, 0.15, 1.2, 8), []);

  const data = useMemo(() => {
    return new Array(count).fill(0).map(() => {
      const chaosPos = new THREE.Vector3((Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60);
      const h = CONFIG.tree.height;
      const y = (Math.random() * h) - (h / 2);
      const rBase = CONFIG.tree.radius;
      const currentRadius = (rBase * (1 - (y + (h / 2)) / h)) * 0.95;
      const theta = Math.random() * Math.PI * 2;

      const targetPos = new THREE.Vector3(currentRadius * Math.cos(theta), y, currentRadius * Math.sin(theta));

      const type = Math.floor(Math.random() * 3);
      let color; let scale = 1;
      if (type === 0) { color = CONFIG.colors.giftColors[Math.floor(Math.random() * CONFIG.colors.giftColors.length)]; scale = 0.8 + Math.random() * 0.4; }
      else if (type === 1) { color = CONFIG.colors.giftColors[Math.floor(Math.random() * CONFIG.colors.giftColors.length)]; scale = 0.6 + Math.random() * 0.4; }
      else { color = Math.random() > 0.5 ? CONFIG.colors.red : CONFIG.colors.white; scale = 0.7 + Math.random() * 0.3; }

      const rotationSpeed = { x: (Math.random() - 0.5) * 2.0, y: (Math.random() - 0.5) * 2.0, z: (Math.random() - 0.5) * 2.0 };
      return { type, chaosPos, targetPos, color, scale, currentPos: chaosPos.clone(), chaosRotation: new THREE.Euler(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI), rotationSpeed };
    });
  }, [boxGeometry, sphereGeometry, caneGeometry]);

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    const isFormed = state === 'FORMED';
    groupRef.current.children.forEach((child, i) => {
      const mesh = child as THREE.Mesh;
      const objData = data[i];
      const target = isFormed ? objData.targetPos : objData.chaosPos;
      objData.currentPos.lerp(target, delta * 1.5);
      mesh.position.copy(objData.currentPos);
      mesh.rotation.x += delta * objData.rotationSpeed.x; mesh.rotation.y += delta * objData.rotationSpeed.y; mesh.rotation.z += delta * objData.rotationSpeed.z;
    });
  });

  return (
    <group ref={groupRef}>
      {data.map((obj, i) => {
        let geometry; if (obj.type === 0) geometry = boxGeometry; else if (obj.type === 1) geometry = sphereGeometry; else geometry = caneGeometry;
        return (<mesh key={i} scale={[obj.scale, obj.scale, obj.scale]} geometry={geometry} rotation={obj.chaosRotation}>
          <meshStandardMaterial color={obj.color} roughness={0.3} metalness={0.4} emissive={obj.color} emissiveIntensity={0.2} />
        </mesh>)
      })}
    </group>
  );
};

// --- Component: Fairy Lights ---
const FairyLights = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const count = CONFIG.counts.lights;
  const groupRef = useRef<THREE.Group>(null);
  const geometry = useMemo(() => new THREE.SphereGeometry(0.8, 8, 8), []);

  const data = useMemo(() => {
    return new Array(count).fill(0).map(() => {
      const chaosPos = new THREE.Vector3((Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60);
      const h = CONFIG.tree.height; const y = (Math.random() * h) - (h / 2); const rBase = CONFIG.tree.radius;
      const currentRadius = (rBase * (1 - (y + (h / 2)) / h)) + 0.3; const theta = Math.random() * Math.PI * 2;
      const targetPos = new THREE.Vector3(currentRadius * Math.cos(theta), y, currentRadius * Math.sin(theta));
      const speed = 2 + Math.random() * 3;
      return { chaosPos, targetPos, speed, currentPos: chaosPos.clone(), timeOffset: Math.random() * 100, colorIndex: Math.floor(Math.random() * 4) };
    });
  }, [count]);

  useFrame((stateObj, delta) => {
    if (!groupRef.current) return;
    const isFormed = state === 'FORMED';
    const time = stateObj.clock.elapsedTime;
    const currentColors = ['#FF0000', '#00FF00', '#0000FF', '#FFFF00'];

    groupRef.current.children.forEach((child, i) => {
      const objData = data[i];
      const target = isFormed ? objData.targetPos : objData.chaosPos;
      objData.currentPos.lerp(target, delta * 2.0);
      const mesh = child as THREE.Mesh;
      mesh.position.copy(objData.currentPos);

      const material = mesh.material as THREE.MeshStandardMaterial;
      const targetColor = new THREE.Color(currentColors[objData.colorIndex]);
      material.color.lerp(targetColor, delta * 2);
      material.emissive.lerp(targetColor, delta * 2);

      const intensity = (Math.sin(time * objData.speed + objData.timeOffset) + 1) / 2;
      material.emissiveIntensity = isFormed ? 3 + intensity * 4 : 0;
    });
  });

  return (
    <group ref={groupRef}>
      {data.map((_, i) => (<mesh key={i} scale={[0.15, 0.15, 0.15]} geometry={geometry}>
        <meshStandardMaterial emissiveIntensity={0} toneMapped={false} />
      </mesh>))}
    </group>
  );
};

// --- Component: Top Star (No Photo, Pure Gold 3D Star) ---
const TopStar = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const groupRef = useRef<THREE.Group>(null);

  const starShape = useMemo(() => {
    const shape = new THREE.Shape();
    const outerRadius = 1.3; const innerRadius = 0.7; const points = 5;
    for (let i = 0; i < points * 2; i++) {
      const radius = i % 2 === 0 ? outerRadius : innerRadius;
      const angle = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
      i === 0 ? shape.moveTo(radius * Math.cos(angle), radius * Math.sin(angle)) : shape.lineTo(radius * Math.cos(angle), radius * Math.sin(angle));
    }
    shape.closePath();
    return shape;
  }, []);

  const starGeometry = useMemo(() => {
    return new THREE.ExtrudeGeometry(starShape, {
      depth: 0.4, // 增加一点厚度
      bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.1, bevelSegments: 3,
    });
  }, [starShape]);

  // 纯金材质
  const goldMaterial = useMemo(() => new THREE.MeshStandardMaterial({
    color: CONFIG.colors.gold,
    emissive: CONFIG.colors.gold,
    emissiveIntensity: 1.5, // 适中亮度，既发光又有质感
    roughness: 0.1,
    metalness: 1.0,
  }), []);

  useFrame((_, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * 0.5;
      const targetScale = state === 'FORMED' ? 1 : 0;
      groupRef.current.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), delta * 3);
    }
  });

  return (
    <group ref={groupRef} position={[0, CONFIG.tree.height / 2 + 1.8, 0]}>
      <Float speed={2} rotationIntensity={0.2} floatIntensity={0.2}>
        <mesh geometry={starGeometry} material={goldMaterial} />
      </Float>
    </group>
  );
};

// --- Component: NewYearMessage ---

// --- Main Scene Experience ---
const Experience = ({
  sceneState,
  rotationSpeed,
  handData,
  isTimeJumping = false
}: {
  sceneState: 'CHAOS' | 'FORMED',
  rotationSpeed: number,
  handData: any,
  isTimeJumping?: boolean
}) => {
  const controlsRef = useRef<any>(null);
  useFrame(() => {
    if (controlsRef.current) {
      controlsRef.current.setAzimuthalAngle(controlsRef.current.getAzimuthalAngle() + rotationSpeed);
      controlsRef.current.update();
    }
  });

  return (
    <>
      <PerspectiveCamera makeDefault position={[0, 8, 60]} fov={45} />
      <OrbitControls
        ref={controlsRef}
        enablePan={false}
        enableZoom={true}
        minDistance={30}
        maxDistance={120}
        autoRotate={sceneState === 'FORMED' || isTimeJumping}
        autoRotateSpeed={isTimeJumping ? 80.0 : 5.0} // Warp speed!
        maxPolarAngle={Math.PI / 1.7}
      />

      <color attach="background" args={['#000300']} />
      <Stars radius={100} depth={50} count={5000} factor={4} saturation={0} fade speed={1} />
      <Environment preset="night" background={false} />

      <ambientLight intensity={0.4} color="#003311" />
      <pointLight position={[30, 30, 30]} intensity={100} color={CONFIG.colors.warmLight} />
      <pointLight position={[-30, 10, -30]} intensity={50} color={CONFIG.colors.gold} />
      <pointLight position={[0, -20, 10]} intensity={30} color="#ffffff" />

      <group position={[0, -6, 0]}>
        <Suspense fallback={<mesh><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color="green" /></mesh>}>
          <Foliage state={sceneState} />
        </Suspense>

        <Suspense fallback={null}>
          <PhotoOrnaments state={sceneState} handData={handData} />
        </Suspense>

        <Suspense fallback={null}>
          <ChristmasElements state={sceneState} />
        </Suspense>

        <Suspense fallback={null}>
          <FairyLights state={sceneState} />
        </Suspense>

        <Suspense fallback={null}>
          <TopStar state={sceneState} />
        </Suspense>

        <Sparkles count={600} scale={50} size={8} speed={0.4} opacity={0.4} color={CONFIG.colors.silver} />
      </group>


      <EffectComposer>
        <Bloom
          luminanceThreshold={0.8}
          luminanceSmoothing={0.1}
          intensity={isTimeJumping ? 5.0 : 1.5}
          radius={0.5}
          mipmapBlur
        />
        <Vignette eskil={false} offset={0.1} darkness={isTimeJumping ? 1.5 : 1.2} />
      </EffectComposer>
    </>
  );
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const GestureController = ({ onGesture, onMove, onHandData, onStatus, debugMode, cameraUrl }: any) => {
  const onGestureRef = useRef(onGesture);
  const onMoveRef = useRef(onMove);
  const onHandDataRef = useRef(onHandData);

  const videoRef = useRef<HTMLVideoElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const debugRef = useRef(debugMode);
  const recognizerRef = useRef<GestureRecognizer | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    debugRef.current = debugMode;
  }, [debugMode]);

  useEffect(() => {
    onGestureRef.current = onGesture;
    onMoveRef.current = onMove;
    onHandDataRef.current = onHandData;
  }, [onGesture, onMove, onHandData]);

  useEffect(() => {
    let requestRef: number;
    let isActive = true;

    const setup = async () => {
      onStatus("DOWNLOADING AI...");
      try {
        const vision = await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm");
        const gestureRecognizer = await GestureRecognizer.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task",
            delegate: "GPU"
          },
          runningMode: "VIDEO",
          numHands: 1
        });

        if (!isActive) {
          gestureRecognizer.close();
          return;
        }
        recognizerRef.current = gestureRecognizer;

        if (cameraUrl) {
          onStatus("CONNECTING TO IP CAMERA...");
          // Wait for image to load to start prediction
          if (imgRef.current) {
            imgRef.current.onload = () => {
              onStatus("AI READY: IP CAMERA");
              predictWebcam();
            };
            imgRef.current.onerror = () => onStatus("ERROR: IP CAMERA FAILED");
          }
        } else {
          onStatus("REQUESTING LOCAL CAMERA...");
          if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
            const stream = await navigator.mediaDevices.getUserMedia({ video: true });
            if (!isActive) {
              stream.getTracks().forEach(track => track.stop());
              return;
            }
            streamRef.current = stream;
            if (videoRef.current) {
              videoRef.current.srcObject = stream;
              videoRef.current.onloadedmetadata = () => {
                videoRef.current?.play();
                onStatus("AI READY: SHOW HAND");
                predictWebcam();
              };
            }
          } else {
            onStatus("ERROR: CAMERA PERMISSION DENIED");
          }
        }
      } catch (err: any) {
        onStatus(`ERROR: ${err.message || 'MODEL FAILED'}`);
      }
    };

    const predictWebcam = () => {
      const source = cameraUrl ? imgRef.current : videoRef.current;
      if (recognizerRef.current && source && canvasRef.current && isActive) {
        // Use naturalWidth for img, videoWidth for video
        const width = (source as any).videoWidth || (source as any).naturalWidth || 0;
        const height = (source as any).videoHeight || (source as any).naturalHeight || 0;

        if (width > 0) {
          const results = recognizerRef.current.recognizeForVideo(source, Date.now());
          const ctx = canvasRef.current.getContext("2d");
          const isDebug = debugRef.current;

          if (ctx && isDebug) {
            ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
            canvasRef.current.width = width;
            canvasRef.current.height = height;
            if (results.landmarks) for (const landmarks of results.landmarks) {
              const drawingUtils = new DrawingUtils(ctx);
              drawingUtils.drawConnectors(landmarks, GestureRecognizer.HAND_CONNECTIONS, { color: "#FFD700", lineWidth: 2 });
              drawingUtils.drawLandmarks(landmarks, { color: "#FF0000", lineWidth: 1 });
            }
          } else if (ctx && !isDebug) {
            ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
          }

          if (results.gestures.length > 0) {
            const name = results.gestures[0][0].categoryName; const score = results.gestures[0][0].score;
            if (score > 0.45) {
              onGestureRef.current(name);
              if (isDebug) onStatus(`DETECTED: ${name}`);
            } else {
              onGestureRef.current("None");
            }

            if (results.landmarks.length > 0) {
              const landmarks = results.landmarks[0];
              const speed = (0.5 - landmarks[0].x) * 0.15;
              onMoveRef.current(Math.abs(speed) > 0.01 ? speed : 0);
              onHandDataRef.current({
                palm: landmarks[0],
                indexTip: landmarks[8],
                all: landmarks
              });
            }
          } else {
            onGestureRef.current("None");
            onMoveRef.current(0);
            onHandDataRef.current(null);
            if (isDebug) onStatus("AI READY: NO HAND");
          }
        }
        requestRef = requestAnimationFrame(predictWebcam);
      }
    };

    setup();
    return () => {
      isActive = false;
      cancelAnimationFrame(requestRef);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
      if (recognizerRef.current) {
        recognizerRef.current.close();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraUrl]); // Re-run if camera selection changes

  const containerStyle: any = {
    opacity: debugMode ? 0.6 : 0,
    position: 'fixed',
    top: 0,
    right: 0,
    width: debugMode ? '320px' : '1px',
    zIndex: debugMode ? 100 : -1,
    pointerEvents: 'none',
    transform: 'scaleX(-1)'
  };

  return (
    <>
      {cameraUrl ? (
        <img ref={imgRef} src={cameraUrl} style={containerStyle} crossOrigin="anonymous" alt="IP Camera Stream" />
      ) : (
        <video ref={videoRef} style={containerStyle} playsInline muted autoPlay />
      )}
      <canvas ref={canvasRef} style={{ ...containerStyle, zIndex: debugMode ? 101 : -1, height: debugMode ? 'auto' : '1px' }} />
    </>
  );
};


// --- App Entry ---
export default function GrandTreeApp() {
  const [sceneState, setSceneState] = useState<'CHAOS' | 'FORMED'>('FORMED');
  const [rotationSpeed, setRotationSpeed] = useState(0);
  const [aiStatus, setAiStatus] = useState("INITIALIZING...");
  const [debugMode, setDebugMode] = useState(false);
  const [handData, setHandData] = useState<any>(null);
  const [focusedPhoto, setFocusedPhoto] = useState<string | null>(null);
  const [displayPhoto, setDisplayPhoto] = useState<string | null>(null);
  const [isLeaving, setIsLeaving] = useState(false);

  const lastInteractionRef = useRef(Date.now());
  const [isAutoPilot, setIsAutoPilot] = useState(true);
  const [isInteractionMode, setIsInteractionMode] = useState(false);
  const [cameraMode, setCameraMode] = useState<'LOCAL' | 'IP'>('LOCAL');
  const [isTimeJumping, setIsTimeJumping] = useState(false);
  const [isFilmStripMode, setIsFilmStripMode] = useState(false);

  // Handle Animated Transition for Overlay
  useEffect(() => {
    if (focusedPhoto) {
      setDisplayPhoto(focusedPhoto);
      setIsLeaving(false);
    } else {
      setIsLeaving(true);
      const timer = setTimeout(() => {
        setDisplayPhoto(null);
        setIsLeaving(false);
      }, 800); // Match animation duration
      return () => clearTimeout(timer);
    }
  }, [focusedPhoto]);

  // Update last interaction time
  useEffect(() => {
    if (handData && isInteractionMode) {
      lastInteractionRef.current = Date.now();
      setIsAutoPilot(false);
    }
  }, [handData, isInteractionMode]);

  // Auto-pilot timer: Si no hay interacción con la mano (solo en modo interacción)
  useEffect(() => {
    if (!isInteractionMode) return;

    const checkIdle = setInterval(() => {
      const idleTime = Date.now() - lastInteractionRef.current;
      if (idleTime > 30000 && sceneState === 'FORMED') {
        setIsAutoPilot(true);
      }
    }, 1000);

    return () => clearInterval(checkIdle);
  }, [sceneState, isInteractionMode]);

  // Photo cycle in Auto-Pilot: Cleaner version to prevent flickering
  useEffect(() => {
    if (!isAutoPilot || sceneState !== 'FORMED' || isFilmStripMode) return;

    let photoTimer: any;
    let clearTimer: any;

    if (!focusedPhoto) {
      // Wait 1 second of "empty" screen before showing next photo (Total cycle 5s)
      photoTimer = setTimeout(() => {
        const photos = CONFIG.photos.body;
        if (photos.length > 0) {
          const randomPhoto = photos[Math.floor(Math.random() * photos.length)];
          setFocusedPhoto(randomPhoto);
        }
      }, 1000);
    } else {
      // Photo is visible, wait 4 seconds then clear it
      clearTimer = setTimeout(() => {
        setFocusedPhoto(null);
      }, 4000);
    }

    return () => {
      clearTimeout(photoTimer);
      clearTimeout(clearTimer);
    };
  }, [isAutoPilot, sceneState, focusedPhoto, isFilmStripMode]);


  const handleGesture = useCallback((name: string) => {
    if (name === "None") {
      setAiStatus("AI READY: SHOW HAND");
      return;
    }

    // Reset interaction timer if ANY gesture is seen (only if we are in interaction mode)
    if (isInteractionMode) {
      lastInteractionRef.current = Date.now();
      setIsAutoPilot(false);
    }

    setAiStatus(`GESTURE: ${name.toUpperCase()}`);

    // TIME JUMP (Peace/Victory gesture)
    if (name === "Victory") {
      setIsTimeJumping(true);
      setAiStatus("⏳ SALTO EN EL TIEMPO: VICTORY MODE!");
    } else {
      setIsTimeJumping(false);
    }

    // Reserved for next effect -> NOW FILM STRIP!
    if (name === "ILoveYou") {
      setAiStatus("🤘 GESTO: LUZ, CÁMARA, ACCIÓN! MODO CINTA DE PELÍCULA");
      setIsFilmStripMode(true);
      setFocusedPhoto(null);
    } else if (name !== "None" && name !== "ILoveYou" && name !== "Victory") {
      // Any other festive gesture clears the film strip to avoid clutter
      setIsFilmStripMode(false);
    }

    // --- CASE 1: MODO PORTARRETRATOS ---
    if (!isInteractionMode) {
      // SOLO aceptamos el gesto de regresar: Pointing_Up
      if (name === "Pointing_Up") {
        setAiStatus("GESTO: ☝️ REGRESANDO A INTERACCIÓN");
        setFocusedPhoto(null);
        setIsInteractionMode(true);
        setIsAutoPilot(false);
        lastInteractionRef.current = Date.now();
      }
      return; // Ignoramos cualquier otro gesto en este modo
    }

    // --- CASE 2: MODO INTERACCIÓN ---
    // GESTO: Activar Portarretratos
    if (name === "Thumb_Up") {
      setAiStatus("GESTO: 👍 ACTIVANDO PORTARRETRATOS");
      setFocusedPhoto(null);
      setIsInteractionMode(false);
      setIsAutoPilot(true);
      setSceneState('FORMED');
      setHandData(null);
      return;
    }

    // GESTOS: Árbol (Caos / Armar)
    if (name === "Open_Palm") setSceneState("CHAOS");
    if (name === "Closed_Fist") setSceneState("FORMED");

    // Clear photo if we change gesture in interaction mode
    if (!isAutoPilot) setFocusedPhoto(null);
  }, [focusedPhoto, isAutoPilot, isInteractionMode]);

  return (
    <div style={{ width: '100vw', height: '100vh', backgroundColor: '#000', position: 'relative', overflow: 'hidden' }}>
      <div style={{ width: '100%', height: '100%', position: 'absolute', top: 0, left: 0, zIndex: 1 }}>
        <Canvas dpr={[1, 2]} gl={{ toneMapping: THREE.ReinhardToneMapping }} shadows>
          <Suspense fallback={null}>
            <Experience
              sceneState={sceneState}
              rotationSpeed={rotationSpeed}
              handData={handData}
              isTimeJumping={isTimeJumping}
            />
          </Suspense>
        </Canvas>
      </div>
      <GestureController
        onGesture={handleGesture}
        onMove={setRotationSpeed}
        onHandData={setHandData}
        onStatus={setAiStatus}
        debugMode={debugMode}
        cameraUrl={cameraMode === 'IP' ? CONFIG.cameraUrl : null}
      />

      {/* UI - Stats */}
      <div style={{ position: 'absolute', bottom: '30px', left: '40px', color: '#888', zIndex: 2000, fontFamily: 'sans-serif', userSelect: 'none' }}>
        <div style={{ marginBottom: '15px' }}>
          <p style={{ fontSize: '10px', letterSpacing: '2px', textTransform: 'uppercase', marginBottom: '4px' }}>Memories</p>
          <p style={{ fontSize: '24px', color: '#FFD700', fontWeight: 'bold', margin: 0 }}>
            {CONFIG.counts.ornaments.toLocaleString()} <span style={{ fontSize: '10px', color: '#555', fontWeight: 'normal' }}>POLAROIDS</span>
          </p>
        </div>
        <div>
          <p style={{ fontSize: '10px', letterSpacing: '2px', textTransform: 'uppercase', marginBottom: '4px' }}>Foliage</p>
          <p style={{ fontSize: '24px', color: '#004225', fontWeight: 'bold', margin: 0 }}>
            {(CONFIG.counts.foliage / 1000).toFixed(0)}K <span style={{ fontSize: '10px', color: '#555', fontWeight: 'normal' }}>EMERALD NEEDLES</span>
          </p>
        </div>
      </div>

      {/* UI - Buttons */}
      <div style={{ position: 'absolute', bottom: '30px', right: '40px', zIndex: 2000, display: 'flex', gap: '10px' }}>
        <button
          onClick={() => {
            setFocusedPhoto(null);
            setIsFilmStripMode(false);
            const nextMode = !isInteractionMode;
            setIsInteractionMode(nextMode);
            if (!nextMode) {
              setIsAutoPilot(true);
              setSceneState('FORMED');
              setHandData(null);
            } else {
              setIsAutoPilot(false);
              lastInteractionRef.current = Date.now();
            }
          }}
          style={{
            padding: '12px 20px',
            backgroundColor: isInteractionMode ? 'rgba(0,0,0,0.5)' : '#FFD700',
            border: '1px solid #FFD700',
            color: isInteractionMode ? '#FFD700' : '#000',
            fontFamily: 'sans-serif',
            fontSize: '12px',
            fontWeight: 'bold',
            cursor: 'pointer',
            backdropFilter: 'blur(4px)'
          }}
        >
          {isInteractionMode ? 'MODO: INTERACCIÓN' : 'MODO: PORTARRETRATOS'}
        </button>
        <button
          onClick={() => {
            setFocusedPhoto(null);
            setCameraMode(prev => prev === 'LOCAL' ? 'IP' : 'LOCAL');
          }}
          style={{
            padding: '12px 15px',
            backgroundColor: 'rgba(0,0,0,0.5)',
            border: '1px solid #00bcd4',
            color: '#00bcd4',
            fontFamily: 'sans-serif',
            fontSize: '12px',
            fontWeight: 'bold',
            cursor: 'pointer',
            backdropFilter: 'blur(4px)'
          }}
        >
          {cameraMode === 'LOCAL' ? 'CAM: LOCAL' : 'CAM: IP'}
        </button>
        <button onClick={() => { setFocusedPhoto(null); setIsFilmStripMode(false); setDebugMode(!debugMode); }} style={{ padding: '12px 15px', backgroundColor: debugMode ? '#FFD700' : 'rgba(0,0,0,0.5)', border: '1px solid #FFD700', color: debugMode ? '#000' : '#FFD700', fontFamily: 'sans-serif', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', backdropFilter: 'blur(4px)' }}>
          {debugMode ? 'HIDE DEBUG' : '🛠 DEBUG'}
        </button>
        <button onClick={() => { setFocusedPhoto(null); setIsFilmStripMode(false); setSceneState(s => s === 'CHAOS' ? 'FORMED' : 'CHAOS'); }} style={{ padding: '12px 30px', backgroundColor: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255, 215, 0, 0.5)', color: '#FFD700', fontFamily: 'serif', fontSize: '14px', fontWeight: 'bold', letterSpacing: '3px', textTransform: 'uppercase', cursor: 'pointer', backdropFilter: 'blur(4px)' }}>
          {sceneState === 'CHAOS' ? 'Assemble Tree' : 'Disperse'}
        </button>
      </div>

      {/* UI - AI Status */}
      <div style={{ position: 'absolute', top: '20px', left: '50%', transform: 'translateX(-50%)', color: aiStatus.includes('ERROR') ? '#FF0000' : 'rgba(255, 215, 0, 0.4)', fontSize: '10px', letterSpacing: '2px', zIndex: 2000, background: 'rgba(0,0,0,0.5)', padding: '4px 8px', borderRadius: '4px' }}>
        {aiStatus}
      </div>

      {/* HTML Photo Overlay - Digital Frame Mode */}
      {displayPhoto && !isFilmStripMode && (
        <div style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          backgroundColor: 'rgba(0,0,0,0.85)',
          backdropFilter: 'blur(15px)',
          animation: isLeaving ? 'fadeOut 0.8s ease-in forwards' : 'fadeIn 0.8s ease-out forwards'
        }}>
          {/* Main Title at the top */}
          <div style={{
            position: 'absolute',
            top: '8%',
            textAlign: 'center',
            fontFamily: '"Mountains of Christmas", cursive',
            color: CONFIG.colors.gold,
            fontSize: 'min(50px, 8vw)',
            fontWeight: 'bold',
            textShadow: '0 0 20px rgba(255,215,0,0.6), 0 0 40px rgba(255,215,0,0.2)',
            letterSpacing: '3px',
            animation: isLeaving ? 'titleSlideUp 0.8s ease-in forwards' : 'titleSlideDown 1s ease-out forwards'
          }}>
            🌟 FELIZ AÑO NUEVO FAMILIA HUARAYA CHIPANA 🌟
          </div>

          <div style={{
            padding: '25px 25px 80px 25px',
            backgroundColor: '#fff',
            boxShadow: '0 50px 100px rgba(0,0,0,0.8), 0 0 120px rgba(255,215,0,0.3)',
            transform: 'rotate(-1deg)',
            border: 'none',
            borderRadius: '4px',
            animation: isLeaving ? 'photoSlideDown 0.8s cubic-bezier(0.19, 1, 0.22, 1) forwards' : 'photoPop 0.8s cubic-bezier(0.19, 1, 0.22, 1) forwards',
            position: 'relative'
          }}>
            <img
              src={displayPhoto}
              alt="Focused Memory"
              style={{
                width: 'min(500px, 75vw)',
                height: 'min(500px, 75vw)',
                objectFit: 'cover',
                display: 'block',
                borderRadius: '2px'
              }}
            />
            <div style={{
              position: 'absolute',
              bottom: '25px',
              left: 0,
              width: '100%',
              textAlign: 'center',
              fontFamily: '"Mountains of Christmas", cursive',
              color: '#444',
              fontSize: '32px',
              fontWeight: 'bold',
              letterSpacing: '1px'
            }}>
              Recuerdos del año 2025
            </div>
          </div>
          <style>{`
            @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
            @keyframes fadeOut { from { opacity: 1; } to { opacity: 0; } }
            @keyframes titleSlideDown { 
              from { transform: translateY(-50px); opacity: 0; } 
              to { transform: translateY(0); opacity: 1; } 
            }
            @keyframes titleSlideUp { 
              from { transform: translateY(0); opacity: 1; } 
              to { transform: translateY(-50px); opacity: 0; } 
            }
            @keyframes photoPop { 
              from { transform: scale(0.5) rotate(0deg) translateY(100px); opacity: 0; } 
              to { transform: scale(1) rotate(-1deg) translateY(0); opacity: 1; } 
            }
            @keyframes photoSlideDown { 
              from { transform: scale(1) rotate(-1deg) translateY(0); opacity: 1; } 
              to { transform: scale(0.8) rotate(2deg) translateY(150px); opacity: 0; } 
            }
          `}</style>
        </div>
      )}

      {/* Film Strip Mode Overlay */}
      {isFilmStripMode && (
        <div style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          zIndex: 1500,
          backgroundColor: 'rgba(0,0,0,0.9)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          animation: 'fadeIn 0.5s ease-out'
        }}>
          <h2 style={{
            fontFamily: '"Mountains of Christmas", cursive',
            color: CONFIG.colors.gold,
            fontSize: '40px',
            marginBottom: '40px',
            textShadow: '0 0 15px rgba(255,215,0,0.5)'
          }}>
            Galería del Tiempo 2025
          </h2>

          <div className="film-container" style={{
            width: '100%',
            height: '350px',
            backgroundColor: '#111',
            borderTop: '10px dashed #333',
            borderBottom: '10px dashed #333',
            display: 'flex',
            alignItems: 'center',
            position: 'relative',
            boxShadow: '0 0 50px rgba(0,0,0,1)'
          }}>
            <div className="film-strip" style={{
              display: 'flex',
              gap: '20px',
              padding: '0 20px',
              animation: 'filmScroll 40s linear infinite'
            }}>
              {/* Double photos to create infinite effect */}
              {[...CONFIG.photos.body, ...CONFIG.photos.body].map((photo, i) => (
                <div key={i} style={{
                  minWidth: '240px',
                  height: '300px',
                  backgroundColor: '#000',
                  padding: '10px',
                  border: '2px solid #222',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px'
                }}>
                  <img src={photo} style={{ width: '100%', height: '250px', objectFit: 'cover' }} alt="Memory" />
                  <div style={{ height: '30px', borderTop: '2px solid #333', display: 'flex', justifyContent: 'center', alignItems: 'center', fontSize: '10px', color: '#555', letterSpacing: '2px' }}>
                    FRAME_{i.toString().padStart(3, '0')}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <style>{`
            @keyframes filmScroll {
              from { transform: translateX(0); }
              to { transform: translateX(-50%); }
            }
          `}</style>

          <button
            onClick={() => setIsFilmStripMode(false)}
            style={{
              marginTop: '50px',
              padding: '15px 40px',
              backgroundColor: 'transparent',
              border: '2px solid #FFD700',
              color: '#FFD700',
              fontFamily: '"Mountains of Christmas", cursive',
              fontSize: '24px',
              cursor: 'pointer',
              transition: 'all 0.3s'
            }}
          >
            Regresar al Árbol
          </button>
        </div>
      )}
    </div>
  );
}
