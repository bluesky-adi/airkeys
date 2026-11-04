import type { SpatialHandData } from "../components/spatial/SpatialPlayground";
import type { MappedPosition } from "./coordinateMapper";

export interface FingerMotion extends MappedPosition {
  vx: number;
  vy: number;
  vz: number;
  speed: number;
}

export interface MotionHandData {
  handNumber: number;
  fingertips: FingerMotion[];
}

interface FilterState {
  x: number;
  y: number;
  z: number;
  timestamp: number;
}

/**
 * Lightweight adaptive low-pass filter.
 * At low speed it suppresses landmark jitter; during fast movement it
 * follows the input more closely to preserve responsiveness.
 */
export class MotionTracker {
  private states = new Map<string, FilterState>();
  private readonly minCutoff = 2.2;
  private readonly beta = 0.045;

  update(hands: SpatialHandData[], timestamp: number): MotionHandData[] {
    const seen = new Set<string>();
    const dtFallback = 1 / 30;

    const output = hands.map((hand) => ({
      handNumber: hand.handNumber,
      fingertips: hand.fingertips.map((point) => {
        const id = `${hand.handNumber}-${point.name}`;
        seen.add(id);
        const previous = this.states.get(id);
        const dt = previous
          ? Math.max(1 / 120, Math.min(0.1, (timestamp - previous.timestamp) / 1000))
          : dtFallback;

        if (!previous) {
          this.states.set(id, { ...point, timestamp });
          return { ...point, vx: 0, vy: 0, vz: 0, speed: 0 };
        }

        const rawVx = (point.x - previous.x) / dt;
        const rawVy = (point.y - previous.y) / dt;
        const rawVz = (point.z - previous.z) / dt;
        const speed = Math.hypot(rawVx, rawVy, rawVz);

        const alpha = (cutoff: number) => {
          const tau = 1 / (2 * Math.PI * cutoff);
          return 1 / (1 + tau / dt);
        };
        const a = alpha(this.minCutoff + this.beta * speed);

        const x = previous.x + a * (point.x - previous.x);
        const y = previous.y + a * (point.y - previous.y);
        const z = previous.z + a * (point.z - previous.z);

        const filtered: FilterState = { x, y, z, timestamp };
        this.states.set(id, filtered);

        return {
          name: point.name,
          x, y, z,
          vx: (x - previous.x) / dt,
          vy: (y - previous.y) / dt,
          vz: (z - previous.z) / dt,
          speed,
        };
      }),
    }));

    for (const id of this.states.keys()) {
      if (!seen.has(id)) this.states.delete(id);
    }
    return output;
  }

  reset(): void {
    this.states.clear();
  }
}
