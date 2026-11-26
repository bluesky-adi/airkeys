
export interface PianoZone {
  id: number;
  note: string;
  midi: number;
  startX: number;
  endX: number;
}

export const NOTE_NAMES = [
  "C", "C#", "D", "D#", "E", "F",
  "F#", "G", "G#", "A", "A#", "B",
] as const;

export type RootNote = (typeof NOTE_NAMES)[number];

export type ScaleName =
  | "chromatic"
  | "major"
  | "minor"
  | "pentatonic";

export const SCALE_INTERVALS: Record<ScaleName, number[]> = {
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  pentatonic: [0, 2, 4, 7, 9],
};

export function createPianoZones(
  startMidi = 48,
  endMidi = 72,
  scale: ScaleName = "chromatic",
  rootNote: RootNote = "C"
): PianoZone[] {
  const rootPitchClass = NOTE_NAMES.indexOf(rootNote);
  const allowedIntervals = SCALE_INTERVALS[scale];

  const notes: number[] = [];

  for (let midi = startMidi; midi <= endMidi; midi++) {
    const pitchClass = midi % 12;
    const relativePitch =
      (pitchClass - rootPitchClass + 12) % 12;

    if (allowedIntervals.includes(relativePitch)) {
      notes.push(midi);
    }
  }

  return notes.map((midi, index) => ({
    id: index + 1,
    midi,
    note: `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`,
    startX: index / notes.length,
    endX: (index + 1) / notes.length,
  }));
}

export function getPianoNote(
  x: number,
  zones: PianoZone[]
): string | null {
  if (x < 0 || x > 1 || zones.length === 0) {
    return null;
  }

  if (x === 1) {
    return zones[zones.length - 1].note;
  }

  const zone = zones.find(
    (zone) => x >= zone.startX && x < zone.endX
  );

  return zone?.note ?? null;
}

export function getScaleNotes(
  rootMidi: number,
  scale: ScaleName,
  octaves = 1
): number[] {
  const intervals = SCALE_INTERVALS[scale];
  const notes: number[] = [];

  for (let octave = 0; octave < octaves; octave++) {
    for (const interval of intervals) {
      notes.push(rootMidi + interval + octave * 12);
    }
  }

  return notes;
}
