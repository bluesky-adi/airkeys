
interface HandPoint {
  x: number;
  y: number;
  z: number;
}

interface HandednessResult {
  categoryName?: string;
  score?: number;
}

interface TrackedHand {
  id: number;
  center: HandPoint;
  missingFrames: number;
}

export class HandIdentityTracker {
  private tracks = new Map<number, TrackedHand>();

  private readonly maxMissingFrames = 15;
  private readonly handednessConfidence = 0.65;
  private readonly maxMatchDistance = 0.3;

  private getCenter(landmarks: HandPoint[]): HandPoint {
    const indices = [0, 5, 9, 13, 17];

    const points = indices
      .map((index) => landmarks[index])
      .filter(Boolean);

    return {
      x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
      y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
      z: points.reduce((sum, point) => sum + point.z, 0) / points.length,
    };
  }

  private distance(a: HandPoint, b: HandPoint): number {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;

    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  update(
    hands: HandPoint[][],
    handedness?: HandednessResult[][]
  ): number[] {
    const centers = hands.map((landmarks) =>
      this.getCenter(landmarks)
    );

    const identities: (number | null)[] =
      hands.map(() => null);

    const assigned = new Set<number>();

    // First use reliable MediaPipe handedness.
    hands.forEach((_, index) => {
      const result = handedness?.[index]?.[0];

      if (
        !result ||
        (result.score !== undefined &&
          result.score < this.handednessConfidence)
      ) {
        return;
      }

      const id =
        result.categoryName === "Left"
          ? 1
          : result.categoryName === "Right"
            ? 2
            : null;

      if (id === null || assigned.has(id)) return;

      identities[index] = id;
      assigned.add(id);
    });

    // Match hands without reliable handedness to their previous
    // spatial positions.
    hands.forEach((_, index) => {
      if (identities[index] !== null) return;

      let bestId: number | null = null;
      let bestDistance = this.maxMatchDistance;

      for (const [id, track] of this.tracks) {
        if (assigned.has(id)) continue;
        if (track.missingFrames > this.maxMissingFrames) continue;

        const distance = this.distance(
          centers[index],
          track.center
        );

        if (distance < bestDistance) {
          bestDistance = distance;
          bestId = id;
        }
      }

      if (bestId !== null) {
        identities[index] = bestId;
        assigned.add(bestId);
      }
    });

    // Allocate unused identities to genuinely new hands.
    hands.forEach((_, index) => {
      if (identities[index] !== null) return;

      const availableId = [1, 2].find(
        (id) => !assigned.has(id)
      );

      if (availableId !== undefined) {
        identities[index] = availableId;
        assigned.add(availableId);
      }
    });

    // Update tracks and age missing identities.
    for (const [id, track] of this.tracks) {
      if (!assigned.has(id)) {
        track.missingFrames++;

        if (track.missingFrames > this.maxMissingFrames) {
          this.tracks.delete(id);
        }
      }
    }

    identities.forEach((identity, index) => {
      if (identity === null) return;

      this.tracks.set(identity, {
        id: identity,
        center: centers[index],
        missingFrames: 0,
      });
    });

    return identities.map((identity, index) =>
      identity ?? index + 1
    );
  }

  reset() {
    this.tracks.clear();
  }
}
