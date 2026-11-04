
export type ChordType =
  | "major"
  | "minor"
  | "diminished"
  | "augmented"
  | "major7"
  | "minor7"
  | "dominant7";

export interface ChordDefinition {
  name: ChordType;
  intervals: number[];
}

export const CHORD_TYPES: ChordDefinition[] = [
  {
    name: "major",
    intervals: [0, 4, 7],
  },
  {
    name: "minor",
    intervals: [0, 3, 7],
  },
  {
    name: "diminished",
    intervals: [0, 3, 6],
  },
  {
    name: "augmented",
    intervals: [0, 4, 8],
  },
  {
    name: "major7",
    intervals: [0, 4, 7, 11],
  },
  {
    name: "minor7",
    intervals: [0, 3, 7, 10],
  },
  {
    name: "dominant7",
    intervals: [0, 4, 7, 10],
  },
];

export function buildChord(
  rootMidi: number,
  chordType: ChordType
): number[] {
  const chord = CHORD_TYPES.find(
    (item) => item.name === chordType
  );

  if (!chord) {
    throw new Error(`Unknown chord type: ${chordType}`);
  }

  return chord.intervals.map(
    (interval) => rootMidi + interval
  );
}

export function midiToNote(midi: number): string {
  const notes = [
    "C",
    "C#",
    "D",
    "D#",
    "E",
    "F",
    "F#",
    "G",
    "G#",
    "A",
    "A#",
    "B",
  ];

  return `${notes[midi % 12]}${Math.floor(midi / 12) - 1}`;
}
