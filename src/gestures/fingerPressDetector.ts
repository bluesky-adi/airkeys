
import type { SpatialHandData } from "../components/spatial/SpatialPlayground";

export interface FingerAngleSample {
  handNumber: number;
  finger: string;
  angle: number | null;
}

export interface FingerPressResult {
  handNumber: number;
  finger: string;
  pressed: boolean;
  calibrated: boolean;
}

export interface CalibrationStatus {
  totalFingers: number;
  calibratedFingers: number;
  progress: number;
  ready: boolean;
}

export interface FingerDiagnostic {
  id: string;
  handNumber: number;
  finger: string;
  currentAngle: number;
  baselineAngle: number;
  flexion: number;
  calibrated: boolean;
  pressed: boolean;
  candidate: boolean;
  missingFrames: number;
}

interface FingerState {
  samples: number[];
  baselineAngle: number;
  currentAngle: number;
  filteredAngle: number;
  calibrated: boolean;
  pressed: boolean;
  candidate: boolean;
  candidateFrames: number;
  missingFrames: number;
}

export class FingerPressDetector {
  private states = new Map<string, FingerState>();

  // Calibration
  private readonly calibrationFrames = 18;
  private readonly calibrationMaxSpread = 18;

  // Press/release thresholds
  private readonly pressAngleDelta = 32;
  private readonly releaseAngleDelta = 14;

  // Temporal confirmation
  private readonly pressConfirmationFrames = 3;
  private readonly releaseConfirmationFrames = 2;

  // Tracking recovery
  private readonly missingFrameGrace = 5;

  // Adaptive baseline
  private readonly baselineAdaptation = 0.004;

  // EMA filtering: higher = faster response, lower = smoother.
  private readonly smoothingAlpha = 0.4;

  update(
    hands: SpatialHandData[],
    angleSamples: FingerAngleSample[]
  ): FingerPressResult[] {
    const results: FingerPressResult[] = [];
    const seen = new Set<string>();
    const angleMap = new Map<string, number>();

    for (const sample of angleSamples) {
      if (
        sample.angle === null ||
        !Number.isFinite(sample.angle)
      ) {
        continue;
      }

      angleMap.set(
        `${sample.handNumber}-${sample.finger}`,
        sample.angle
      );
    }

    for (const hand of hands) {
      for (const finger of hand.fingertips) {
        const id = `${hand.handNumber}-${finger.name}`;
        const rawAngle = angleMap.get(id);

        if (rawAngle === undefined) continue;

        seen.add(id);

        let state = this.states.get(id);

        if (!state) {
          state = {
            samples: [],
            baselineAngle: rawAngle,
            currentAngle: rawAngle,
            filteredAngle: rawAngle,
            calibrated: false,
            pressed: false,
            candidate: false,
            candidateFrames: 0,
            missingFrames: 0,
          };

          this.states.set(id, state);
        }

        state.missingFrames = 0;

        // TEMPORAL FILTERING
        state.currentAngle = rawAngle;

        state.filteredAngle +=
          (rawAngle - state.filteredAngle) *
          this.smoothingAlpha;

        const angle = state.filteredAngle;

        // CALIBRATION
        if (!state.calibrated) {
          state.samples.push(angle);

          if (state.samples.length > this.calibrationFrames) {
            state.samples.shift();
          }

          const minimum = Math.min(...state.samples);
          const maximum = Math.max(...state.samples);

          if (
            maximum - minimum >
            this.calibrationMaxSpread
          ) {
            state.samples = [angle];
          }

          if (state.samples.length >= this.calibrationFrames) {
            const sorted = [...state.samples].sort(
              (a, b) => a - b
            );

            state.baselineAngle =
              sorted[Math.floor(sorted.length / 2)];

            state.calibrated = true;
            state.samples = [];
          }

          results.push({
            handNumber: hand.handNumber,
            finger: finger.name,
            pressed: false,
            calibrated: state.calibrated,
          });

          continue;
        }

        // FINGER FLEXION
        const flexion =
          state.baselineAngle - angle;

        // ADAPTIVE BASELINE
        // Only adapt while the finger is resting.
        if (
          !state.pressed &&
          !state.candidate &&
          flexion >= -5 &&
          flexion <= 5
        ) {
          state.baselineAngle +=
            (angle - state.baselineAngle) *
            this.baselineAdaptation;
        }

        // PRESS DETECTION
        if (!state.pressed) {
          const shouldPress =
            flexion >= this.pressAngleDelta;

          if (shouldPress === state.candidate) {
            state.candidateFrames++;
          } else {
            state.candidate = shouldPress;
            state.candidateFrames = 1;
          }

          if (
            shouldPress &&
            state.candidateFrames >=
              this.pressConfirmationFrames
          ) {
            state.pressed = true;
            state.candidate = false;
            state.candidateFrames = 0;
          }
        } else {
          // RELEASE DETECTION
          const shouldRelease =
            flexion <= this.releaseAngleDelta;

          if (shouldRelease === state.candidate) {
            state.candidateFrames++;
          } else {
            state.candidate = shouldRelease;
            state.candidateFrames = 1;
          }

          if (
            shouldRelease &&
            state.candidateFrames >=
              this.releaseConfirmationFrames
          ) {
            state.pressed = false;
            state.candidate = false;
            state.candidateFrames = 0;
          }
        }

        results.push({
          handNumber: hand.handNumber,
          finger: finger.name,
          pressed: state.pressed,
          calibrated: state.calibrated,
        });
      }
    }

    // TRACKING LOSS
    for (const [id, state] of this.states) {
      if (!seen.has(id)) {
        state.missingFrames++;

        if (state.missingFrames > this.missingFrameGrace) {
          this.states.delete(id);
        }
      }
    }

    return results;
  }

  getDiagnostics(): FingerDiagnostic[] {
    return [...this.states.entries()].map(([id, state]) => ({
      id,
      handNumber: Number(id.split("-")[0]),
      finger: id.substring(id.indexOf("-") + 1),
      currentAngle: state.currentAngle,
      baselineAngle: state.baselineAngle,
      flexion: state.calibrated
        ? state.baselineAngle - state.filteredAngle
        : 0,
      calibrated: state.calibrated,
      pressed: state.pressed,
      candidate: state.candidate,
      missingFrames: state.missingFrames,
    }));
  }

  getCalibrationStatus(): CalibrationStatus {
    const states = [...this.states.values()];

    const totalFingers = states.length;

    const calibratedFingers = states.filter(
      (state) => state.calibrated
    ).length;

    const progress =
      totalFingers === 0
        ? 0
        : Math.round(
            (calibratedFingers / totalFingers) * 100
          );

    return {
      totalFingers,
      calibratedFingers,
      progress,
      ready:
        totalFingers > 0 &&
        totalFingers === calibratedFingers,
    };
  }

  reset() {
    this.states.clear();
  }
}
