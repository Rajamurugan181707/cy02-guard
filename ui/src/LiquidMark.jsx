import { LiquidMetal } from "@paper-design/shaders-react";
import mark from "./mark.svg";
import { still } from "./still.js";

const webgl = !!document.createElement("canvas").getContext("webgl2");

// the one live liquid-metal placement; the flat mark is the fallback
export default function LiquidMark({ size }) {
  return (
    <span className="liquid" role="img" aria-label="Gatekeeper" style={{ width: size, height: size }}>
      {webgl
        ? <LiquidMetal image={mark} shape="none" fit="contain" scale={1} colorBack="#00000000" colorTint="#f2c46d"
            repetition={2.5} softness={0.15} shiftRed={0.2} shiftBlue={0.15} distortion={0.1} contour={0.5} angle={70}
            speed={still ? 0 : 0.8} frame={3200} style={{ width: "100%", height: "100%" }} />
        : <img src={mark} alt="" width={size} height={size} />}
    </span>
  );
}
