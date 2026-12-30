import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface LoginUniverse3DProps {
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
  reducedMotion: boolean;
  onReady: () => void;
  onContextLost: () => void;
}

interface OrbitGlyphSpec {
  text: string;
  radius: number;
  speed: number;
  yOffset: number;
  phase: number;
  color: string;
  scale: number;
}

const ORBIT_GLYPHS: OrbitGlyphSpec[] = [
  { text: 'π', radius: 3.1, speed: 0.24, yOffset: 0.65, phase: 0.2, color: '#7dd3fc', scale: 0.95 },
  { text: '∑', radius: 3.55, speed: 0.18, yOffset: -0.4, phase: 1.4, color: '#a5b4fc', scale: 0.9 },
  { text: '√x', radius: 3.35, speed: 0.2, yOffset: 1.1, phase: 2.6, color: '#6ee7b7', scale: 0.85 },
  { text: 'Δ', radius: 2.9, speed: 0.28, yOffset: -1.0, phase: 3.8, color: '#fde68a', scale: 0.85 },
  { text: '∞', radius: 3.8, speed: 0.16, yOffset: 0.25, phase: 4.9, color: '#bae6fd', scale: 0.95 },
  { text: 'x²', radius: 3.25, speed: 0.22, yOffset: -0.8, phase: 5.5, color: '#c4b5fd', scale: 0.8 },
  { text: '3.14', radius: 4.05, speed: 0.13, yOffset: 1.25, phase: 0.9, color: '#e0f2fe', scale: 0.88 },
  { text: '÷', radius: 2.75, speed: 0.3, yOffset: 0.1, phase: 2.1, color: '#67e8f9', scale: 0.8 },
];

/**
 * Generates a crisp transparent CanvasTexture for floating equations/numbers.
 * Zero external image assets or copyrighted fonts required.
 */
