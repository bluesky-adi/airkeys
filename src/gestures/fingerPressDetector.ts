
import type { SpatialHandData } from "../components/spatial/SpatialPlayground";

interface FingerState {
  baselineZ: number;
  pressed: boolean;
}

export interface FingerPressResult {
  handNumber: number;
  finger: string;
  pressed: boolean;
}

export class FingerPressDetector {
  private states = new Map<string, FingerState>();

  // MediaPipe z becomes more negative as a point moves closer.
  private readonly pressThreshold = 0.035;
  private readonly releaseThreshold = 0.018;
  private readonly baselineSmoothing = 0.05;

  update(hands: SpatialHandData[]): FingerPressResult[] {
    const results: FingerPressResult[] = [];
    const seen = new Set<string>();

    for (const hand of hands) {
      for (const finger of hand.fingertips) {
        const id = `${hand.handNumber}-${finger.name}`;
        seen.add(id);

        let state = this.states.get(id);

        if (!state) {
          state = {
            baselineZ: finger.z,
            pressed: false,
          };

          this.states.set(id, state);
        }

        const depthDifference = state.baselineZ - finger.z;

        if (!state.pressed) {
          if (depthDifference >= this.pressThreshold) {
            state.pressed = true;
          } else {
            // Slowly adapt the neutral depth while not pressed.
            state.baselineZ +=
              (finger.z - state.baselineZ) *
              this.baselineSmoothing;
          }
        } else {
          if (depthDifference <= this.releaseThreshold) {
            state.pressed = false;
          }
        }

        results.push({
          handNumber: hand.handNumber,
          finger: finger.name,
          pressed: state.pressed,
        });
      }
    }

    // Remove fingers that are no longer being tracked.
    for (const id of this.states.keys()) {
      if (!seen.has(id)) {
        this.states.delete(id);
      }
    }

    return results;
  }

  reset(): void {
    this.states.clear();
  }
}
