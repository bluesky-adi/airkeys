import type { SpatialHandData } from "./SpatialPlayground";

interface InteractionSurfaceProps {
  hands: SpatialHandData[];
}

const FINGER_COLORS: Record<string, string> = {
  thumb: "#f97316",
  index: "#22c55e",
  middle: "#38bdf8",
  ring: "#e879f9",
  pinky: "#facc15",
};

function InteractionSurface({ hands }: InteractionSurfaceProps) {
  return (
    <section style={{
      marginTop: "28px",
      padding: "20px",
      background: "#111827",
      color: "white",
      borderRadius: "16px",
      fontFamily: "sans-serif",
    }}>
      <h2>Interactive Spatial Surface</h2>

      <p style={{ color: "#9ca3af", fontSize: "13px" }}>
        Move your fingertips across the surface.
      </p>

      <div style={{
        position: "relative",
        width: "100%",
        aspectRatio: "16 / 9",
        maxHeight: "450px",
        overflow: "hidden",
        border: "1px solid #374151",
        borderRadius: "12px",
        backgroundColor: "#0b1220",
        backgroundImage: `
          linear-gradient(#263449 1px, transparent 1px),
          linear-gradient(90deg, #263449 1px, transparent 1px)
        `,
        backgroundSize: "10% 10%",
      }}>
        {hands.flatMap((hand) =>
          hand.fingertips.map((finger) => (
            <div
              key={`${hand.handNumber}-${finger.name}`}
              style={{
                position: "absolute",
                left: `${finger.x * 100}%`,
                top: `${finger.y * 100}%`,
                width: "18px",
                height: "18px",
                borderRadius: "50%",
                background: FINGER_COLORS[finger.name],
                border: "2px solid white",
                boxShadow: `0 0 14px ${FINGER_COLORS[finger.name]}`,
                transform: "translate(-50%, -50%)",
                transition: "left 40ms linear, top 40ms linear",
                pointerEvents: "none",
              }}
            />
          ))
        )}

        {hands.length === 0 && (
          <div style={{
            position: "absolute",
            inset: 0,
            display: "grid",
            placeItems: "center",
            color: "#9ca3af",
          }}>
            Show your hands to begin
          </div>
        )}
      </div>

      <div style={{
        display: "flex",
        flexWrap: "wrap",
        gap: "14px",
        marginTop: "16px",
      }}>
        {Object.entries(FINGER_COLORS).map(([finger, color]) => (
          <div
            key={finger}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "12px",
              color: "#d1d5db",
            }}
          >
            <span style={{
              width: "9px",
              height: "9px",
              borderRadius: "50%",
              background: color,
            }} />
            {finger}
          </div>
        ))}
      </div>
    </section>
  );
}

export default InteractionSurface;