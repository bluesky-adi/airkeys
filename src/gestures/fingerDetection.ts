
import type {
  FingerName,
  HandState,
  Landmark,
} from "./types";

const FINGER_CONFIG: Record<
  FingerName,
  { joint: number; tip: number }
> = {
  thumb: { joint: 2, tip: 4 },
  index: { joint: 6, tip: 8 },
  middle: { joint: 10, tip: 12 },
  ring: { joint: 14, tip: 16 },
  pinky: { joint: 18, tip: 20 },
};

const WRIST_INDEX = 0;
const EXTENSION_THRESHOLD = 1.12;

function distance(a: Landmark, b: Landmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;

  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function analyzeHand(
  landmarks: Landmark[]
): HandState {
  if (landmarks.length !== 21) {
    throw new Error(
      `Expected 21 hand landmarks, received ${landmarks.length}`
    );
  }

  const wrist = landmarks[WRIST_INDEX];

  const fingers = {} as HandState["fingers"];
  const fingertips = {} as Record<FingerName, Landmark>;

  let extendedCount = 0;

  for (const [name, config] of Object.entries(FINGER_CONFIG) as [
    FingerName,
    { joint: number; tip: number }
  ][]) {
    const joint = landmarks[config.joint];
    const tip = landmarks[config.tip];

    const jointDistance = distance(wrist, joint);
    const tipDistance = distance(wrist, tip);

    let extended: boolean;

  if (name === "thumb") {
  const thumbMcp = landmarks[2];
  const thumbIp = landmarks[3];
  const thumbTip = landmarks[4];
  const indexMcp = landmarks[5];
  const pinkyMcp = landmarks[17];

  // Measure how straight the thumb is.
  const thumbLength = distance(thumbMcp, thumbTip);
  const thumbBaseLength = distance(thumbMcp, thumbIp);

  const straightness =
    thumbLength / Math.max(thumbBaseLength, 0.001);

  // Measure how far the thumb moves away from the index base.
  const tipToIndex = distance(thumbTip, indexMcp);
  const ipToIndex = distance(thumbIp, indexMcp);

  // Normalize using palm width.
  const palmWidth = distance(indexMcp, pinkyMcp);

  const separatedFromPalm =
    tipToIndex > palmWidth * 0.35 &&
    tipToIndex > ipToIndex + palmWidth * 0.08;

  extended = straightness > 1.45 && separatedFromPalm;
} else {
  extended =
    tipDistance > jointDistance * EXTENSION_THRESHOLD;
}

    fingers[name] = {
      name,
      extended,
      tip,
    };

    fingertips[name] = tip;

    if (extended) {
      extendedCount++;
    }
  }

  return {
    fingers,
    extendedCount,
    fingertips,
  };
}