function createGlyphTexture(text: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = '700 68px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = color;
    ctx.shadowBlur = 18;
    ctx.fillStyle = color;
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const OrbitingGlyph: React.FC<{
  spec: OrbitGlyphSpec;
  reducedMotion: boolean;
}> = ({ spec, reducedMotion }) => {
  const spriteRef = useRef<THREE.Sprite | null>(null);
  const texture = useMemo(() => createGlyphTexture(spec.text, spec.color), [spec.text, spec.color]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  useFrame((state) => {
    const sprite = spriteRef.current;
    if (!sprite) return;
    const t = reducedMotion ? 0 : state.clock.getElapsedTime();
    const angle = spec.phase + t * spec.speed;
    sprite.position.set(
      Math.cos(angle) * spec.radius,
      spec.yOffset + Math.sin(t * 0.65 + spec.phase) * 0.18,
      Math.sin(angle) * (spec.radius * 0.55)
    );
  });

  return (
    <sprite
      ref={spriteRef}
      scale={[spec.scale * 1.6, spec.scale * 0.8, 1]}
      position={[
        Math.cos(spec.phase) * spec.radius,
        spec.yOffset,
        Math.sin(spec.phase) * (spec.radius * 0.55),
      ]}
    >
      <spriteMaterial map={texture} transparent depthWrite={false} opacity={0.92} />
    </sprite>
  );
};

const Starfield: React.FC<{ reducedMotion: boolean }> = ({ reducedMotion }) => {
  const pointsRef = useRef<THREE.Points | null>(null);
  const positions = useMemo(() => {
    const count = 420;
    const arr = new Float32Array(count * 3);
    // Deterministic pseudo-random distribution so starfield never flickers on remount.
    let seed = 42;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (rand() - 0.5) * 26;
      arr[i * 3 + 1] = (rand() - 0.5) * 16;
      arr[i * 3 + 2] = -2 - rand() * 14;
    }
    return arr;
  }, []);

  useFrame((_, delta) => {
    if (reducedMotion || !pointsRef.current) return;
    pointsRef.current.rotation.z += delta * 0.012;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        color="#e0f2fe"
        size={0.055}
        sizeAttenuation
        transparent
        opacity={0.72}
        depthWrite={false}
      />
    </points>
  );
};

const MathUniverseScene: React.FC<{
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
  reducedMotion: boolean;
}> = ({ pointerRef, reducedMotion }) => {
  const worldRef = useRef<THREE.Group | null>(null);
  const beaconRef = useRef<THREE.Mesh | null>(null);
  const planet1Ref = useRef<THREE.Group | null>(null);
  const planet2Ref = useRef<THREE.Mesh | null>(null);
  const dodecaRef = useRef<THREE.Mesh | null>(null);
  const octaRef = useRef<THREE.Mesh | null>(null);
  const torusRef = useRef<THREE.Mesh | null>(null);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = reducedMotion ? 0 : state.clock.getElapsedTime();

    if (worldRef.current) {
      const targetX = reducedMotion ? 0 : pointerRef.current.x * 0.42;
      const targetY = reducedMotion ? 0 : pointerRef.current.y * 0.28;
      worldRef.current.rotation.y = THREE.MathUtils.lerp(worldRef.current.rotation.y, targetX, dt * 3);
      worldRef.current.rotation.x = THREE.MathUtils.lerp(worldRef.current.rotation.x, -targetY * 0.65, dt * 3);
    }

    if (beaconRef.current && !reducedMotion) {
      beaconRef.current.rotation.y += dt * 0.26;
      beaconRef.current.rotation.x = Math.sin(t * 0.5) * 0.18;
      const pulse = 1 + Math.sin(t * 1.4) * 0.04;
      beaconRef.current.scale.setScalar(pulse);
    }

    if (planet1Ref.current && !reducedMotion) {
      const a = t * 0.16;
      planet1Ref.current.position.set(Math.cos(a) * 4.2 - 1.2, Math.sin(a * 0.8) * 0.9 + 1.4, -1.6 + Math.sin(a) * 1.4);
      planet1Ref.current.rotation.y += dt * 0.2;
    }

    if (planet2Ref.current && !reducedMotion) {
      const a = t * 0.2 + 2.5;
      planet2Ref.current.position.set(Math.cos(a) * 3.8 + 0.6, Math.sin(a * 0.9) * 1.1 - 1.2, -1.2 + Math.sin(a) * 1.3);
      planet2Ref.current.rotation.y += dt * 0.35;
    }

    if (dodecaRef.current && !reducedMotion) {
      dodecaRef.current.rotation.x += dt * 0.22;
      dodecaRef.current.rotation.y += dt * 0.3;
    }
    if (octaRef.current && !reducedMotion) {
      octaRef.current.rotation.x -= dt * 0.28;
      octaRef.current.rotation.z += dt * 0.2;
    }
    if (torusRef.current && !reducedMotion) {
      torusRef.current.rotation.z += dt * 0.09;
    }
  });

  return (
    <>
      <ambientLight intensity={0.42} color="#bfdbfe" />
      <directionalLight position={[6, 5, 7]} intensity={0.85} color="#f0f9ff" />
      <pointLight position={[-2.6, 0.2, 1.5]} intensity={26} distance={14} decay={2} color="#38bdf8" />
      <pointLight position={[4.5, -2.5, -1]} intensity={14} distance={12} decay={2} color="#818cf8" />

      <Starfield reducedMotion={reducedMotion} />

      <group ref={worldRef} position={[-2.4, 0, -0.4]}>
        {/* Signature LUMIO Guiding Beacon */}
        <mesh ref={beaconRef} position={[0, 0, 0]}>
          <icosahedronGeometry args={[1.08, 1]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#0284c7"
            emissiveIntensity={1.15}
            metalness={0.35}
            roughness={0.18}
            wireframe={false}
          />
        </mesh>
        <mesh rotation={[Math.PI * 0.38, 0.2, 0]} ref={torusRef}>
          <torusGeometry args={[2.15, 0.032, 16, 96]} />
          <meshStandardMaterial
            color="#7dd3fc"
            emissive="#38bdf8"
            emissiveIntensity={0.8}
            transparent
            opacity={0.72}
          />
        </mesh>
        <mesh rotation={[-Math.PI * 0.32, -0.35, 0]}>
          <torusGeometry args={[2.85, 0.018, 12, 96]} />
          <meshStandardMaterial
            color="#fde68a"
            emissive="#f59e0b"
            emissiveIntensity={0.5}
            transparent
            opacity={0.5}
          />
        </mesh>

        {/* Ringed Amber Planet */}
        <group ref={planet1Ref} position={[2.8, 1.5, -1.6]}>
          <mesh>
            <sphereGeometry args={[0.58, 28, 28]} />
            <meshStandardMaterial color="#fbbf24" roughness={0.42} metalness={0.15} />
          </mesh>
          <mesh rotation={[Math.PI * 0.42, 0.22, 0]}>
            <ringGeometry args={[0.78, 1.12, 48]} />
            <meshBasicMaterial color="#fde68a" side={THREE.DoubleSide} transparent opacity={0.62} />
          </mesh>
        </group>

        {/* Emerald Moon */}
        <mesh ref={planet2Ref} position={[-2.2, -1.2, -0.8]}>
          <sphereGeometry args={[0.36, 24, 24]} />
          <meshStandardMaterial color="#34d399" roughness={0.38} metalness={0.2} />
        </mesh>

        {/* Floating Geometric Polyhedra */}
        <mesh ref={dodecaRef} position={[4.6, -1.6, -2.5]}>
          <dodecahedronGeometry args={[0.58, 0]} />
          <meshStandardMaterial
            color="#818cf8"
            wireframe
            emissive="#6366f1"
            emissiveIntensity={0.6}
          />
        </mesh>
        <mesh ref={octaRef} position={[-3.2, 2.2, -2.2]}>
          <octahedronGeometry args={[0.48, 0]} />
          <meshStandardMaterial
            color="#67e8f9"
            metalness={0.55}
            roughness={0.22}
          />
        </mesh>

        {/* Orbiting Mathematical Symbols & Equations */}
        {ORBIT_GLYPHS.map((spec) => (
          <OrbitingGlyph key={spec.text} spec={spec} reducedMotion={reducedMotion} />
        ))}
      </group>
    </>
  );
};

const LoginUniverse3D: React.FC<LoginUniverse3DProps> = ({
  pointerRef,
  reducedMotion,
  onReady,
  onContextLost,
}) => {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
      <Canvas
        camera={{ position: [0, 0, 7.6], fov: 46 }}
        dpr={[1, 1.75]}
        frameloop={reducedMotion ? 'demand' : 'always'}
        gl={{
          antialias: true,
          alpha: true,
          powerPreference: 'low-power',
        }}
        onCreated={({ gl }) => {
          const canvas = gl.domElement;
          const handleLost = (event: Event) => {
            event.preventDefault();
            onContextLost();
          };
          canvas.addEventListener('webglcontextlost', handleLost, false);
          onReady();
        }}
      >
        <MathUniverseScene pointerRef={pointerRef} reducedMotion={reducedMotion} />
      </Canvas>
    </div>
  );
};

export default LoginUniverse3D;
