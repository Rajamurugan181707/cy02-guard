import { Component, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import * as THREE from "three";
import { still } from "./still.js";

export const COLORS = { allow: "#34d399", ask: "#fbbf24", block: "#fb7185" };
const IDLE = "#2dd4bf";
const smooth = t => { t = Math.min(Math.max(t, 0), 1); return t * t * (3 - 2 * t); };
const slab = new RoundedBoxGeometry(0.72, 0.9, 0.1, 5, 0.08);

// white line icon of the tool, drawn once per tool
const icons = {};
function icon(tool) {
  if (icons[tool]) return icons[tool];
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d");
  g.strokeStyle = "#fff"; g.lineWidth = 13; g.lineJoin = g.lineCap = "round";
  const path = d => g.stroke(new Path2D(d));
  if (tool === "send_email") path("M48 76H208V180H48Z M52 82L128 140L204 82");
  else if (tool === "delete_file") path("M60 80H196 M104 80V58H152V80 M76 80L86 204H170L180 80 M112 112V172 M144 112V172");
  else path("M72 44H152L188 80V212H72Z M152 44V80H188 M100 124H160 M100 156H160");
  return (icons[tool] = new THREE.CanvasTexture(c));
}

// One tool call: a glass card that glides to the portal, then passes, is turned back, or waits
function Call({ verdict, tool, slot }) {
  const card = useRef(), born = useRef(null);
  useFrame(({ clock }) => {
    born.current ??= clock.elapsedTime;
    const t = still ? 9 : clock.elapsedTime - born.current;
    const fly = smooth(t / 1.1), after = smooth((t - 1.15) / 1.1), lane = slot % 3;
    const p = card.current.position;
    p.set(-3.6 + fly * 2.9, 0, 0);
    if (verdict === "allow") p.set(p.x + after * (2 + lane * 0.85), -after * lane * 0.12, -after * lane * 0.35);
    if (verdict === "block") p.set(p.x - after * (window.innerWidth <= 1000 ? 0.4 + lane * 0.5 : 0.7 + lane * 0.85), -after * 1.05, after * 0.7);
    if (verdict === "ask" && !still) p.y += Math.sin(clock.elapsedTime * 1.4) * 0.07;
    card.current.rotation.set(verdict === "block" ? -after * 0.5 : 0, -0.45 + (1 - fly) * 0.9, verdict === "block" ? after * 0.12 : 0);
  });
  const color = COLORS[verdict];
  return (
    <group ref={card}>
      <mesh geometry={slab}>
        <meshPhysicalMaterial color={color} transparent opacity={0.42} roughness={0.08} clearcoat={1} iridescence={0.6} />
      </mesh>
      <lineSegments>
        <edgesGeometry args={[slab, 35]} />
        <lineBasicMaterial color={color} />
      </lineSegments>
      <mesh position={[0, 0, 0.065]}>
        <planeGeometry args={[0.55, 0.55]} />
        <meshBasicMaterial map={icon(tool)} transparent depthWrite={false} />
      </mesh>
    </group>
  );
}

// the energy field inside the portal: soft rings that ripple outward when a verdict lands
const fieldShader = {
  vertexShader: "varying vec2 v; void main(){ v = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
  fragmentShader: `uniform float time, pulse; uniform vec3 tint; varying vec2 v;
    void main(){
      float r = length(v);
      float rim = smoothstep(0.55, 1.0, r) * 0.55;
      float waves = pow(0.5 + 0.5 * sin(r * 22.0 - time * 1.8), 6.0) * 0.14;
      float ripple = pulse > 0.0 ? smoothstep(0.09, 0.0, abs(r - (1.0 - pulse))) * pulse : 0.0;
      gl_FragColor = vec4(tint, rim + waves * r + ripple + 0.05);
    }`,
};

function Portal({ last, count }) {
  const field = useRef(), rings = useRef(), pulse = useRef(0), arrive = useRef(0);
  const uniforms = useMemo(() => ({ time: { value: 0 }, pulse: { value: 0 }, tint: { value: new THREE.Color(IDLE) } }), []);
  const target = useMemo(() => new THREE.Color(), []);
  useEffect(() => { if (count) arrive.current = 1.1; }, [count]);
  useFrame(({ clock }, delta) => {
    if (arrive.current > 0 && (arrive.current -= delta) <= 0) pulse.current = 1; // ripple when the card arrives
    pulse.current = Math.max(pulse.current - delta * 0.8, 0);
    uniforms.time.value = still ? 0 : clock.elapsedTime;
    uniforms.pulse.value = pulse.current;
    uniforms.tint.value.lerp(target.set(last && arrive.current <= 0 ? COLORS[last] : IDLE), 0.06);
    if (!still) rings.current.children.forEach((ring, i) => { ring.rotation.z += delta * (i ? -0.22 : 0.14) * 1.45; });
  });
  return (
    <group rotation={[0, Math.PI / 2, 0]}>
      <mesh>
        <torusGeometry args={[1.45, 0.11, 32, 128]} />
        <meshPhysicalMaterial color="#f2c46d" transparent opacity={0.55} roughness={0.05} metalness={0.3} clearcoat={1} iridescence={1} />
      </mesh>
      <group ref={rings}>
        {[[1.66, Math.PI * 1.35], [1.82, Math.PI * 0.5]].map(([radius, arc]) => (
          <mesh key={radius}>
            <torusGeometry args={[radius, 0.012, 8, 128, arc]} />
            <meshBasicMaterial color="#f2c46d" />
          </mesh>
        ))}
      </group>
      <mesh ref={field}>
        <circleGeometry args={[1.36, 96]} />
        <shaderMaterial {...fieldShader} uniforms={uniforms} transparent side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
    </group>
  );
}

// Scroll-driven camera: orbits the portal as progress goes from 0 to 1
function Camera({ progress }) {
  const now = useRef(null);
  useFrame(({ camera, size }) => {
    const target = progress ? progress.current : 0.12;
    now.current = now.current === null || still ? target : now.current + (target - now.current) * 0.08;
    const k = now.current;
    const angle = progress ? -0.95 + k * 1.5 : -0.3;
    const far = (progress ? 8 - Math.sin(k * Math.PI) * 1.2 : 7.4) * Math.max(1, 1.45 / (size.width / size.height));
    camera.position.set(Math.sin(angle) * far, 0.8 + k * 0.9, Math.cos(angle) * far);
    camera.lookAt(0, progress && size.width < 800 ? -2.1 : -0.15, 0);
  });
  return null;
}

class Fallback extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <p className="nogl">3D view unavailable. Decisions are listed as text.</p> : this.props.children;
  }
}

export default function Gate({ calls, progress }) {
  const box = useRef(null);
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => setSeen(e.isIntersecting));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={box} className="gl">
      <Fallback>
        <Canvas aria-hidden="true" dpr={[1, window.innerWidth <= 800 ? 1.4 : 1.75]} camera={{ fov: 42 }} frameloop={!seen ? "never" : still ? "demand" : "always"}>
          <ambientLight intensity={0.9} />
          <directionalLight position={[-3, 5, 4]} intensity={2.2} />
          <pointLight position={[2, 1, 2]} intensity={14} color="#f2c46d" />
          <pointLight position={[-3, -1, 2]} intensity={10} color="#34d9b0" />
          <Camera progress={progress} />
          <Portal last={calls.at(-1)?.verdict} count={calls.length} />
          {calls.map((c, i) => <Call key={c.key} verdict={c.verdict} tool={c.tool} slot={i} />)}
        </Canvas>
      </Fallback>
    </div>
  );
}
