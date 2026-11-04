
import { useEffect, useRef, useState } from "react";
import type { HandLandmarker } from "@mediapipe/tasks-vision";

import { startCamera, stopCamera } from "../../vision/camera";
import { createHandLandmarker } from "../../vision/handLandmarker";

import { analyzeHand } from "../../gestures/fingerDetection";
import { trackFingertips } from "../../gestures/fingertipTracker";
import { mapFingertips } from "../../gestures/coordinateMapper";
import { FingerPressDetector } from "../../gestures/fingerPressDetector";

import SpatialPlayground, {
  type SpatialHandData,
} from "../spatial/SpatialPlayground";

import InteractionSurface from "../spatial/InteractionSurface";

import {
  createPianoZones,
  getPianoNote,
} from "../../instruments/piano/pianoMapper";

import { PianoInteraction } from "../../instruments/piano/pianoInteraction";
import { pianoAudioController } from "../../instruments/piano/PianoAudioController";

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];
const pianoZones = createPianoZones(48, 72, "chromatic");
const FINGERTIP_INDICES = [4, 8, 12, 16, 20];

const FINGERTIP_COLORS = [
  "#f97316",
  "#22c55e",
  "#38bdf8",
  "#e879f9",
  "#facc15",
];

const FINGERTIP_NAMES = ["T", "I", "M", "R", "P"];

