
import type { Landmark, FingerName } from "./types";

export interface JointAngles {
  mcp: number | null;
  pip: number | null;
  dip: number | null;
}

export interface FingerAnalysis {
  name: FingerName;
  extended: boolean;
  extensionScore: number;
  tip: Landmark;
  angles: JointAngles;

  // Combined articulation measurement used by the press detector.
  curlAngle: number | null;

  // Fingertip distance from wrist, normalized by palm height.
  normalizedReach: number;
}

export interface PalmGeometry {
  center: Landmark;
  width: number;
  height: number;
  orientation: number;
}

export interface HandAnalysis {
  valid: boolean;
  fingers: Record<FingerName, FingerAnalysis>;
  extendedCount: number;
  fingertips: Record<FingerName, Landmark>;
  palmWidth: number;
  palmHeight: number;
  palm: PalmGeometry;
}

type Point = Landmark;

const FINGER_INDICES: Record<
  Exclude<FingerName, "thumb">,
  { mcp: number; pip: number; dip: number; tip: number }
> = {
  index: { mcp: 5, pip: 6, dip: 7, tip: 8 },
  middle: { mcp: 9, pip: 10, dip: 11, tip: 12 },
  ring: { mcp: 13, pip: 14, dip: 15, tip: 16 },
  pinky: { mcp: 17, pip: 18, dip: 19, tip: 20 },
};

function distance3D(a: Point, b: Point): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;

  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function averageAngle(
  first: number | null,
  second: number | null,
  firstWeight = 0.65
): number | null {
  if (first === null && second === null) return null;
  if (first === null) return second;
  if (second === null) return first;

  return first * firstWeight + second * (1 - firstWeight);
}

function jointAngle(
  a: Point,
  b: Point,
  c: Point
): number | null {
  const ba = {
    x: a.x - b.x,
    y: a.y - b.y,
    z: a.z - b.z,
  };

  const bc = {
    x: c.x - b.x,
    y: c.y - b.y,
    z: c.z - b.z,
  };

  const magnitudeBA = Math.sqrt(
    ba.x ** 2 + ba.y ** 2 + ba.z ** 2
  );

  const magnitudeBC = Math.sqrt(
    bc.x ** 2 + bc.y ** 2 + bc.z ** 2
  );

  if (
    magnitudeBA < 0.000001 ||
    magnitudeBC < 0.000001
  ) {
    return null;
  }

  const dot =
    ba.x * bc.x +
    ba.y * bc.y +
    ba.z * bc.z;

  const cosine = Math.max(
    -1,
    Math.min(1, dot / (magnitudeBA * magnitudeBC))
  );

  return Math.acos(cosine) * (180 / Math.PI);
}

function validLandmarks(landmarks: Point[]): boolean {
  return (
    landmarks.length === 21 &&
    landmarks.every(
      (point) =>
        Number.isFinite(point.x) &&
        Number.isFinite(point.y) &&
        Number.isFinite(point.z)
    )
  );
}

function analyzeRegularFinger(
  landmarks: Point[],
  name: Exclude<FingerName, "thumb">,
  palmHeight: number
): FingerAnalysis {
  const indices = FINGER_INDICES[name];

  const wrist = landmarks[0];
  const mcp = landmarks[indices.mcp];
  const pip = landmarks[indices.pip];
  const dip = landmarks[indices.dip];
  const tip = landmarks[indices.tip];

  const pipAngle = jointAngle(mcp, pip, dip);
  const dipAngle = jointAngle(pip, dip, tip);
  const mcpAngle = jointAngle(wrist, mcp, pip);

  const wristToTip = distance3D(wrist, tip);
  const wristToPip = distance3D(wrist, pip);

  const extensionScore =
    wristToPip > 0
      ? wristToTip / wristToPip
      : 0;

  const curlAngle = averageAngle(
    pipAngle,
    dipAngle,
    0.65
  );

  const extended =
    pipAngle !== null &&
    dipAngle !== null &&
    pipAngle > 145 &&
    dipAngle > 135 &&
    extensionScore > 1.12;

  return {
    name,
    extended,
    extensionScore,
    tip,
    angles: {
      mcp: mcpAngle,
      pip: pipAngle,
      dip: dipAngle,
    },
    curlAngle,
    normalizedReach:
      palmHeight > 0
        ? wristToTip / palmHeight
        : 0,
  };
}

