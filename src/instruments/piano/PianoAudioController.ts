
import { audioEngine } from "../../audio/AudioEngine";
import type { FingerNoteEvent } from "./pianoInteraction";
import { musicalRecorder } from "./MusicalRecorder";

export class PianoAudioController {
  private noteOwners = new Map<string, Set<string>>();
  private fingerNotes = new Map<string, string>();

  private sustainedNotes = new Set<string>();
  private sustainEnabled = false;

  private getOwnerId(event: FingerNoteEvent): string {
    return `${event.handNumber}-${event.finger}`;
  }

  press(event: FingerNoteEvent & { velocity?: number }): void {
    const owner = this.getOwnerId(event);

    // Ignore duplicate press events from the same owner.
    if (this.fingerNotes.get(owner) === event.note) return;

    this.releaseOwner(owner);

    let owners = this.noteOwners.get(event.note);

    if (!owners) {
      owners = new Set<string>();
      this.noteOwners.set(event.note, owners);
    }

    const wasSilent = owners.size === 0;

    owners.add(owner);
    this.fingerNotes.set(owner, event.note);

    // A new owner takes over a sustained note.
    this.sustainedNotes.delete(event.note);

    if (wasSilent) {
      const velocity = event.velocity ?? 0.7;

      audioEngine.playNote(event.note, velocity);
      musicalRecorder.recordNoteOn(event.note, velocity);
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

    // Another finger still owns this note.
    if (owners && owners.size > 0) return;

    this.noteOwners.delete(note);

    // Sustain keeps the sound alive after the last finger leaves.
    if (this.sustainEnabled) {
      this.sustainedNotes.add(note);
      return;
    }

    this.finishNote(note);
  }

  private finishNote(note: string): void {
    audioEngine.releaseNote(note);
    musicalRecorder.recordNoteOff(note);
    this.sustainedNotes.delete(note);
  }

  setSustain(enabled: boolean): void {
    if (this.sustainEnabled === enabled) return;

    this.sustainEnabled = enabled;

    if (!enabled) {
      // Release only notes without active finger owners.
      for (const note of [...this.sustainedNotes]) {
        const owners = this.noteOwners.get(note);

        if (!owners || owners.size === 0) {
          this.finishNote(note);
        }
      }
    }
  }

  isSustainEnabled(): boolean {
    return this.sustainEnabled;
  }

  setPreset(
    preset: "piano" | "soft-piano" | "electric" | "synth"
  ): void {
    // Changing the sound while notes are active is unsafe.
    // Release all old voices and clear ownership first.
    this.reset();

    audioEngine.setPreset(preset);
  }

  reset(): void {
    for (const note of this.noteOwners.keys()) {
      audioEngine.releaseNote(note);
      musicalRecorder.recordNoteOff(note);
    }

    for (const note of this.sustainedNotes) {
      audioEngine.releaseNote(note);
      musicalRecorder.recordNoteOff(note);
    }

    this.noteOwners.clear();
    this.fingerNotes.clear();
    this.sustainedNotes.clear();

    this.sustainEnabled = false;
  }

  getActiveNotes(): string[] {
    return [
      ...new Set([
        ...this.noteOwners.keys(),
        ...this.sustainedNotes,
      ]),
    ];
  }
}

export const pianoAudioController = new PianoAudioController();