function CameraPreview() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const animationRef = useRef<number | null>(null);

  const pianoInteractionRef = useRef(new PianoInteraction());

  const fingerPressDetectorRef = useRef(
    new FingerPressDetector()
  );

  const fingerHistoryRef = useRef<
    Record<
      string,
      {
        candidate: boolean;
        count: number;
        stable: boolean;
      }
    >
  >({});

  const initializingRef = useRef(false);

  const [status, setStatus] = useState("Camera not initialized");
  const [loading, setLoading] = useState(false);
  const [handCount, setHandCount] = useState(0);

  const [fingerSummary, setFingerSummary] = useState<string[]>([]);

  const [fingertipPositions, setFingertipPositions] =
    useState<SpatialHandData[]>([]);

  const [pressedFingerIds, setPressedFingerIds] =
    useState<string[]>([]);

  const [activePianoNotes, setActivePianoNotes] =
    useState<string[]>([]);

  // Draw the detected hand skeleton and fingertips.
  function drawLandmarks(
    ctx: CanvasRenderingContext2D,
    landmarks: { x: number; y: number }[],
    width: number,
    height: number
  ) {
    ctx.strokeStyle = "#a78bfa";
    ctx.lineWidth = 3;

    for (const [start, end] of HAND_CONNECTIONS) {
      const first = landmarks[start];
      const second = landmarks[end];

      ctx.beginPath();
      ctx.moveTo(first.x * width, first.y * height);
      ctx.lineTo(second.x * width, second.y * height);
      ctx.stroke();
    }

    // Draw all 21 landmarks.
    for (const point of landmarks) {
      ctx.beginPath();

      ctx.arc(
        point.x * width,
        point.y * height,
        5,
        0,
        Math.PI * 2
      );

      ctx.fillStyle = "#ffffff";
      ctx.fill();

      ctx.strokeStyle = "#8b5cf6";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Highlight the five fingertips.
    FINGERTIP_INDICES.forEach((landmarkIndex, index) => {
      const point = landmarks[landmarkIndex];

      ctx.beginPath();

      ctx.arc(
        point.x * width,
        point.y * height,
        10,
        0,
        Math.PI * 2
      );

      ctx.fillStyle = FINGERTIP_COLORS[index];
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 12px Arial";
      ctx.textAlign = "center";

      ctx.fillText(
        FINGERTIP_NAMES[index],
        point.x * width,
        point.y * height - 16
      );
    });
  }

  // Smooth finger extension states using three consecutive frames.
  function smoothFingerState(
    id: string,
    current: boolean
  ): boolean {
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

  // Main MediaPipe tracking loop.
  function detectHands() {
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

          // Run MediaPipe inference.
          const results = landmarker.detectForVideo(
            video,
            performance.now()
          );

          const hands = results.landmarks;

          // Extract and normalize fingertip coordinates.
          const mappedHands: SpatialHandData[] = hands.map(
            (landmarks, index) => ({
              handNumber: index + 1,
              fingertips: mapFingertips(
                trackFingertips(landmarks),
                { mirrorX: true }
              ),
            })
          );

          // Detect actual finger presses.
          const pressResults =
            fingerPressDetectorRef.current.update(mappedHands);

          const nextPressedFingerIds = pressResults
            .filter((finger) => finger.pressed)
            .map(
              (finger) =>
                `${finger.handNumber}-${finger.finger}`
            );

          // Avoid unnecessary React updates.
          setPressedFingerIds((previous) => {
            const unchanged =
              previous.length === nextPressedFingerIds.length &&
              previous.every((id, index) =>
                id === nextPressedFingerIds[index]
              );

            return unchanged ? previous : nextPressedFingerIds;
          });

          // Update spatial fingertip positions only when changed.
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
                      finger.x === nextFinger.x &&
                      finger.y === nextFinger.y &&
                      finger.z === nextFinger.z
                    );
                  })
                );
              });

            return unchanged ? previous : mappedHands;
          });

          // Draw hand skeleton.
          for (const landmarks of hands) {
            drawLandmarks(ctx, landmarks, width, height);
          }

          // Analyze finger extension.
          const fingerNames = [
            "thumb",
            "index",
            "middle",
            "ring",
            "pinky",
          ] as const;

          const summaries = hands.map((landmarks, index) => {
            const hand = analyzeHand(landmarks);

            const states = fingerNames.map((name) => {
              const extended = smoothFingerState(
                `${index}-${name}`,
                hand.fingers[name].extended
              );

              return `${name}: ${
                extended ? "Extended" : "Folded"
              }`;
            });

            return `Hand ${index + 1} | ${states.join(" | ")}`;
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

    animationRef.current = requestAnimationFrame(detectHands);
  }

  // Connect ONLY pressed fingertips to the piano.
  useEffect(() => {
    const pressedHands = fingertipPositions
      .map((hand) => ({
        ...hand,
        fingertips: hand.fingertips.filter((finger) =>
          pressedFingerIds.includes(
            `${hand.handNumber}-${finger.name}`
          )
        ),
      }))
      .filter((hand) => hand.fingertips.length > 0);

    const result = pianoInteractionRef.current.update(
      pressedHands
    );

    // Release old notes first.
    result.released.forEach((event) => {
      pianoAudioController.release(event);
    });

    // Trigger newly pressed notes.
    result.pressed.forEach((event) => {
      pianoAudioController.press(event);
    });

    // Calculate currently active piano notes.
    const currentlyActive = new Set<string>();

    pressedHands.forEach((hand) => {
      hand.fingertips.forEach((finger) => {
        const note = getPianoNote(finger.x, pianoZones);

        if (note) {
          currentlyActive.add(note);
        }
      });
    });

    setActivePianoNotes([...currentlyActive]);
  }, [fingertipPositions, pressedFingerIds]);

  // Stop camera and reset every interaction system.
  async function disableCamera() {
    if (animationRef.current !== null) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }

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

    // Release all playing notes.
    pianoInteractionRef.current.reset();
    pianoAudioController.reset();

    // Reset gesture detection.
    fingerPressDetectorRef.current.reset();
    fingerHistoryRef.current = {};

    setFingerSummary([]);
    setFingertipPositions([]);
    setPressedFingerIds([]);
    setActivePianoNotes([]);
    setHandCount(0);

    setStatus("Camera stopped");
  }

  // Initialize camera and hand tracking.
  async function enableCamera() {
    if (initializingRef.current || streamRef.current) return;

    initializingRef.current = true;

    try {
      setLoading(true);
      setStatus("Initializing camera...");

      fingerHistoryRef.current = {};
      fingerPressDetectorRef.current.reset();

      const stream = await startCamera();
      streamRef.current = stream;

      if (!videoRef.current) {
        throw new Error("Video element is unavailable.");
      }

      videoRef.current.srcObject = stream;
      await videoRef.current.play();

      setStatus("Loading hand tracking model...");

      const landmarker = await createHandLandmarker();
      landmarkerRef.current = landmarker;

      setStatus("Hand tracking active. Show your hands!");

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

  // Release resources when component unmounts.
  useEffect(() => {
    return () => {
      if (animationRef.current !== null) {
        cancelAnimationFrame(animationRef.current);
      }

      landmarkerRef.current?.close();

      if (streamRef.current) {
        stopCamera(streamRef.current);
      }

      pianoInteractionRef.current.reset();
      pianoAudioController.reset();
      fingerPressDetectorRef.current.reset();
    };
  }, []);

  return (
    <section style={{ marginTop: "40px" }}>
      <h2>AirKeys Vision System</h2>

      <p>{status}</p>

      <p>
        Hands detected: <strong>{handCount}</strong>
      </p>

      <div>
        <h3>Finger Detection</h3>

        {fingerSummary.length === 0 ? (
          <p>No hands detected</p>
        ) : (
          fingerSummary.map((summary, index) => (
            <p key={index}>{summary}</p>
          ))
        )}
      </div>

      <div
        style={{
          marginTop: "20px",
          padding: "16px",
          background: "#171717",
          color: "white",
          borderRadius: "12px",
        }}
      >
        <h3>Finger Press Detection</h3>

        <p style={{ color: "#aaa", fontSize: "13px" }}>
          Move a fingertip towards the camera to simulate a press.
        </p>

        {pressedFingerIds.length === 0 ? (
          <p style={{ color: "#888" }}>No fingers pressed</p>
        ) : (
          pressedFingerIds.map((finger) => (
            <span
              key={finger}
              style={{
                display: "inline-block",
                margin: "5px",
                padding: "8px 12px",
                background: "#7c3aed",
                borderRadius: "8px",
              }}
            >
              {finger}
            </span>
          ))
        )}
      </div>

      <div
        style={{
          position: "relative",
          width: "100%",
          maxWidth: "640px",
          background: "#111",
          borderRadius: "12px",
          overflow: "hidden",
        }}
      >
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          style={{
            width: "100%",
            display: "block",
            transform: "scaleX(-1)",
          }}
        />

        <canvas
          ref={canvasRef}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            transform: "scaleX(-1)",
            pointerEvents: "none",
          }}
        />
      </div>

      <div
        style={{
          display: "flex",
          gap: "10px",
          marginTop: "12px",
        }}
      >
        <button onClick={enableCamera} disabled={loading}>
          {loading ? "Initializing..." : "Start Hand Tracking"}
        </button>

        <button onClick={disableCamera} disabled={loading}>
          Stop Tracking
        </button>
      </div>

      <SpatialPlayground hands={fingertipPositions} />

      <InteractionSurface hands={fingertipPositions} />

      {/* Piano interface */}
      <section
        style={{
          marginTop: "28px",
          padding: "20px",
          background: "#171717",
          color: "white",
          borderRadius: "14px",
        }}
      >
        <h2>AirKeys Piano</h2>

        <p style={{ color: "#aaa", fontSize: "13px" }}>
          Press your fingertips towards the camera to play.
        </p>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(8, minmax(0, 1fr))",
            gap: "5px",
            marginTop: "18px",
          }}
        >
          {pianoZones.map((zone) => {
            const active = activePianoNotes.includes(zone.note);

            return (
              <div
                key={zone.note}
                style={{
                  minHeight: "110px",
                  display: "flex",
                  alignItems: "flex-end",
                  justifyContent: "center",
                  padding: "10px 2px",
                  background: active ? "#a78bfa" : "#f3f4f6",
                  color: active ? "#111827" : "#374151",
                  borderRadius: "0 0 8px 8px",
                  border: active
                    ? "2px solid #c4b5fd"
                    : "1px solid #9ca3af",
                  boxShadow: active
                    ? "0 0 18px #8b5cf6"
                    : "none",
                  fontWeight: 700,
                  transition: "background 80ms ease",
                }}
              >
                {zone.note}
              </div>
            );
          })}
        </div>

        <p
          style={{
            color: "#aaa",
            fontSize: "12px",
            marginTop: "14px",
          }}
        >
          Active notes:{" "}
          {activePianoNotes.length > 0
            ? activePianoNotes.join(", ")
            : "None"}
        </p>
      </section>
    </section>
  );
}

export default CameraPreview;
