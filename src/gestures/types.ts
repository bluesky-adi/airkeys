
export type FingerName =
  | "thumb"
  | "index"
  | "middle"
  | "ring"
  | "pinky";

export interface Landmark {
  x: number;
  y: number;
  z: number;
}

export interface FingerState {
  name: FingerName;
  extended: boolean;
  tip: Landmark;
}

export interface HandState {
  fingers: Record<FingerName, FingerState>;
  extendedCount: number;
  fingertips: Record<FingerName, Landmark>;
}
