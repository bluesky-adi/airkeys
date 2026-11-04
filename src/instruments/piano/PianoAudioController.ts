import { audioEngine } from "../../audio/AudioEngine";
import type { FingerNoteEvent } from "./pianoInteraction";

export class PianoAudioController {
  private noteOwners = new Map<string, Set<string>>();
  private fingerNotes = new Map<string, string>();

  private getOwnerId(event: FingerNoteEvent): string {
    return `${event.handNumber}-${event.finger}`;
  }

  press(event: FingerNoteEvent): void {
    const owner = this.getOwnerId(event);

    // Don't register the same finger twice.
    if (this.fingerNotes.get(owner) === event.note) return;

    // If this finger was playing another note, release that ownership.
    this.releaseOwner(owner);

    let owners = this.noteOwners.get(event.note);

    if (!owners) {
      owners = new Set<string>();
      this.noteOwners.set(event.note, owners);
    }

    const wasSilent = owners.size === 0;

    owners.add(owner);
    this.fingerNotes.set(owner, event.note);

    // Only attack when the first finger enters this note.
    if (wasSilent) {
      audioEngine.playNote(event.note);
    }
  }

  release(event: FingerNoteEvent): void {
    this.releaseOwner(this.getOwnerId(event));
  }

  private releaseOwner(owner: string): void {
    const note = this.fingerNotes.get(owner);

    if (!note) return;

    const owners = this.noteOwners.get(note);

    owners?.delete(owner);
    this.fingerNotes.delete(owner);

    // Release only when the final finger leaves.
    if (owners && owners.size === 0) {
      audioEngine.releaseNote(note);
      this.noteOwners.delete(note);
    }
  }

  reset(): void {
    for (const [note, owners] of this.noteOwners) {
      if (owners.size > 0) {
        audioEngine.releaseNote(note);
      }
    }

    this.noteOwners.clear();
    this.fingerNotes.clear();
  }
}

export const pianoAudioController = new PianoAudioController();