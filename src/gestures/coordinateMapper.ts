
import type { FingertipPosition } from "./fingertipTracker";

export interface CoordinateBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface MappedPosition {
  name: FingertipPosition["name"];
  x: number;
  y: number;
  z: number;
}

export interface MapperOptions {
  mirrorX?: boolean;
  bounds?: CoordinateBounds;
}

const DEFAULT_BOUNDS: CoordinateBounds = {
  minX: 0,
  maxX: 1,
  minY: 0,
  maxY: 1,
};

function clamp(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function normalize(
  value: number,
  min: number,
  max: number
): number {
  if (max <= min) {
    throw new Error("Coordinate maximum must be greater than minimum.");
  }

  return clamp((value - min) / (max - min));
}

export function mapFingertip(
  fingertip: FingertipPosition,
  options: MapperOptions = {}
): MappedPosition {
  const {
    mirrorX = false,
    bounds = DEFAULT_BOUNDS,
  } = options;

  const normalizedX = normalize(
    fingertip.x,
    bounds.minX,
    bounds.maxX
  );

  const normalizedY = normalize(
    fingertip.y,
    bounds.minY,
    bounds.maxY
  );

  return {
    name: fingertip.name,
    x: mirrorX ? 1 - normalizedX : normalizedX,
    y: normalizedY,
    z: fingertip.z,
  };
}

export function mapFingertips(
  fingertips: FingertipPosition[],
  options: MapperOptions = {}
): MappedPosition[] {
  return fingertips.map((fingertip) =>
    mapFingertip(fingertip, options)
  );
}
