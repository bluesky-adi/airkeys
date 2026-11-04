
import type { MappedPosition } from "../../gestures/coordinateMapper";

export interface SpatialHandData {
  handNumber: number;
  fingertips: MappedPosition[];
}

interface SpatialPlaygroundProps {
  hands: SpatialHandData[];
}

const FINGER_COLORS: Record<string, string> = {
  thumb: "#f97316",
  index: "#22c55e",
  middle: "#38bdf8",
  ring: "#e879f9",
  pinky: "#facc15",
};

function SpatialPlayground({ hands }: SpatialPlaygroundProps) {
  return (
    <section style={{
      marginTop: "28px",
      padding: "20px",
      background: "#171717",
      color: "#fff",
      borderRadius: "14px",
      fontFamily: "sans-serif",
    }}>
      <h2>AirKeys Spatial Playground</h2>
      <p style={{ color: "#aaa", fontSize: "13px" }}>
        Live fingertip coordinates · Normalized instrument space
      </p>

      {hands.length === 0 ? (
        <p style={{ color: "#aaa" }}>Show your hands to begin tracking.</p>
      ) : (
        hands.map((hand) => (
          <div key={hand.handNumber} style={{ marginTop: "20px" }}>
            <h3>Hand {hand.handNumber}</h3>

            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
              gap: "10px",
            }}>
              {hand.fingertips.map((finger) => (
                <div
                  key={finger.name}
                  style={{
                    background: "#262626",
                    borderRadius: "9px",
                    padding: "12px",
                    borderLeft: `4px solid ${FINGER_COLORS[finger.name]}`,
                  }}
                >
                  <strong style={{ textTransform: "capitalize" }}>
                    {finger.name}
                  </strong>

                  <div style={{
                    marginTop: "8px",
                    fontSize: "13px",
                    color: "#ccc",
                    lineHeight: 1.8,
                    fontVariantNumeric: "tabular-nums",
                  }}>
                    <div>X: {finger.x.toFixed(3)}</div>
                    <div>Y: {finger.y.toFixed(3)}</div>
                    <div>Z: {finger.z.toFixed(3)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))
      )}

      <p style={{
        color: "#888",
        fontSize: "12px",
        marginTop: "20px",
      }}>
        X and Y are normalized coordinates. Z represents relative depth.
      </p>
    </section>
  );
}

export default SpatialPlayground;
