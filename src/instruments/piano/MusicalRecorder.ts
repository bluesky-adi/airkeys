
import { audioEngine } from "../../audio/AudioEngine";

export interface MusicalEvent {
  type: "note-on" | "note-off";
  note: string;
  time: number;
  velocity?: number;
}

export interface MusicalRecording {
  id: string;
  title: string;
  createdAt: number;
  duration: number;
  events: MusicalEvent[];
}

export class MusicalRecorder {
  private events: MusicalEvent[] = [];
  private recording = false;
  private recordingStart = 0;

  private playbackTimers: ReturnType<typeof setTimeout>[] = [];
  private playbackNotes = new Set<string>();
  private playbackActive = false;

  startRecording(): void {
    this.stopPlayback();

    this.events = [];
    this.recordingStart = performance.now();
    this.recording = true;
  }

  recordNoteOn(note: string, velocity: number): void {
    if (!this.recording) return;

    this.events.push({
      type: "note-on",
      note,
      velocity,
      time: performance.now() - this.recordingStart,
    });
  }

  recordNoteOff(note: string): void {
    if (!this.recording) return;

    this.events.push({
      type: "note-off",
      note,
      time: performance.now() - this.recordingStart,
    });
  }

  stopRecording(title = "Untitled sketch"): MusicalRecording {
    const duration = this.recording
      ? performance.now() - this.recordingStart
      : 0;

    this.recording = false;

    // Close any notes still held when recording ends.
    const openNotes = new Set<string>();

    for (const event of this.events) {
      if (event.type === "note-on") {
        openNotes.add(event.note);
      } else {
        openNotes.delete(event.note);
      }
    }

    for (const note of openNotes) {
      this.events.push({
        type: "note-off",
        note,
        time: duration,
      });
    }

    this.events.sort((a, b) => a.time - b.time);

    return {
      id: `airkeys-${Date.now()}`,
      title,
      createdAt: Date.now(),
      duration,
      events: [...this.events],
    };
  }

  getRecording(): MusicalRecording | null {
    if (this.events.length === 0) return null;

    return {
      id: "airkeys-current",
      title: "Current sketch",
      createdAt: Date.now(),
      duration: this.events[this.events.length - 1].time,
      events: [...this.events],
    };
  }

  isRecording(): boolean {
    return this.recording;
  }

  play(recording: MusicalRecording): void {
    this.stopPlayback();

    if (recording.events.length === 0) return;

    this.playbackActive = true;

    for (const event of recording.events) {
      const timer = setTimeout(() => {
        if (!this.playbackActive) return;

        if (event.type === "note-on") {
          audioEngine.playNote(
            event.note,
            event.velocity ?? 0.7
          );

          this.playbackNotes.add(event.note);
        } else {
          audioEngine.releaseNote(event.note);
          this.playbackNotes.delete(event.note);
        }
      }, event.time);

      this.playbackTimers.push(timer);
    }

    const endTimer = setTimeout(() => {
      this.playbackActive = false;
      this.playbackTimers = [];
      this.playbackNotes.clear();
    }, recording.duration + 100);

    this.playbackTimers.push(endTimer);
  }

  stopPlayback(): void {
    this.playbackActive = false;

    for (const timer of this.playbackTimers) {
      clearTimeout(timer);
    }

    this.playbackTimers = [];

    for (const note of this.playbackNotes) {
      audioEngine.releaseNote(note);
    }

    this.playbackNotes.clear();
  }

  clear(): void {
    this.stopPlayback();
    this.events = [];
    this.recording = false;
  }
}

export const musicalRecorder = new MusicalRecorder();
