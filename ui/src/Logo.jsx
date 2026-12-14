import { useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { still } from "./still.js";

function extrude(shape, depth, bevel) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 6, curveSegments: 32 });
  return g.translate(0, 0, -depth / 2);
}

export function shieldGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, 1.15);
  s.bezierCurveTo(0.4, 0.92, 0.75, 0.86, 1, 0.84);
  s.bezierCurveTo(1.02, -0.1, 0.72, -0.78, 0, -1.15);
  s.bezierCurveTo(-0.72, -0.78, -1.02, -0.1, -1, 0.84);
  s.bezierCurveTo(-0.75, 0.86, -0.4, 0.92, 0, 1.15);
  return extrude(s, 0.22, 0.09);
}

// Glass mark: a shield-shaped pane holding a glowing keyhole, inside a turning orbit
function Mark() {
  const all = useRef(), orbit = useRef(), gem = useRef();
  const [shield, keyhole] = useMemo(() => {
    const k = new THREE.Shape();
    k.absarc(0, 0.2, 0.3, -1.1, Math.PI + 1.1, false);
    k.lineTo(-0.22, -0.55); k.lineTo(0.22, -0.55); k.closePath();
    return [shieldGeometry(), extrude(k, 0.14, 0.04)];
  }, []);
  useFrame(({ clock, pointer }) => {
    const t = still ? 0 : clock.elapsedTime;
    all.current.rotation.set(-pointer.y * 0.3, Math.sin(t * 0.8) * 0.55 + pointer.x * 0.3, 0);
    orbit.current.rotation.set(1.25, t * 0.5, t * 0.9);
    gem.current.material.emissiveIntensity = 0.7 + Math.sin(t * 2) * 0.3;
  });
  return (
    <group ref={all}>
      <mesh geometry={shield}>
        <meshPhysicalMaterial color="#2fbf9b" transparent opacity={0.48} roughness={0.04} metalness={0.15}
          clearcoat={1} iridescence={1} iridescenceIOR={1.5} depthWrite={false} />
      </mesh>
      <lineSegments><edgesGeometry args={[shield, 30]} /><lineBasicMaterial color="#f2c46d" transparent opacity={0.55} /></lineSegments>
      <mesh ref={gem} geometry={keyhole} position={[0, 0, 0.2]}>
        <meshPhysicalMaterial color="#f7d58a" emissive="#d99a2b" roughness={0.1} clearcoat={1} />
      </mesh>
      <mesh ref={orbit}><torusGeometry args={[1.38, 0.035, 12, 96]} /><meshBasicMaterial color="#f2c46d" transparent opacity={0.75} /></mesh>
    </group>
  );
}

export function Emblem({ size }) {
  return (
    <span className="emblem" style={{ width: size, height: size }} aria-hidden="true">
      <Canvas dpr={[1, 2]} camera={{ position: [0, 0, 4.4], fov: 40 }} frameloop={still ? "demand" : "always"}>
        <ambientLight intensity={1.2} />
        <directionalLight position={[2, 3, 4]} intensity={3} />
        <pointLight position={[-2, -1, 2]} intensity={12} color="#f2c46d" />
        <pointLight position={[2, 1, 1]} intensity={10} color="#34d9b0" />
        <Mark />
      </Canvas>
    </span>
  );
}

export default function Logo() {
  return <span className="logo"><Emblem size={56} /><strong>Gate<em>keeper</em></strong></span>;
}
