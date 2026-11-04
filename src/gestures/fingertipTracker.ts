import type { FingerName, Landmark } from "./types";

export interface FingertipPosition {
  name: FingerName;
  x: number;
  y: number;
  z: number;
}

const FINGERTIP_INDICES: Record<FingerName, number> = {
  thumb: 4,
  index: 8,
  middle: 12,
  ring: 16,
  pinky: 20,
};

export function trackFingertips(
  landmarks: Landmark[]
): FingertipPosition[] {
  if (landmarks.length !== 21) {
    throw new Error(
      `Expected 21 landmarks, received ${landmarks.length}`
    );
  }

  return (
    Object.entries(FINGERTIP_INDICES) as [
      FingerName,
      number
    ][]
  ).map(([name, index]) => {
    const point = landmarks[index];

    return {
      name,
      x: point.x,
      y: point.y,
      z: point.z,
    };
  });
}