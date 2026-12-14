import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { still } from "./still.js";

const GOLD = "#f2c46d", JADE = "#34d9b0", RED = "#fb7185";
const time = clock => (still ? 0 : clock.elapsedTime);
const glow = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

export function Stars({ count = 700 }) {
  const points = useRef();
  const positions = useMemo(() => Float32Array.from({ length: count * 3 }, (_, i) =>
    (Math.random() - 0.5) * (i % 3 === 2 ? 14 : 32) - (i % 3 === 2 ? 7 : 0)), [count]);
  useFrame(({ clock }) => {
    points.current.rotation.z = time(clock) * 0.012;
    points.current.material.size = 0.05 + Math.sin(time(clock) * 1.7) * 0.012;
  });
  return (
    <points ref={points}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[positions, 3]} /></bufferGeometry>
      <pointsMaterial color="#bfeee0" {...glow} opacity={0.6} />
    </points>
  );
}

// streaks of light crossing the sky, like requests arriving
export function Comets({ count = 9 }) {
  const group = useRef();
  useFrame(({ clock }) => {
    group.current.children.forEach((c, i) => {
      const k = (time(clock) * (0.09 + (i % 4) * 0.025) + i * 0.37) % 1;
      c.position.set(-13 + k * 26, 5.5 - (i * 1.4) % 11 - k * 2.2, -4 - (i % 3) * 2);
    });
  });
  return (
    <group ref={group}>
      {Array.from({ length: count }, (_, i) => (
        <group key={i} rotation={[0, 0, -0.085]}>
          <mesh position={[-0.9, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
            <coneGeometry args={[0.035, 1.8, 8]} />
            <meshBasicMaterial color={i % 4 === 3 ? RED : i % 2 ? GOLD : JADE} {...glow} opacity={0.5} />
          </mesh>
          <mesh><sphereGeometry args={[0.06, 10, 10]} /><meshBasicMaterial color="#ffffff" {...glow} /></mesh>
        </group>
      ))}
    </group>
  );
}

// radar rings that keep sweeping outward from behind the content
export function Pulses({ count = 4 }) {
  const group = useRef();
  useFrame(({ clock }) => {
    group.current.children.forEach((ring, i) => {
      const k = (time(clock) * 0.14 + i / count) % 1;
      ring.scale.setScalar(0.6 + k * 9);
      ring.material.opacity = (1 - k) * 0.28;
    });
  });
  return (
    <group ref={group} position={[0, -0.4, -7]}>
      {Array.from({ length: count }, (_, i) => (
        <mesh key={i}><ringGeometry args={[0.985, 1, 96]} /><meshBasicMaterial color={JADE} {...glow} /></mesh>
      ))}
    </group>
  );
}

// gyroscopes and drifting hexagon cells
export function Geometry() {
  const gyros = useRef(), cells = useRef();
  useFrame(({ clock }) => {
    const t = time(clock);
    gyros.current.children.forEach((g, i) => g.children.forEach((ring, j) => ring.rotation.set(t * (0.3 + j * 0.17) + i, t * (0.22 + j * 0.11), j)));
    cells.current.children.forEach((c, i) => {
      c.rotation.set(t * 0.2 + i, t * 0.14, t * 0.1 * (i % 2 ? 1 : -1));
      c.scale.setScalar(0.8 + Math.sin(t * 0.8 + i) * 0.2);
    });
  });
  return (
    <>
      <group ref={gyros}>
        {[[-7, -0.4, -4], [7.2, 0.8, -5]].map((at, i) => (
          <group key={i} position={at}>
            {[1.3, 1, 0.7].map((r, j) => (
              <mesh key={r}><torusGeometry args={[r, 0.012, 8, 80]} /><meshBasicMaterial color={j === 1 ? JADE : GOLD} {...glow} opacity={0.45} /></mesh>
            ))}
          </group>
        ))}
      </group>
      <group ref={cells}>
        {[[-4, 4, -6], [4.6, -3, -4], [-5.4, -4, -5], [3, 3.8, -7], [0.4, -4.6, -6], [-1.6, 2.4, -9]].map((at, i) => (
          <mesh key={i} position={at}>
            <cylinderGeometry args={[0.6, 0.6, 0.12, 6]} />
            <meshBasicMaterial color={i % 2 ? GOLD : JADE} wireframe {...glow} opacity={0.3} />
          </mesh>
        ))}
      </group>
    </>
  );
}
