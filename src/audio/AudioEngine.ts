
import * as Tone from "tone";

export type InstrumentPreset =
  | "piano"
  | "soft-piano"
  | "electric"
  | "synth";

type PresetOscillator = "sine" | "triangle" | "sawtooth";

interface PresetConfig {
  oscillator: PresetOscillator;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  volume: number;
}

const PRESETS: Record<InstrumentPreset, PresetConfig> = {
  piano: {
    oscillator: "triangle",
    attack: 0.012,
    decay: 0.22,
    sustain: 0.35,
    release: 0.45,
    volume: -8,
  },
  "soft-piano": {
    oscillator: "sine",
    attack: 0.045,
    decay: 0.35,
    sustain: 0.25,
    release: 0.7,
    volume: -9,
  },
  electric: {
    oscillator: "sine",
    attack: 0.008,
    decay: 0.18,
    sustain: 0.55,
    release: 0.3,
    volume: -7,
  },
  synth: {
    oscillator: "sawtooth",
    attack: 0.025,
    decay: 0.12,
    sustain: 0.8,
    release: 0.35,
    volume: -12,
  },
};

class AudioEngine {
  private synth: Tone.PolySynth | null = null;
  private initialized = false;
  private currentPreset: InstrumentPreset = "piano";

  async initialize(): Promise<void> {
    if (this.initialized) {
      await Tone.start();
      return;
    }

    await Tone.start();

    this.createSynth(this.currentPreset);
    this.initialized = true;
  }

  private createSynth(preset: InstrumentPreset): void {
    const config = PRESETS[preset];

    const synth = new Tone.PolySynth(Tone.Synth, {
      oscillator: {
        type: config.oscillator,
      },
      envelope: {
        attack: config.attack,
        decay: config.decay,
        sustain: config.sustain,
        release: config.release,
      },
    });

    synth.volume.value = config.volume;
    synth.maxPolyphony = 32;
    synth.toDestination();

    this.synth = synth;
    this.currentPreset = preset;
  }

  setPreset(preset: InstrumentPreset): void {
    if (this.currentPreset === preset) return;

    if (!this.initialized) {
      this.currentPreset = preset;
      return;
    }

    // Dispose the previous instrument before replacing it.
    this.synth?.releaseAll();
    this.synth?.dispose();

    this.synth = null;
    this.createSynth(preset);
  }

  getPreset(): InstrumentPreset {
    return this.currentPreset;
  }

  isInitialized(): boolean {
    return this.initialized && this.synth !== null;
  }

  now(): number {
    return Tone.now();
  }

  playNote(
    note: string,
    velocity = 0.7,
    time?: number
  ): void {
    if (!this.synth || !this.initialized) return;

    const safeVelocity = Math.max(
      0.01,
      Math.min(1, velocity)
    );

    this.synth.triggerAttack(
      note,
      time ?? Tone.now(),
      safeVelocity
    );
  }

  releaseNote(note: string, time?: number): void {
    if (!this.synth || !this.initialized) return;

    this.synth.triggerRelease(
      note,
      time ?? Tone.now()
    );
  }

  releaseAll(): void {
    if (!this.synth || !this.initialized) return;

    this.synth.releaseAll();
  }

  dispose(): void {
    if (this.synth) {
      this.synth.releaseAll();
      this.synth.dispose();
      this.synth = null;
    }

    this.initialized = false;
  }
}

export const audioEngine = new AudioEngine();
