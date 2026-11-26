
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { HandLandmarker } from "@mediapipe/tasks-vision";

import { startCamera, stopCamera } from "../../vision/camera";
import { createHandLandmarker } from "../../vision/handLandmarker";

import { analyzeHandGeometry } from "../../gestures/handAnalysis";
import { trackFingertips } from "../../gestures/fingertipTracker";
import { mapFingertips } from "../../gestures/coordinateMapper";
import { HandIdentityTracker } from "../../gestures/handIdentityTracker";

import {
  FingerPressDetector,
  type FingerDiagnostic,
} from "../../gestures/fingerPressDetector";

import type { InstrumentPreset } from "../../audio/AudioEngine";

import {
  NOTE_NAMES,
  createPianoZones,
  getPianoNote,
  type RootNote,
  type ScaleName,
} from "../../instruments/piano/pianoMapper";

import {
  musicalRecorder,
  type MusicalRecording,
} from "../../instruments/piano/MusicalRecorder";

import { PianoInteraction } from "../../instruments/piano/pianoInteraction";
import { pianoAudioController } from "../../instruments/piano/PianoAudioController";

import SpatialPlayground, {
  type SpatialHandData,
} from "../spatial/SpatialPlayground";

interface CameraPreviewProps {
  audioReady: boolean;
  showDiagnostics?: boolean;
}

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const FINGERTIP_INDICES = [4, 8, 12, 16, 20];

const FINGERTIP_COLORS = [
  "#ed795f",
  "#83a77d",
  "#70a8c7",
  "#b9a9d8",
  "#d6ae63",
];

const FINGERTIP_NAMES = ["T", "I", "M", "R", "P"];

const FINGER_NAMES = [
  "thumb",
  "index",
  "middle",
  "ring",
  "pinky",
] as const;

const FINGER_LABELS: Record<string, string> = {
  thumb: "Thumb",
  index: "Index",
  middle: "Middle",
  ring: "Ring",
  pinky: "Pinky",
};

const SCALE_OPTIONS: { value: ScaleName; label: string }[] = [
  { value: "chromatic", label: "Chromatic" },
  { value: "major", label: "Major" },
  { value: "minor", label: "Minor" },
  { value: "pentatonic", label: "Pentatonic" },
];

const PRESET_OPTIONS: { value: InstrumentPreset; label: string }[] = [
  { value: "piano", label: "Grand piano" },
  { value: "soft-piano", label: "Soft piano" },
  { value: "electric", label: "Electric keys" },
  { value: "synth", label: "Synth" },
];

