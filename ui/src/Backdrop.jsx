import { useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { still } from "./still.js";
import { phone } from "./phone.jsx";
import { shieldGeometry } from "./Logo.jsx";
import { Stars, Comets, Pulses, Geometry } from "./effects.jsx";

const GOLD = "#f2c46d", JADE = "#34d9b0";
const glass = color => (
  <meshPhysicalMaterial color={color} transparent opacity={0.34} roughness={0.06} metalness={0.35} clearcoat={1} iridescence={0.7} depthWrite={false} />
);

function Padlock() {
  return (
    <group>
      <mesh position={[0, -0.25, 0]}><boxGeometry args={[0.9, 0.72, 0.3]} />{glass(GOLD)}</mesh>
      <mesh position={[0, 0.12, 0]}><torusGeometry args={[0.3, 0.075, 12, 40, Math.PI]} />{glass(GOLD)}</mesh>
      <mesh position={[0, -0.22, 0.17]}><circleGeometry args={[0.1, 24]} /><meshBasicMaterial color={JADE} /></mesh>
    </group>
  );
}

function Key() {
  return (
    <group rotation={[0, 0, 0.7]}>
      <mesh position={[-0.5, 0, 0]}><torusGeometry args={[0.28, 0.08, 12, 40]} />{glass(JADE)}</mesh>
      <mesh position={[0.15, 0, 0]}><boxGeometry args={[0.85, 0.12, 0.12]} />{glass(JADE)}</mesh>
      {[0.35, 0.52].map(x => <mesh key={x} position={[x, -0.16, 0]}><boxGeometry args={[0.09, 0.22, 0.1]} />{glass(JADE)}</mesh>)}
    </group>
  );
}

function Shield() {
  const shape = useMemo(shieldGeometry, []);
  return (
    <group scale={0.62}>
      <mesh geometry={shape}>{glass(JADE)}</mesh>
      <lineSegments><edgesGeometry args={[shape, 30]} /><lineBasicMaterial color={GOLD} transparent opacity={0.6} /></lineSegments>
    </group>
  );
}

function Page() {
  return (
    <group>
      <mesh><boxGeometry args={[0.8, 1.05, 0.04]} />{glass("#e8fff8")}</mesh>
      {[0.28, 0.1, -0.08, -0.26].map((y, i) => (
        <mesh key={y} position={[i % 2 ? -0.07 : 0, y, 0.04]}>
          <planeGeometry args={[i % 2 ? 0.42 : 0.56, 0.055]} />
          {/* one line is the hidden instruction */}
          <meshBasicMaterial color={i === 2 ? "#fb7185" : JADE} transparent opacity={0.7} />
        </mesh>
      ))}
    </group>
  );
}

// position, model, size: kept to the edges and pushed back so text stays clear
const PROPS = [
  [[-6.4, 2.6, -2], Padlock, 1.1], [[6.2, 3, -3], Key, 1.3], [[6.6, -1.2, -1], Shield, 1],
  [[-6.6, -2.4, -3], Page, 1.2], [[2.6, -3.6, -2], Padlock, 0.7], [[-2.4, 3.8, -5], Shield, 0.9],
  [[4, 0.8, -6], Page, 1], [[-4.2, 0.2, -6], Key, 1],
];

function Drift({ at, scale, index, children }) {
  const group = useRef();
  useFrame(({ clock, viewport }) => {
    const t = still ? 0 : clock.elapsedTime;
    const squeeze = Math.min(viewport.aspect / 1.6, 1); // pull things inward on narrow screens
    group.current.position.set(at[0] * squeeze, at[1] + Math.sin(t * 0.5 + index * 2) * 0.35, at[2]);
    group.current.rotation.set(Math.sin(t * 0.3 + index) * 0.3, t * (0.18 + (index % 3) * 0.07) + index, Math.sin(t * 0.4 + index) * 0.15);
  });
  return <group ref={group} scale={scale}>{children}</group>;
}

// a slowly turning network of tool connections, with calls travelling along it
function Network({ nodes = 46, pulses = 14 }) {
  const group = useRef(), dots = useRef([]);
  const [points, edges, lines] = useMemo(() => {
    // golden-angle spread on a sphere, so the layout is even and the same every load
    const pts = Array.from({ length: nodes }, (_, i) => {
      const y = 1 - (i / (nodes - 1)) * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996;
      return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).multiplyScalar(5.2);
    });
    const links = [];
    pts.forEach((p, i) => pts.forEach((q, j) => { if (j > i && p.distanceTo(q) < 2.9) links.push([p, q]); }));
    const flat = new Float32Array(links.flatMap(([p, q]) => [...p.toArray(), ...q.toArray()]));
    return [pts, links, flat];
  }, [nodes]);
  useFrame(({ clock }) => {
    const t = still ? 0 : clock.elapsedTime;
    group.current.rotation.set(0.25, t * 0.05, 0.1);
    dots.current.forEach((dot, i) => {
      const step = t * 0.45 + i * 7.3, [p, q] = edges[(Math.floor(step) * 13 + i * 29) % edges.length];
      dot.position.lerpVectors(p, q, step % 1);
    });
  });
  return (
    <group ref={group} position={[0, 0, -8]}>
      <lineSegments>
        <bufferGeometry><bufferAttribute attach="attributes-position" args={[lines, 3]} /></bufferGeometry>
        <lineBasicMaterial color={JADE} transparent opacity={0.16} />
      </lineSegments>
      {points.map((p, i) => (
        <mesh key={i} position={p}><sphereGeometry args={[0.06, 10, 10]} /><meshBasicMaterial color={JADE} transparent opacity={0.55} /></mesh>
      ))}
      {Array.from({ length: pulses }, (_, i) => (
        <mesh key={i} ref={el => { dots.current[i] = el; }}>
          <sphereGeometry args={[0.09, 12, 12]} /><meshBasicMaterial color={i % 5 ? GOLD : "#fb7185"} />
        </mesh>
      ))}
    </group>
  );
}

// the whole scene leans with the pointer and rises as the page scrolls
function Parallax({ children }) {
  const group = useRef(), pointer = useRef([0, 0]);
  useMemo(() => addEventListener("pointermove", e => {
    pointer.current = [e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5];
  }), []);
  useFrame(() => {
    if (still) return;
    const g = group.current, [x, y] = pointer.current;
    g.rotation.y += (x * 0.12 - g.rotation.y) * 0.04;
    g.rotation.x += (y * 0.08 - g.rotation.x) * 0.04;
    g.position.y += (Math.sin(scrollY / 900) * 0.9 - g.position.y) * 0.05;
  });
  return <group ref={group}>{children}</group>;
}

export default function Backdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      <Canvas dpr={phone ? 1 : [1, 1.25]} camera={{ position: [0, 0, 9], fov: 50 }} frameloop={still ? "demand" : "always"}>
        <ambientLight intensity={0.9} />
        <directionalLight position={[3, 5, 4]} intensity={2} />
        <pointLight position={[-4, 1, 3]} intensity={25} color={GOLD} />
        <pointLight position={[4, -2, 3]} intensity={25} color={JADE} />
        <Parallax>
          <Network />
          <Stars count={phone ? 300 : 700} />
          <Comets count={phone ? 5 : 9} />
          <Pulses />
          {!phone && <Geometry />}
          {PROPS.slice(0, phone ? 4 : PROPS.length).map(([at, Model, scale], i) => <Drift key={i} at={at} scale={scale} index={i}><Model /></Drift>)}
        </Parallax>
      </Canvas>
    </div>
  );
}
