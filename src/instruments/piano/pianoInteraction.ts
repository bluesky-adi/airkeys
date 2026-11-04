
import {
  getPianoNote,
  createPianoZones,
  type PianoZone,
} from "./pianoMapper";

import type { SpatialHandData } from "../../components/spatial/SpatialPlayground";

export interface FingerNoteEvent {
  handNumber: number;
  finger: string;
  note: string;
}

export interface PianoInteractionResult {
  pressed: FingerNoteEvent[];
  released: FingerNoteEvent[];
}

export class PianoInteraction {
  private activeNotes = new Map<string, FingerNoteEvent>();

  update(
    hands: SpatialHandData[],
    zones: PianoZone[] = createPianoZones()
  ): PianoInteractionResult {
    const nextNotes = new Map<string, FingerNoteEvent>();

    hands.forEach((hand) => {
      hand.fingertips.forEach((finger) => {
        const note = getPianoNote(finger.x, zones);

        if (!note) return;

        const id = `${hand.handNumber}-${finger.name}`;

        nextNotes.set(id, {
          handNumber: hand.handNumber,
          finger: finger.name,
          note,
        });
      });
    });

    const pressed: FingerNoteEvent[] = [];
    const released: FingerNoteEvent[] = [];

    nextNotes.forEach((event, id) => {
      const previous = this.activeNotes.get(id);

      if (!previous || previous.note !== event.note) {
        if (previous) released.push(previous);
        pressed.push(event);
      }
    });

    this.activeNotes.forEach((event, id) => {
      if (!nextNotes.has(id)) {
        released.push(event);
      }
    });

    this.activeNotes = nextNotes;

    return { pressed, released };
  }

  reset(): FingerNoteEvent[] {
    const released = [...this.activeNotes.values()];
    this.activeNotes.clear();
    return released;
  }
}