function CameraPreview({
  audioReady,
  showDiagnostics = false,
}: CameraPreviewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const animationRef = useRef<number | null>(null);

  const pianoInteractionRef = useRef(new PianoInteraction());
  const fingerPressDetectorRef = useRef(new FingerPressDetector());
  const handIdentityTrackerRef = useRef(new HandIdentityTracker());

  const fingerHistoryRef = useRef<
    Record<string, { candidate: boolean; count: number; stable: boolean }>
  >({});

  const initializingRef = useRef(false);

  const [status, setStatus] = useState("Camera is waiting");
  const [loading, setLoading] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [handCount, setHandCount] = useState(0);

  const [performanceStats, setPerformanceStats] = useState({
    fps: 0,
    processingMs: 0,
  });

  const frameMetricsRef = useRef({
    windowStart: 0,
    frames: 0,
    totalProcessingMs: 0,
  });

  const [fingerSummary, setFingerSummary] = useState<string[]>([]);
  const [fingertipPositions, setFingertipPositions] =
    useState<SpatialHandData[]>([]);
  const [pressedFingerIds, setPressedFingerIds] = useState<string[]>([]);
  const [activePianoNotes, setActivePianoNotes] = useState<string[]>([]);
  const [fingerDiagnostics, setFingerDiagnostics] =
    useState<FingerDiagnostic[]>([]);

  const diagnosticsUpdateRef = useRef(0);

  const [calibrationStatus, setCalibrationStatus] = useState({
    totalFingers: 0,
    calibratedFingers: 0,
    progress: 0,
    ready: false,
  });

  // ---------------------------------------------------------
  // STUDIO CONFIGURATION
  // ---------------------------------------------------------

  const [selectedScale, setSelectedScale] =
    useState<ScaleName>("chromatic");

  const [selectedRoot, setSelectedRoot] =
    useState<RootNote>("C");

  const [selectedPreset, setSelectedPreset] =
    useState<InstrumentPreset>("piano");

  const [sustainEnabled, setSustainEnabled] = useState(false);

  const [pianoZones, setPianoZones] = useState(() =>
    createPianoZones(48, 72, "chromatic", "C")
  );

  const pianoZonesRef = useRef(pianoZones);

  // ---------------------------------------------------------
  // RECORDING STATE
  // ---------------------------------------------------------

  const [isRecording, setIsRecording] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  const [recordingData, setRecordingData] =
    useState<MusicalRecording | null>(null);

  const [recordingElapsed, setRecordingElapsed] = useState(0);

  const recordingStartRef = useRef(0);

  const playbackTimerRef =
    useRef<ReturnType<typeof setTimeout> | null>(null);

  // ---------------------------------------------------------
  // CANVAS LANDMARK DRAWING
  // ---------------------------------------------------------

  function drawLandmarks(
    ctx: CanvasRenderingContext2D,
    landmarks: { x: number; y: number }[],
    width: number,
    height: number
  ) {
    ctx.strokeStyle = "#b9a9d8";
    ctx.lineWidth = 2.5;

    for (const [start, end] of HAND_CONNECTIONS) {
      const first = landmarks[start];
      const second = landmarks[end];

      if (!first || !second) continue;

      ctx.beginPath();
      ctx.moveTo(first.x * width, first.y * height);
      ctx.lineTo(second.x * width, second.y * height);
      ctx.stroke();
    }

    for (const point of landmarks) {
      ctx.beginPath();
      ctx.arc(point.x * width, point.y * height, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = "#fffaf0";
      ctx.fill();
    }

    FINGERTIP_INDICES.forEach((landmarkIndex, index) => {
      const point = landmarks[landmarkIndex];
      if (!point) return;

      ctx.beginPath();
      ctx.arc(point.x * width, point.y * height, 7, 0, Math.PI * 2);
      ctx.fillStyle = FINGERTIP_COLORS[index];
      ctx.fill();

      ctx.fillStyle = "#25251f";
      ctx.font = "bold 10px Arial";
      ctx.textAlign = "center";
      ctx.fillText(
        FINGERTIP_NAMES[index],
        point.x * width,
        point.y * height - 12
      );
    });
  }

  // ---------------------------------------------------------
  // FINGER STATE SMOOTHING
  // ---------------------------------------------------------

  function smoothFingerState(id: string, current: boolean): boolean {
    const history = fingerHistoryRef.current;

    if (!history[id]) {
      history[id] = {
        candidate: current,
        count: 1,
        stable: current,
      };

      return current;
    }

    const state = history[id];

    if (state.candidate === current) {
      state.count++;
    } else {
      state.candidate = current;
      state.count = 1;
    }

    if (state.count >= 3) {
      state.stable = current;
    }

    return state.stable;
  }

  // ---------------------------------------------------------
  // SPATIAL DISPLAY
  // ---------------------------------------------------------

  function updateSpatialDisplay(mappedHands: SpatialHandData[]) {
    setFingertipPositions((previous) => {
      const unchanged =
        previous.length === mappedHands.length &&
        previous.every((hand, handIndex) => {
          const next = mappedHands[handIndex];

          return (
            hand.handNumber === next.handNumber &&
            hand.fingertips.length === next.fingertips.length &&
            hand.fingertips.every((finger, fingerIndex) => {
              const nextFinger = next.fingertips[fingerIndex];

              return (
                finger.name === nextFinger.name &&
                finger.x === nextFinger.x &&
                finger.y === nextFinger.y &&
                finger.z === nextFinger.z
              );
            })
          );
        });

      return unchanged ? previous : mappedHands;
    });
  }

  // ---------------------------------------------------------
  // PIANO INTERACTION
  // ---------------------------------------------------------

  function processPianoInteraction(
    mappedHands: SpatialHandData[],
    nextPressedFingerIds: string[]
  ) {
    const zones = pianoZonesRef.current;

    const pressedHands = mappedHands
      .map((hand) => ({
        ...hand,
        fingertips: hand.fingertips.filter((finger) =>
          nextPressedFingerIds.includes(
            `${hand.handNumber}-${finger.name}`
          )
        ),
      }))
      .filter((hand) => hand.fingertips.length > 0);

    const result = pianoInteractionRef.current.update(
      pressedHands,
      zones
    );

    result.released.forEach((event) => {
      pianoAudioController.release(event);
    });

    result.pressed.forEach((event) => {
      // Avoid introducing new live notes while a recording is being played.
      if (!isPlaying) {
        pianoAudioController.press(event);
      }
    });

    const currentlyActive = new Set<string>();

    pressedHands.forEach((hand) => {
      hand.fingertips.forEach((finger) => {
        const note = getPianoNote(finger.x, zones);
        if (note) currentlyActive.add(note);
      });
    });

    setActivePianoNotes((previous) => {
      const next = [...currentlyActive];

      const unchanged =
        previous.length === next.length &&
        previous.every((note) => next.includes(note));

      return unchanged ? previous : next;
    });
  }

  // ---------------------------------------------------------
  // STUDIO CONTROL HANDLERS
  // ---------------------------------------------------------

  function updatePianoConfiguration(
    scale: ScaleName,
    root: RootNote
  ) {
    const released = pianoInteractionRef.current.reset();

    released.forEach((event) => {
      pianoAudioController.release(event);
    });

    // Reset remaining note ownership so no old zone remains active.
    pianoAudioController.reset();

    const nextZones = createPianoZones(48, 72, scale, root);

    pianoZonesRef.current = nextZones;
    setPianoZones(nextZones);

    setSelectedScale(scale);
    setSelectedRoot(root);
    setActivePianoNotes([]);
  }

  function changeInstrumentPreset(preset: InstrumentPreset) {
    pianoAudioController.setPreset(preset);

    setSelectedPreset(preset);
    setSustainEnabled(false);
    setActivePianoNotes([]);
  }

  function toggleSustain() {
    const next = !pianoAudioController.isSustainEnabled();

    pianoAudioController.setSustain(next);
    setSustainEnabled(next);
  }

  // ---------------------------------------------------------
  // RECORDING CONTROLS
  // ---------------------------------------------------------

  function startRecording() {
    if (isRecording || isPlaying) return;

    musicalRecorder.startRecording();

    recordingStartRef.current = performance.now();

    setRecordingElapsed(0);
    setRecordingData(null);
    setIsRecording(true);
  }

  function stopRecording() {
    if (!isRecording) return;

    const recording = musicalRecorder.stopRecording("AirKeys sketch");

    setRecordingData(recording);
    setRecordingElapsed(recording.duration);
    setIsRecording(false);
  }

  function stopPlayback() {
    musicalRecorder.stopPlayback();

    if (playbackTimerRef.current !== null) {
      clearTimeout(playbackTimerRef.current);
      playbackTimerRef.current = null;
    }

    setIsPlaying(false);
  }

  function playRecording() {
    if (
      !recordingData ||
      isRecording ||
      recordingData.events.length === 0
    ) {
      return;
    }

    if (isPlaying) {
      stopPlayback();
      return;
    }

    // Release any live notes before playback starts.
    pianoInteractionRef.current.reset();
    pianoAudioController.reset();
    setActivePianoNotes([]);

    musicalRecorder.play(recordingData);
    setIsPlaying(true);

    playbackTimerRef.current = setTimeout(() => {
      setIsPlaying(false);
      playbackTimerRef.current = null;
    }, recordingData.duration + 300);
  }

  function clearRecording() {
    stopPlayback();

    if (isRecording) {
      musicalRecorder.stopRecording("AirKeys sketch");
    }

    musicalRecorder.clear();

    setRecordingData(null);
    setRecordingElapsed(0);
    setIsRecording(false);
  }

  // ---------------------------------------------------------
  // RECORDING TIMER
  // ---------------------------------------------------------

  useEffect(() => {
    if (!isRecording) return;

    const interval = window.setInterval(() => {
      setRecordingElapsed(
        performance.now() - recordingStartRef.current
      );
    }, 100);

    return () => window.clearInterval(interval);
  }, [isRecording]);

  // ---------------------------------------------------------
  // HAND DETECTION LOOP
  // ---------------------------------------------------------

  function detectHands() {
    const frameStart = performance.now();

    const video = videoRef.current;
    const canvas = canvasRef.current;
    const landmarker = landmarkerRef.current;

    if (!video || !canvas || !landmarker) return;

    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      const width = video.videoWidth;
      const height = video.videoHeight;

      if (width > 0 && height > 0) {
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }

        const ctx = canvas.getContext("2d");

        if (ctx) {
          ctx.clearRect(0, 0, width, height);

          const results = landmarker.detectForVideo(
            video,
            performance.now()
          );

          const hands = results.landmarks;

          const handIdentities = handIdentityTrackerRef.current.update(
            hands,
            results.handedness
          );

          const mappedHands: SpatialHandData[] = hands.map(
            (landmarks, index) => {
              const handNumber = handIdentities[index];

              return {
                handNumber,
                fingertips: mapFingertips(
                  trackFingertips(landmarks),
                  { mirrorX: true }
                ),
              };
            }
          );

          // Analyze every hand once per frame.
          const handAnalyses = hands.map((landmarks) =>
            analyzeHandGeometry(landmarks)
          );

          // Pass individual joint angles into the press detector.
          const fingerAngles = handAnalyses.flatMap(
            (analysis, index) => {
              if (!analysis) return [];

              const handNumber = mappedHands[index].handNumber;

              return FINGER_NAMES.map((name) => {
                const finger = analysis.fingers[name];

                return {
                  handNumber,
                  finger: name,
                  angle: finger.curlAngle,
                };
              });
            }
          );

          const pressResults = fingerPressDetectorRef.current.update(
            mappedHands,
            fingerAngles
          );

          // Update diagnostics at approximately 10 FPS.
          const now = performance.now();

          if (now - diagnosticsUpdateRef.current >= 100) {
            diagnosticsUpdateRef.current = now;

            setFingerDiagnostics(
              fingerPressDetectorRef.current.getDiagnostics()
            );
          }

          const calibration =
            fingerPressDetectorRef.current.getCalibrationStatus();

          setCalibrationStatus((previous) => {
            if (
              previous.totalFingers === calibration.totalFingers &&
              previous.calibratedFingers === calibration.calibratedFingers &&
              previous.progress === calibration.progress &&
              previous.ready === calibration.ready
            ) {
              return previous;
            }

            return calibration;
          });

          const nextPressedFingerIds = calibration.ready
            ? pressResults
                .filter(
                  (finger) => finger.pressed && finger.calibrated
                )
                .map(
                  (finger) =>
                    `${finger.handNumber}-${finger.finger}`
                )
            : [];

          setPressedFingerIds((previous) => {
            const unchanged =
              previous.length === nextPressedFingerIds.length &&
              previous.every(
                (id, index) => id === nextPressedFingerIds[index]
              );

            return unchanged ? previous : nextPressedFingerIds;
          });

          processPianoInteraction(
            mappedHands,
            nextPressedFingerIds
          );

          updateSpatialDisplay(mappedHands);

          for (const landmarks of hands) {
            drawLandmarks(ctx, landmarks, width, height);
          }

          const summaries = hands.map((_, index) => {
            const analysis = handAnalyses[index];

            if (!analysis) {
              return `Hand ${mappedHands[index]?.handNumber ?? index + 1} | Invalid landmarks`;
            }

            const states = FINGER_NAMES.map((name) => {
              const finger = analysis.fingers[name];

              const extended = smoothFingerState(
                `${mappedHands[index]?.handNumber ?? index + 1}-${name}`,
                finger.extended
              );

              const angle =
                finger.angles.pip ??
                finger.angles.dip ??
                finger.angles.mcp;

              const angleText =
                angle !== null ? `${Math.round(angle)}°` : "N/A";

              return `${name}: ${
                extended ? "Extended" : "Folded"
              } (${angleText})`;
            });

            return (
              `Hand ${mappedHands[index]?.handNumber ?? index + 1} | ` +
              `${analysis.extendedCount}/5 extended | ` +
              states.join(" | ")
            );
          });

          setFingerSummary((previous) => {
            const unchanged =
              previous.length === summaries.length &&
              previous.every(
                (value, index) => value === summaries[index]
              );

            return unchanged ? previous : summaries;
          });

          setHandCount((current) =>
            current === hands.length ? current : hands.length
          );
        }
      }
    }

    // Performance telemetry.
    const frameEnd = performance.now();
    const processingMs = frameEnd - frameStart;

    const metrics = frameMetricsRef.current;

    if (metrics.windowStart === 0) {
      metrics.windowStart = frameEnd;
    }

    metrics.frames++;
    metrics.totalProcessingMs += processingMs;

    const elapsed = frameEnd - metrics.windowStart;

    if (elapsed >= 500) {
      setPerformanceStats({
        fps: Math.round((metrics.frames / elapsed) * 1000),
        processingMs: Number(
          (metrics.totalProcessingMs / metrics.frames).toFixed(1)
        ),
      });

      metrics.windowStart = frameEnd;
      metrics.frames = 0;
      metrics.totalProcessingMs = 0;
    }

    animationRef.current = requestAnimationFrame(detectHands);
  }

  // ---------------------------------------------------------
  // CAMERA SHUTDOWN
  // ---------------------------------------------------------

  async function disableCamera() {
    if (animationRef.current !== null) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }

    // Stop playback and release active notes.
    stopPlayback();

    pianoInteractionRef.current.reset();
    pianoAudioController.reset();

    // Finish recording after releasing live notes, so note-off
    // events can be included in the recording.
    if (isRecording) {
      const recording = musicalRecorder.stopRecording("AirKeys sketch");

      setRecordingData(recording);
      setRecordingElapsed(recording.duration);
      setIsRecording(false);
    }

    setSustainEnabled(false);

    landmarkerRef.current?.close();
    landmarkerRef.current = null;

    if (streamRef.current) {
      stopCamera(streamRef.current);
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");

    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    fingerPressDetectorRef.current.reset();
    handIdentityTrackerRef.current.reset();

    setFingerDiagnostics([]);
    diagnosticsUpdateRef.current = 0;

    setCalibrationStatus({
      totalFingers: 0,
      calibratedFingers: 0,
      progress: 0,
      ready: false,
    });

    fingerHistoryRef.current = {};

    setFingerSummary([]);
    setFingertipPositions([]);
    setPressedFingerIds([]);
    setActivePianoNotes([]);
    setHandCount(0);
    setCameraActive(false);
    setStatus("Camera stopped");
  }

  // ---------------------------------------------------------
  // CAMERA INITIALIZATION
  // ---------------------------------------------------------

  async function enableCamera() {
    if (!audioReady) {
      setStatus("Wake the audio engine first");
      return;
    }

    if (initializingRef.current || streamRef.current) return;

    initializingRef.current = true;

    try {
      setLoading(true);
      setStatus("Opening camera...");

      fingerHistoryRef.current = {};
      handIdentityTrackerRef.current.reset();
      fingerPressDetectorRef.current.reset();

      setFingerDiagnostics([]);
      diagnosticsUpdateRef.current = 0;

      frameMetricsRef.current = {
        windowStart: 0,
        frames: 0,
        totalProcessingMs: 0,
      };

      setCalibrationStatus({
        totalFingers: 0,
        calibratedFingers: 0,
        progress: 0,
        ready: false,
      });

      const stream = await startCamera();
      streamRef.current = stream;

      if (!videoRef.current) {
        throw new Error("Video element is unavailable.");
      }

      videoRef.current.srcObject = stream;
      await videoRef.current.play();

      setStatus("Preparing hand tracking...");

      const landmarker = await createHandLandmarker();
      landmarkerRef.current = landmarker;

      setCameraActive(true);
      setStatus("Show your hands to begin");

      detectHands();
    } catch (error) {
      console.error("Hand tracking error:", error);

      await disableCamera();

      setStatus(
        error instanceof Error
          ? error.message
          : "Unable to initialize hand tracking."
      );
    } finally {
      initializingRef.current = false;
      setLoading(false);
    }
  }

  // ---------------------------------------------------------
  // CAMERA PREVIEW RESUME
  // ---------------------------------------------------------

  useEffect(() => {
    const video = videoRef.current;
    const stream = streamRef.current;

    if (!video || !stream) return;

    video.srcObject = stream;

    video.play().catch((error) => {
      console.error("Unable to resume camera preview:", error);
    });
  }, [showDiagnostics]);

  // ---------------------------------------------------------
  // COMPONENT CLEANUP
  // ---------------------------------------------------------

  useEffect(() => {
    return () => {
      if (animationRef.current !== null) {
        cancelAnimationFrame(animationRef.current);
      }

      if (playbackTimerRef.current !== null) {
        clearTimeout(playbackTimerRef.current);
      }

      musicalRecorder.stopPlayback();

      landmarkerRef.current?.close();

      if (streamRef.current) {
        stopCamera(streamRef.current);
      }

      pianoInteractionRef.current.reset();
      pianoAudioController.reset();
      fingerPressDetectorRef.current.reset();
    };
  }, []);

  // ---------------------------------------------------------
  // DERIVED FINGER MARKERS
  // ---------------------------------------------------------

  const fingerMarkers = fingertipPositions.flatMap((hand) =>
    hand.fingertips.map((finger) => ({
      id: `${hand.handNumber}-${finger.name}`,
      x: finger.x,
      y: finger.y,
      name: finger.name,
      handNumber: hand.handNumber,
      pressed: pressedFingerIds.includes(
        `${hand.handNumber}-${finger.name}`
      ),
    }))
  );

  const recordingSeconds = (recordingElapsed / 1000).toFixed(1);

  // ---------------------------------------------------------
  // VISION LAB VIEW
  // ---------------------------------------------------------

  if (showDiagnostics) {
    return (
      <section className="vision-lab">
        <div className="vision-summary">
          <div className="vision-stat">
            <span className="vision-stat-label">TRACKING</span>
            <strong>{cameraActive ? "ACTIVE" : "IDLE"}</strong>
          </div>

          <div className="vision-stat">
            <span className="vision-stat-label">HANDS</span>
            <strong>{handCount}</strong>
          </div>

          <div className="vision-stat">
            <span className="vision-stat-label">PRESSED</span>
            <strong>{pressedFingerIds.length}</strong>
          </div>

          <div className="vision-stat">
            <span className="vision-stat-label">ACTIVE NOTES</span>
            <strong>{activePianoNotes.length}</strong>
          </div>
        </div>

        <div className="vision-camera-layout">
          <div className="camera-panel vision-camera-panel">
            <div className="panel-heading">
              <div>
                <span className="panel-kicker">01 / CAMERA FEED</span>
                <h2>Live capture</h2>
              </div>

              <span className={cameraActive ? "live-tag active" : "live-tag"}>
                {cameraActive ? "LIVE" : "OFFLINE"}
              </span>
            </div>

            <div className="camera-stage vision-stage">
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                className="camera-video"
              />

              <canvas ref={canvasRef} className="camera-canvas" />

              {!cameraActive && (
                <div className="camera-placeholder">
                  <span className="camera-placeholder-icon">⌁</span>
                  <p>{status}</p>
                </div>
              )}
            </div>

            <CameraControls
              audioReady={audioReady}
              loading={loading}
              cameraActive={cameraActive}
              onStart={enableCamera}
              onStop={disableCamera}
            />
          </div>

          <div className="vision-data-panel">
            <div className="panel-heading">
              <div>
                <span className="panel-kicker">02 / GESTURE ANALYSIS</span>
                <h2>Finger states</h2>
              </div>
            </div>

            {fingerSummary.length === 0 ? (
              <p className="empty-note">
                Waiting for hand landmarks...
              </p>
            ) : (
              fingerSummary.map((summary, index) => (
                <div className="finger-summary-row" key={index}>
                  {summary}
                </div>
              ))
            )}

            <div className="pressed-section">
              <span className="panel-kicker">PRESS DETECTOR</span>

              <div className="pressed-tags">
                {pressedFingerIds.length === 0 ? (
                  <span className="empty-note">No active presses</span>
                ) : (
                  pressedFingerIds.map((id) => (
                    <span className="pressed-tag" key={id}>
                      {id}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        <SpatialPlayground hands={fingertipPositions} />

        <div className="vision-note">
          <strong>Note:</strong> The displayed joint angles are estimates
          from normalized landmarks. They are useful for experimentation,
          not calibrated anatomical measurements.
        </div>
      </section>
    );
  }

  // ---------------------------------------------------------
  // MAIN STUDIO VIEW
  // ---------------------------------------------------------

  return (
    <section className="studio-grid">
      {/* CAMERA: MAIN PLAYING AREA */}

      <div className="camera-panel">
        <div className="panel-heading">
          <div>
            <span className="panel-kicker">THE PLAYING ROOM / 001</span>
            <h2>Your hands make the music.</h2>
          </div>

          <span className={cameraActive ? "live-tag active" : "live-tag"}>
            <span className="live-dot" />
            {cameraActive ? "LIVE SESSION" : "STANDBY"}
          </span>
        </div>

        <div className="camera-stage">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className="camera-video"
          />

          <canvas ref={canvasRef} className="camera-canvas" />

          {!cameraActive && (
            <div className="camera-placeholder">
              <div className="camera-illustration">
                <span>☝</span>
                <i>✳</i>
              </div>

              <h3>
                {loading
                  ? "Getting things ready..."
                  : "A stage for your hands."}
              </h3>

              <p>
                {audioReady
                  ? "Bring your hands into view and let the notes follow."
                  : "Enable sound first. Your camera will be ready to join."}
              </p>
            </div>
          )}

          {cameraActive && handCount === 0 && (
            <div className="camera-hint">
              No hands yet. Move into the frame.
            </div>
          )}

          {cameraActive &&
            handCount > 0 &&
            !calibrationStatus.ready && (
              <div className="calibration-overlay">
                <div className="calibration-topline">
                  <span className="calibration-dot" />
                  LEARNING YOUR HAND POSITION
                </div>

                <div className="calibration-message">
                  <strong>Hold your fingers comfortably.</strong>
                  <span>
                    Keep your hands relaxed and still while AirKeys learns
                    your natural resting positions.
                  </span>
                </div>

                <div className="calibration-progress-track">
                  <div
                    className="calibration-progress-fill"
                    style={{
                      width: `${calibrationStatus.progress}%`,
                    }}
                  />
                </div>

                <div className="calibration-footer">
                  <span>
                    {calibrationStatus.calibratedFingers} /{" "}
                    {calibrationStatus.totalFingers} fingers
                  </span>

                  <strong>{calibrationStatus.progress}%</strong>
                </div>
              </div>
            )}

          {cameraActive && calibrationStatus.ready && (
            <div className="calibration-complete">
              <span>✳</span>
              HANDS CALIBRATED · READY TO PLAY
            </div>
          )}

          <div className="camera-overlay-label">
            AIRKEYS / VISION INPUT
          </div>
        </div>

        <div className="camera-bottom">
          <div className="camera-status-copy">
            <span
              className={
                cameraActive ? "status-light ready" : "status-light"
              }
            />

            <span>{status}</span>
          </div>

          <div className="camera-actions">
            {!cameraActive ? (
              <button
                className="primary-action"
                onClick={enableCamera}
                disabled={!audioReady || loading}
              >
                {loading
                  ? "Starting..."
                  : !audioReady
                    ? "Wake audio first"
                    : "Enter the room ↗"}
              </button>
            ) : (
              <button
                className="secondary-action"
                onClick={disableCamera}
                disabled={loading}
              >
                Leave session
              </button>
            )}
          </div>
        </div>

        <div className="camera-meta">
          <span>PROCESSING LOCALLY</span>
          <span>NO VIDEO UPLOAD</span>
        </div>

        <div className="studio-telemetry">
          <div className="telemetry-item">
            <span className="telemetry-indicator" />
            <span>{cameraActive ? "TRACKING" : "STANDBY"}</span>
          </div>

          <div className="telemetry-item">
            <strong>{handCount}</strong>
            <span>HANDS</span>
          </div>

          <div className="telemetry-item">
            <strong>{pressedFingerIds.length}</strong>
            <span>PLAYING</span>
          </div>

          <div className="telemetry-item">
            <strong>{activePianoNotes.length}</strong>
            <span>NOTES</span>
          </div>

          <div className="telemetry-item">
            <strong>{performanceStats.fps}</strong>
            <span>FPS</span>
          </div>

          <div className="telemetry-item">
            <strong>{performanceStats.processingMs}ms</strong>
            <span>FRAME TIME</span>
          </div>

          <div className="telemetry-detail">
            {fingerSummary.length > 0
              ? fingerSummary.map((summary, index) => (
                  <span key={index}>
                    {summary}
                    {index < fingerSummary.length - 1 ? "  /  " : ""}
                  </span>
                ))
              : "Hand geometry and finger states will appear here."}
          </div>
        </div>

        <details className="finger-diagnostics">
          <summary>
            <span className="diagnostics-heading">
              <span className="diagnostics-pulse" />
              FINGER DIAGNOSTICS
            </span>

            <span className="diagnostics-summary">
              {fingerDiagnostics.filter((f) => f.pressed).length} ACTIVE
              <span className="diagnostics-chevron">⌄</span>
            </span>
          </summary>

          <div className="diagnostics-content">
            <div className="diagnostics-column-labels">
              <span>FINGER</span>
              <span>ANGLE</span>
              <span>FLEX</span>
              <span>STATE</span>
            </div>

            {fingerDiagnostics.length === 0 ? (
              <div className="diagnostics-empty">
                Waiting for finger tracking...
              </div>
            ) : (
              fingerDiagnostics.map((finger) => {
                const state =
                  finger.missingFrames > 0
                    ? "LOST"
                    : !finger.calibrated
                      ? "LEARNING"
                      : finger.pressed
                        ? "PRESSED"
                        : finger.candidate
                          ? "CANDIDATE"
                          : "RESTING";

                return (
                  <div className="diagnostics-row" key={finger.id}>
                    <span className="diagnostics-finger">
                      <span className="diagnostics-hand">
                        H{finger.handNumber}
                      </span>

                      {FINGER_LABELS[finger.finger] ?? finger.finger}
                    </span>

                    <span className="diagnostics-number">
                      {finger.currentAngle.toFixed(0)}°
                    </span>

                    <span className="diagnostics-number">
                      {finger.calibrated
                        ? `${finger.flexion.toFixed(0)}°`
                        : "—"}
                    </span>

                    <span
                      className={`diagnostics-state ${state.toLowerCase()}`}
                    >
                      {state}
                    </span>
                  </div>
                );
              })
            )}

            <div className="diagnostics-legend">
              <span>ANGLE = CURRENT JOINT ANGLE</span>
              <span>FLEX = DEGREES FROM RESTING POSITION</span>
            </div>
          </div>
        </details>
      </div>

      {/* INSTRUMENT: INTEGRATED SPATIAL PLAYING SURFACE */}

      <div className="instrument-panel">
        <div className="panel-heading instrument-heading">
          <div>
            <span className="panel-kicker">YOUR INSTRUMENT</span>
            <h2>Spatial piano</h2>
          </div>

          <span className="instrument-icon">♫</span>
        </div>

        <p className="instrument-intro">
          Move through the space. Find a note. Let your fingers play.
        </p>

        {/* INSTRUMENT CONTROLS */}

        <div className="studio-controls">
          <div className="studio-control-row">
            <label className="studio-control">
              <span>INSTRUMENT</span>

              <select
                value={selectedPreset}
                onChange={(event) =>
                  changeInstrumentPreset(
                    event.target.value as InstrumentPreset
                  )
                }
              >
                {PRESET_OPTIONS.map((preset) => (
                  <option key={preset.value} value={preset.value}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="studio-control">
              <span>SCALE</span>

              <select
                value={selectedScale}
                onChange={(event) =>
                  updatePianoConfiguration(
                    event.target.value as ScaleName,
                    selectedRoot
                  )
                }
              >
                {SCALE_OPTIONS.map((scale) => (
                  <option key={scale.value} value={scale.value}>
                    {scale.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="studio-control">
              <span>ROOT NOTE</span>

              <select
                value={selectedRoot}
                onChange={(event) =>
                  updatePianoConfiguration(
                    selectedScale,
                    event.target.value as RootNote
                  )
                }
              >
                {NOTE_NAMES.map((note) => (
                  <option key={note} value={note}>
                    {note}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <button
            type="button"
            className={
              sustainEnabled
                ? "sustain-control enabled"
                : "sustain-control"
            }
            onClick={toggleSustain}
            aria-pressed={sustainEnabled}
          >
            <span className="sustain-icon">〰</span>
            <span>SUSTAIN</span>
            <strong>{sustainEnabled ? "ON" : "OFF"}</strong>
          </button>
        </div>

        {/* RECORDING STATION */}

        <div className="recording-station">
          <div className="recording-heading">
            <div>
              <span className="panel-kicker">MUSICAL SKETCHBOOK</span>
              <h3>Capture a little melody.</h3>
            </div>

            <div
              className={
                isRecording
                  ? "recording-indicator recording"
                  : "recording-indicator"
              }
            >
              <span />
              {isRecording ? "RECORDING" : isPlaying ? "PLAYING" : "READY"}
            </div>
          </div>

          <div className="recording-timer">
            <strong>{recordingSeconds}</strong>
            <span>SECONDS</span>
          </div>

          <div className="recording-actions">
            {!isRecording ? (
              <button
                type="button"
                className="record-button"
                onClick={startRecording}
                disabled={isPlaying}
              >
                <span className="record-dot" />
                Record
              </button>
            ) : (
              <button
                type="button"
                className="record-button recording-active"
                onClick={stopRecording}
              >
                <span className="record-stop-icon" />
                Stop recording
              </button>
            )}

            <button
              type="button"
              className="playback-button"
              onClick={playRecording}
              disabled={
                isRecording ||
                !recordingData ||
                recordingData.events.length === 0
              }
            >
              {isPlaying ? "Stop playback" : "▶ Play"}
            </button>

            <button
              type="button"
              className="clear-recording-button"
              onClick={clearRecording}
              disabled={!recordingData && !isRecording && !isPlaying}
            >
              Clear
            </button>
          </div>

          <div className="recording-footer">
            {recordingData ? (
              <>
                <span>
                  {recordingData.events.filter(
                    (event) => event.type === "note-on"
                  ).length}{" "}
                  NOTES CAPTURED
                </span>

                <span>SKETCH SAVED IN SESSION</span>
              </>
            ) : (
              <>
                <span>RECORD YOUR HAND-PLAYED NOTES</span>
                <span>SESSION ONLY</span>
              </>
            )}
          </div>
        </div>

        {/* GESTURE INSTRUCTIONS */}

        <div className="gesture-instructions">
          <div className="instruction-step">
            <span className="instruction-number">01</span>
            <strong>Explore</strong>
            <p>Move your fingertip across the note space.</p>
          </div>

          <div className="instruction-step">
            <span className="instruction-number">02</span>
            <strong>Play</strong>
            <p>Flex a finger to trigger its note.</p>
          </div>

          <div className="instruction-step">
            <span className="instruction-number">03</span>
            <strong>Release</strong>
            <p>Relax your finger to release the sound.</p>
          </div>
        </div>

        {/* NOTE MAP */}

        <div className="zone-guide-heading">
          <span>THE NOTE MAP</span>
          <span>
            LOW <i /> HIGH
          </span>
        </div>

        <div className="note-zone-wrap">
          <div
            className="note-zone-grid"
            style={{
              gridTemplateColumns: `repeat(${pianoZones.length}, minmax(0, 1fr))`,
            }}
          >
            {pianoZones.map((zone) => {
              const active = activePianoNotes.includes(zone.note);

              return (
                <div
                  key={zone.note}
                  className={active ? "note-zone active" : "note-zone"}
                  title={zone.note}
                >
                  <span>{zone.note.replace(/[0-9]/g, "")}</span>
                  <small>{zone.note.match(/[0-9]+/)?.[0]}</small>
                </div>
              );
            })}
          </div>

          <div className="finger-marker-track">
            {fingerMarkers.map((finger) => {
              const fingerIndex = FINGER_NAMES.indexOf(
                finger.name as (typeof FINGER_NAMES)[number]
              );

              const markerStyle: CSSProperties = {
                left: `${Math.max(0, Math.min(100, finger.x * 100))}%`,
                top: `${finger.handNumber === 1 ? "35%" : "72%"}`,
                background:
                  FINGERTIP_COLORS[
                    fingerIndex >= 0 ? fingerIndex : 0
                  ],
              };

              return (
                <span
                  key={finger.id}
                  className={
                    finger.pressed
                      ? "finger-marker pressed"
                      : "finger-marker"
                  }
                  style={markerStyle}
                  title={`${finger.handNumber === 1 ? "Hand 1" : "Hand 2"} · ${FINGER_LABELS[finger.name] ?? finger.name}`}
                />
              );
            })}
          </div>
        </div>

        <div className="finger-legend">
          {FINGER_NAMES.map((name, index) => (
            <span key={name}>
              <i style={{ background: FINGERTIP_COLORS[index] }} />
              {FINGER_LABELS[name]}
            </span>
          ))}
        </div>

        {/* ACTIVE NOTES */}

        <div className="active-notes">
          <div>
            <span className="panel-kicker">NOW PLAYING</span>

            <strong>
              {activePianoNotes.length > 0
                ? activePianoNotes.join(" · ")
                : "The next note is yours."}
            </strong>
          </div>

          <span className="note-count">
            {activePianoNotes.length.toString().padStart(2, "0")}
          </span>
        </div>

        <div className="instrument-footnote">
          <span>
            {pianoZones.length} {selectedScale.toUpperCase()} ZONES
          </span>

          <span>{selectedRoot} ROOT · 2 OCTAVES</span>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------
// CAMERA CONTROLS
// ---------------------------------------------------------

interface CameraControlsProps {
  audioReady: boolean;
  loading: boolean;
  cameraActive: boolean;
  onStart: () => void;
  onStop: () => void;
}

function CameraControls({
  audioReady,
  loading,
  cameraActive,
  onStart,
  onStop,
}: CameraControlsProps) {
  return (
    <div className="camera-actions">
      {!cameraActive ? (
        <button
          className="primary-action"
          onClick={onStart}
          disabled={!audioReady || loading}
        >
          {loading
            ? "Starting..."
            : !audioReady
              ? "Wake audio first"
              : "Start camera ↗"}
        </button>
      ) : (
        <button
          className="secondary-action"
          onClick={onStop}
          disabled={loading}
        >
          Stop tracking
        </button>
      )}
    </div>
  );
}

export default CameraPreview;
