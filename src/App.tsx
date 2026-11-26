
import { useState } from "react";
import { audioEngine } from "./audio/AudioEngine";
import CameraPreview from "./components/camera/CameraPreview";
import "./App.css";

function App() {
  const [ready, setReady] = useState(false);
  const [initializing, setInitializing] = useState(false);
  const [error, setError] = useState("");

  async function initializeAudio() {
    if (ready || initializing) return;

    setInitializing(true);
    setError("");

    try {
      await audioEngine.initialize();
      setReady(true);
    } catch (err) {
      console.error("Audio initialization failed:", err);
      setError("Audio couldn't start. Please try again.");
    } finally {
      setInitializing(false);
    }
  }

  return (
    <main className="airkeys-app">
      <header className="topbar">
        <a className="brand" href="/" aria-label="AirKeys home">
          <span className="brand-mark">a.</span>
          <span className="brand-name">airkeys</span>
          <span className="brand-edition">GESTURE MUSIC LAB</span>
        </a>

        <div className="topbar-center">
          <span className="topbar-symbol">✳</span>
          <span>MAKE MUSIC WITH MOVEMENT</span>
        </div>

        <div className="audio-status">
          <span className={ready ? "status-light ready" : "status-light"} />
          <span className="audio-status-label">
            {ready ? "AUDIO READY" : "AUDIO SLEEPING"}
          </span>

          {!ready && (
            <button
              className="audio-start"
              onClick={initializeAudio}
              disabled={initializing}
            >
              {initializing ? "Waking..." : "Enable sound ↗"}
            </button>
          )}
        </div>
      </header>

      {error && <div className="app-error">{error}</div>}

      <section className="workspace">
        <CameraPreview audioReady={ready} />
      </section>
    </main>
  );
}

export default App;