function analyzeThumb(
  landmarks: Point[],
  palmHeight: number
): FingerAnalysis {
  const wrist = landmarks[0];
  const cmc = landmarks[1];
  const mcp = landmarks[2];
  const ip = landmarks[3];
  const tip = landmarks[4];
  const indexMcp = landmarks[5];

  const mcpAngle = jointAngle(cmc, mcp, ip);
  const ipAngle = jointAngle(mcp, ip, tip);

  const thumbLength = distance3D(cmc, tip);
  const baseLength = distance3D(cmc, mcp);
  const separation = distance3D(tip, indexMcp);

  const extensionScore =
    baseLength > 0
      ? thumbLength / baseLength
      : 0;

  const curlAngle = averageAngle(
    mcpAngle,
    ipAngle,
    0.65
  );

  const extended =
    mcpAngle !== null &&
    ipAngle !== null &&
    mcpAngle > 125 &&
    ipAngle > 145 &&
    separation > 0.07 &&
    distance3D(wrist, tip) > distance3D(wrist, mcp);

  return {
    name: "thumb",
    extended,
    extensionScore,
    tip,
    angles: {
      mcp: mcpAngle,
      pip: null,
      dip: ipAngle,
    },
    curlAngle,
    normalizedReach:
      palmHeight > 0
        ? distance3D(wrist, tip) / palmHeight
        : 0,
  };
}

function calculatePalmGeometry(
  landmarks: Point[]
): PalmGeometry {
  const wrist = landmarks[0];
  const indexMcp = landmarks[5];
  const middleMcp = landmarks[9];
  const ringMcp = landmarks[13];
  const pinkyMcp = landmarks[17];

  const centerPoints = [
    wrist,
    indexMcp,
    middleMcp,
    ringMcp,
    pinkyMcp,
  ];

  const center = {
    x:
      centerPoints.reduce((sum, point) => sum + point.x, 0) /
      centerPoints.length,
    y:
      centerPoints.reduce((sum, point) => sum + point.y, 0) /
      centerPoints.length,
    z:
      centerPoints.reduce((sum, point) => sum + point.z, 0) /
      centerPoints.length,
  };

  const width = distance3D(indexMcp, pinkyMcp);
  const height = distance3D(wrist, middleMcp);

  // Image-plane orientation of the wrist-to-middle-MCP axis.
  const orientation =
    Math.atan2(
      middleMcp.y - wrist.y,
      middleMcp.x - wrist.x
    ) *
    (180 / Math.PI);

  return {
    center,
    width,
    height,
    orientation,
  };
}

export function analyzeHandGeometry(
  landmarks: Point[]
): HandAnalysis | null {
  if (!validLandmarks(landmarks)) {
    return null;
  }

  const palm = calculatePalmGeometry(landmarks);

  const thumb = analyzeThumb(landmarks, palm.height);
  const index = analyzeRegularFinger(
    landmarks,
    "index",
    palm.height
  );
  const middle = analyzeRegularFinger(
    landmarks,
    "middle",
    palm.height
  );
  const ring = analyzeRegularFinger(
    landmarks,
    "ring",
    palm.height
  );
  const pinky = analyzeRegularFinger(
    landmarks,
    "pinky",
    palm.height
  );

  const fingers: Record<FingerName, FingerAnalysis> = {
    thumb,
    index,
    middle,
    ring,
    pinky,
  };

  const fingertips: Record<FingerName, Landmark> = {
    thumb: landmarks[4],
    index: landmarks[8],
    middle: landmarks[12],
    ring: landmarks[16],
    pinky: landmarks[20],
  };

  const extendedCount = Object.values(fingers).filter(
    (finger) => finger.extended
  ).length;

  return {
    valid: true,
    fingers,
    extendedCount,
    fingertips,
    palmWidth: palm.width,
    palmHeight: palm.height,
    palm,
  };
}
