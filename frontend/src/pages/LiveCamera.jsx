import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Hand,
  RotateCcw,
  ScanFace,
  ShieldCheck,
  Sun,
  Timer,
  Video,
  VideoOff,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { logoutUser } from "../api/auth";
import { translateIfAvailable } from "../api/translations";
import { submitVideoForCheck } from "../api/videos";
import AuthFeedback from "../components/AuthFeedback";
import Button from "../components/ds/Button";
import StepBar from "../components/ds/StepBar";
import AvatarPanel from "../components/avatar/AvatarPanel";
import TranslationOutput from "../components/ds/TranslationOutput";
import UserShell from "../components/ds/UserShell";
import { ISHARA_EASE, usePrefersReducedMotion } from "../components/ds/MotionPrimitives";
import {
  CheckProgress,
  ConsentCheck,
  QualityFailure,
  QualityPassed,
  RecognitionUnavailable,
} from "../components/quality/QualityReport";
import useRecognitionStatus from "../components/quality/useRecognitionStatus";
import { Switch, TrackingChip, WhatAmISeeing } from "../components/quality/TrackingControls";
import criteria from "../quality/criteria";
import { checkClip } from "../quality/clipCheck";
import { framingStatus, liveHint } from "../quality/hints";
import { useHandTracking, useReviewOverlay, useStoredToggle } from "../quality/useHandTracking";

function formatTime(seconds) {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(safeSeconds / 60)).padStart(2, "0")}:${String(safeSeconds % 60).padStart(2, "0")}`;
}

const COUNTDOWN_SECONDS = 3;
const MAX_SECONDS = criteria.clip.maxDurationSeconds;
const MIN_SECONDS = criteria.clip.minDurationSeconds;
// "0" = stop manually. Always capped at the quality check's maximum clip length.
const AUTO_STOP_OPTIONS = [
  { value: "0", label: "When I press Stop" },
  { value: "5", label: "After 5 seconds" },
  { value: "10", label: "After 10 seconds" },
  { value: "15", label: "After 15 seconds" },
];
const AUTO_STOP_KEY = "ishara_auto_stop_seconds";

function loadAutoStop() {
  try {
    const value = localStorage.getItem(AUTO_STOP_KEY);
    return AUTO_STOP_OPTIONS.some((o) => o.value === value) ? value : "0";
  } catch {
    return "0";
  }
}

function getCameraError(error) {
  if (error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError") {
    return "Camera access was denied. Allow camera permission in your browser settings, then try again.";
  }
  if (error?.name === "NotFoundError" || error?.name === "DevicesNotFoundError") {
    return "No camera was found. Connect a camera and try again.";
  }
  if (error?.name === "NotReadableError" || error?.name === "TrackStartError") {
    return "Your camera could not be started. It may be in use by another app.";
  }
  if (error?.name === "OverconstrainedError") {
    return "The available camera does not meet the browser's video requirements.";
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    return "Camera access is not supported in this browser or page context. Open the site in a supported browser over HTTPS or localhost.";
  }
  return "The camera could not be started. Check your browser permissions and try again.";
}

/**
 * The recorder must only ever see the raw camera stream. The skeleton lives on
 * a separate <canvas> that is never captured; this guard fails loudly if a
 * canvas-captured track ever reaches the recorder.
 */
export function assertCameraStream(stream) {
  const tracks = stream?.getVideoTracks?.() || [];
  const CanvasTrack = typeof window !== "undefined" ? window.CanvasCaptureMediaStreamTrack : undefined;
  if (!tracks.length || tracks.some((t) => (CanvasTrack && t instanceof CanvasTrack) || t.canvas)) {
    throw new Error("Recorder must use the camera stream, not a canvas.");
  }
}

export default function LiveCamera({ user }) {
  const navigate = useNavigate();
  const reduced = usePrefersReducedMotion();
  const videoRef = useRef(null);
  const overlayRef = useRef(null);
  const reviewVideoRef = useRef(null);
  const reviewOverlayRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const recordingUrlRef = useRef("");
  const timerRef = useRef(null);
  const startedAtRef = useRef(0);
  const mountedRef = useRef(true);
  const blobRef = useRef(null);
  const abortRef = useRef(null);
  const countdownRef = useRef(null);
  const autoStopRef = useRef(0);
  const stopButtonRef = useRef(null);

  const [phase, setPhase] = useState("permission");
  const [cameraError, setCameraError] = useState("");
  const [recordingError, setRecordingError] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [recordingUrl, setRecordingUrl] = useState("");
  const [requestingCamera, setRequestingCamera] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [check, setCheck] = useState(null); // { result, observations, browserOnly }
  const [serverFailure, setServerFailure] = useState(null);
  const [consent, setConsent] = useState(false);
  const [result, setResult] = useState(null);
  const [receivedOnly, setReceivedOnly] = useState(false);
  const [passedResult, setPassedResult] = useState(null);
  const recognitionAvailable = useRecognitionStatus();
  const [countdown, setCountdown] = useState(0);
  const [autoStop, setAutoStop] = useState(loadAutoStop);
  const [stoppedAtLimit, setStoppedAtLimit] = useState(false);

  const [showTracking, setShowTracking] = useStoredToggle("ishara_show_hand_tracking", true);
  const [showTrail, setShowTrail] = useStoredToggle("ishara_hand_trail", false);
  const [showReviewOverlay, setShowReviewOverlay] = useStoredToggle("ishara_review_overlay", true);

  const live = phase === "ready" || phase === "countdown" || phase === "recording";
  const { status, available } = useHandTracking({
    videoRef,
    canvasRef: overlayRef,
    active: live,
    overlay: showTracking,
    trail: showTrail,
    mirror: true,
    reduced,
  });

  const reviewing = phase === "review";
  useReviewOverlay({
    videoRef: reviewVideoRef,
    canvasRef: reviewOverlayRef,
    observations: check?.observations,
    enabled: reviewing && showReviewOverlay && showTracking,
    mirror: false,
    reduced,
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
      window.clearInterval(timerRef.current);
      window.clearInterval(countdownRef.current);
      if (recorderRef.current?.state === "recording") {
        try {
          recorderRef.current.stop();
        } catch {
          /* Browser may already be stopping it. */
        }
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (recordingUrlRef.current) URL.revokeObjectURL(recordingUrlRef.current);
    };
  }, []);

  // Keyboard and screen-reader users land on Stop as soon as recording starts.
  useEffect(() => {
    if (phase === "recording") stopButtonRef.current?.focus();
  }, [phase]);

  useEffect(() => {
    if (live && videoRef.current && streamRef.current && videoRef.current.srcObject !== streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [live]);

  async function requestCamera() {
    if (streamRef.current || requestingCamera) return;
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(getCameraError());
      return;
    }
    setRequestingCamera(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
        audio: false,
      });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      stream.getVideoTracks().forEach((track) => {
        track.addEventListener(
          "ended",
          () => {
            if (!mountedRef.current) return;
            streamRef.current = null;
            setCameraError("The camera connection ended. Reconnect or re-enable your camera to continue.");
            setPhase("permission");
          },
          { once: true }
        );
      });
      setPhase("ready");
    } catch (error) {
      if (mountedRef.current) setCameraError(getCameraError(error));
    } finally {
      if (mountedRef.current) setRequestingCamera(false);
    }
  }

  async function runBrowserCheck(blob) {
    setPhase("checking");
    setProgress(0);
    setProgressLabel("Checking hands and framing…");
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const outcome = await checkClip(blob, { onProgress: setProgress, signal: controller.signal });
      if (!mountedRef.current) return;
      setCheck({ ...outcome, browserOnly: false });
    } catch (error) {
      if (!mountedRef.current || error?.name === "AbortError") return;
      // Real mode: the server runs the authoritative check anyway.
      setCheck({ result: null, observations: [], browserOnly: true });

    }
    setPhase("review");
  }

  function handleAutoStopChange(value) {
    setAutoStop(value);
    try {
      localStorage.setItem(AUTO_STOP_KEY, value);
    } catch {
      /* Storage may be unavailable; the choice still applies now. */
    }
  }

  /** Record → short countdown so the user can bring their hands up, then record. */
  function beginCountdown() {
    if (!streamRef.current || phase !== "ready") return;
    setRecordingError("");
    setStoppedAtLimit(false);
    setCountdown(COUNTDOWN_SECONDS);
    setPhase("countdown");
    let remaining = COUNTDOWN_SECONDS;
    window.clearInterval(countdownRef.current);
    countdownRef.current = window.setInterval(() => {
      remaining -= 1;
      if (!mountedRef.current) {
        window.clearInterval(countdownRef.current);
        return;
      }
      if (!streamRef.current) {
        // Camera disconnected during the countdown; the "ended" handler explains it.
        window.clearInterval(countdownRef.current);
        setCountdown(0);
        return;
      }
      if (remaining <= 0) {
        window.clearInterval(countdownRef.current);
        setCountdown(0);
        startRecording();
      } else {
        setCountdown(remaining);
      }
    }, 1000);
  }

  function cancelCountdown() {
    window.clearInterval(countdownRef.current);
    setCountdown(0);
    setPhase(streamRef.current ? "ready" : "permission");
  }

  function startRecording() {
    const stream = streamRef.current;
    if (!stream || !window.MediaRecorder) {
      setRecordingError("Video recording is not supported in this browser.");
      return;
    }
    if (recorderRef.current?.state === "recording") return;

    setRecordingError("");
    chunksRef.current = [];
    setElapsed(0);

    let recorder;
    try {
      assertCameraStream(stream);
      const preferredType = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((type) =>
        MediaRecorder.isTypeSupported?.(type)
      );
      // The ORIGINAL camera MediaStream — never the overlay canvas.
      recorder = new MediaRecorder(stream, preferredType ? { mimeType: preferredType } : undefined);
    } catch {
      setRecordingError("This browser could not prepare a video recording. Please try another supported browser.");
      setPhase("ready");
      return;
    }

    recorderRef.current = recorder;
    let recordingFailed = false;

    recorder.ondataavailable = (event) => {
      if (event.data?.size) chunksRef.current.push(event.data);
    };
    recorder.onerror = () => {
      recordingFailed = true;
      window.clearInterval(timerRef.current);
      if (mountedRef.current) setRecordingError("A recording error occurred. Please try recording again.");
      if (recorder.state === "recording") {
        try {
          recorder.stop();
        } catch {
          /* Recorder may have already stopped. */
        }
      }
    };
    recorder.onstop = () => {
      window.clearInterval(timerRef.current);
      if (!mountedRef.current) {
        chunksRef.current = [];
        return;
      }
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "video/webm" });
      chunksRef.current = [];
      setElapsed((Date.now() - startedAtRef.current) / 1000);
      if (recordingFailed) {
        setPhase("ready");
        return;
      }
      if (!blob.size) {
        setRecordingError("No video data was captured. Please try recording again.");
        setPhase("ready");
        return;
      }
      blobRef.current = blob;
      setResult(null);
      setServerFailure(null);
      const nextUrl = URL.createObjectURL(blob);
      if (recordingUrlRef.current) URL.revokeObjectURL(recordingUrlRef.current);
      recordingUrlRef.current = nextUrl;
      setRecordingUrl(nextUrl);
      runBrowserCheck(blob);
    };

    try {
      recorder.start(250);
      startedAtRef.current = Date.now();
      const chosen = Number(autoStop) || 0;
      autoStopRef.current = chosen > 0 ? Math.min(chosen, MAX_SECONDS) : MAX_SECONDS;
      setPhase("recording");
      timerRef.current = window.setInterval(() => {
        const seconds = (Date.now() - startedAtRef.current) / 1000;
        setElapsed(seconds);
        if (seconds >= autoStopRef.current) {
          if (!chosen) setStoppedAtLimit(true);
          stopRecording();
        }
      }, 250);
    } catch {
      recorderRef.current = null;
      setRecordingError("Recording could not be started. Check your camera and try again.");
      setPhase("ready");
    }
  }

  function stopRecording() {
    window.clearInterval(timerRef.current);
    const recorder = recorderRef.current;
    if (recorder?.state === "recording") recorder.stop();
  }

  function recordAgain() {
    abortRef.current?.abort();
    window.clearInterval(countdownRef.current);
    setCountdown(0);
    setStoppedAtLimit(false);
    chunksRef.current = [];
    blobRef.current = null;
    setResult(null);
    setReceivedOnly(false);
    setPassedResult(null);
    setCheck(null);
    setServerFailure(null);
    setConsent(false);
    if (recordingUrlRef.current) URL.revokeObjectURL(recordingUrlRef.current);
    recordingUrlRef.current = "";
    setRecordingUrl("");
    setElapsed(0);
    setRecordingError("");
    setPhase(streamRef.current ? "ready" : "permission");
  }

  async function handleSubmit() {
    const blob = blobRef.current;
    if (!blob || submitting || !consent) return;
    setRecordingError("");
    setResult(null);
    setSubmitting(true);
    setProgress(0);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const ext = (blob.type || "").includes("mp4") ? "mp4" : "webm";
      const file = new File([blob], `recording-${Date.now()}.${ext}`, { type: blob.type || "video/webm" });
      const clipDuration = check?.result?.durationSeconds ?? elapsed;

      setProgressLabel("Uploading…");
      const outcome = await submitVideoForCheck(file, {
        source: "camera",
        consent,
        clipDuration,
        signal: controller.signal,
        onUploadProgress: setProgress,
        onProgress: (value) => {
          setProgressLabel("Checking video quality…");
          setProgress(value);
        },
      });
      if (!mountedRef.current) return;
      if (!outcome.result?.passed) {
        setServerFailure(outcome.result);
        return;
      }

      setProgress(1);
      setPassedResult(outcome.result);
      setProgressLabel("Checking sign recognition…");
      const translated = await translateIfAvailable(file, { inputSource: "camera", clipDuration });
      if (!mountedRef.current) return;
      if (translated.unavailable) {
        // Passing the check is not a translation: say so, show nothing made up.
        setReceivedOnly(true);
      } else {
        setResult(translated.translation);
      }
      setPhase("done");
    } catch (error) {
      if (!mountedRef.current || error?.name === "AbortError") return;
      setRecordingError(error.message || "Something went wrong. Please try again.");
    } finally {
      if (mountedRef.current) setSubmitting(false);
    }
  }

  function handleLogout() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    logoutUser();
    navigate("/login", { replace: true });
  }

  const failure = serverFailure || (check?.result && !check.result.passed ? check.result : null);
  const trackingFailed = available === false;
  // Recording never waits for hands: people rest their hands until they sign,
  // and many signs use one hand. Hand tracking is guidance only.
  const canRecord = phase === "ready" && Boolean(streamRef.current);
  const shownStatus = phase === "recording" ? status : framingStatus(status);
  const guideLevel = trackingFailed ? null : shownStatus.level === "idle" ? null : shownStatus.level;
  const recordingLimit = Number(autoStop) > 0 ? Math.min(Number(autoStop), MAX_SECONDS) : MAX_SECONDS;
  const stepIndex = result || submitting || receivedOnly ? 4 : reviewing || phase === "checking" ? 3 : phase === "recording" || phase === "countdown" ? 2 : phase === "ready" ? 1 : 0;
  const permissionDenied = /denied/i.test(cameraError);
  const noCamera = /No camera/i.test(cameraError);

  function startOver() {
    recordAgain();
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  }

  return (
    <UserShell user={user} onLogout={handleLogout} pageTitle="Live Camera">
      <div className="ish-flow">
        <header className="ish-page-head">
          <p className="ish-page-eyebrow">Sign to translate</p>
          <h1 className="ds-h1">Live camera</h1>
          <p className="ish-page-lead">
            Frame yourself, press record, then sign naturally — with one hand or two.
          </p>
        </header>

        <StepBar
          steps={["Allow camera", "Frame", "Record", "Quality check", "Translate"]}
          current={stepIndex}
          label="Recording steps"
        />

        <div className="ish-capture-grid">
          <section className="ish-capture ish-studio" aria-label={reviewing ? "Recorded video review" : "Camera preview"}>
            {live && (
              <div className="ish-track-bar">
                <div className="ish-track-bar-group">
                  <TrackingChip handsInFrame={status.handsInFrame} available={available} level={shownStatus.level} />
                  <Switch checked={showTracking} onChange={setShowTracking} label="Show hand tracking" disabled={trackingFailed} />
                  {showTracking && !reduced && (
                    <Switch checked={showTrail} onChange={setShowTrail} label="Trail" disabled={trackingFailed} />
                  )}
                </div>
                <WhatAmISeeing />
              </div>
            )}

            {phase === "checking" ? (
              <div className="ish-stage is-checking">
                <div className="ish-stage-message">
                  <span className="ds-spinner" aria-hidden="true" />
                  <h2 className="ish-stage-title">Checking your recording</h2>
                  <div style={{ inlineSize: "min(22rem, 100%)" }}>
                    <CheckProgress value={progress} label={progressLabel} />
                  </div>
                </div>
              </div>
            ) : (reviewing || phase === "done") && recordingUrl && !failure ? (
              <div className="ish-stage is-review">
                <video
                  ref={reviewVideoRef}
                  className="ish-stage-video is-contain"
                  src={recordingUrl}
                  controls
                  playsInline
                  aria-label="Recorded signing video (clean, no tracking drawn)"
                />
                <canvas ref={reviewOverlayRef} className="ish-overlay" aria-hidden="true" />
              </div>
            ) : failure ? null : (
              <div
                className={`ish-stage is-${phase} ${(phase === "ready" || phase === "countdown") && guideLevel ? `is-guide-${guideLevel}` : ""}`.trim()}
              >
                <video
                  ref={videoRef}
                  className={`ish-stage-video is-mirrored ${phase === "permission" ? "is-hidden" : ""}`.trim()}
                  autoPlay
                  muted
                  playsInline
                  aria-label="Live webcam preview"
                />
                {live && <canvas ref={overlayRef} className="ish-overlay" aria-hidden="true" />}

                {phase === "permission" && (
                  <div className="ish-stage-message">
                    <span className={`ish-stage-icon ${cameraError ? "is-error" : ""}`.trim()} aria-hidden="true">
                      {cameraError ? <VideoOff size={28} strokeWidth={1.8} /> : <Video size={28} strokeWidth={1.8} />}
                    </span>
                    <h2 className="ish-stage-title">
                      {permissionDenied
                        ? "Camera access is blocked"
                        : noCamera
                          ? "No camera found"
                          : cameraError
                            ? "Camera unavailable"
                            : "Allow camera access"}
                    </h2>
                    <p className="ish-stage-text">
                      {cameraError || "Your video stays on this device until you choose to submit it."}
                    </p>
                    <Button
                      variant="yellow"
                      size="lg"
                      onClick={requestCamera}
                      loading={requestingCamera}
                      loadingLabel="Waiting for permission…"
                    >
                      <Video size={18} strokeWidth={2} aria-hidden="true" />
                      <span>{cameraError ? "Try again" : "Allow camera"}</span>
                    </Button>
                  </div>
                )}

                {phase === "ready" && (!showTracking || trackingFailed) && (
                  <svg
                    className={`ish-frame-guide ${guideLevel ? `is-${guideLevel}` : ""}`.trim()}
                    viewBox="0 0 400 300"
                    preserveAspectRatio="xMidYMid meet"
                    aria-hidden="true"
                  >
                    <ellipse cx="200" cy="96" rx="40" ry="50" />
                    <path d="M96 300 C 104 214, 150 176, 200 176 C 250 176, 296 214, 304 300" />
                    <rect x="52" y="150" width="76" height="86" rx="22" className="is-hand" />
                    <rect x="272" y="150" width="76" height="86" rx="22" className="is-hand" />
                  </svg>
                )}

                {phase === "countdown" && (
                  <div className="ish-countdown" role="status" aria-live="assertive">
                    <span className="ish-countdown-number" key={countdown}>
                      {countdown}
                    </span>
                    <span className="ish-countdown-label">Get ready to sign</span>
                  </div>
                )}

                {phase === "recording" && (
                  <span className="ish-stage-chip is-recording">
                    <span className="ish-rec-dot-live" aria-hidden="true" />
                    <span>REC</span>
                    <span className="ds-tabular">
                      {formatTime(elapsed)} / {formatTime(recordingLimit)}
                    </span>
                  </span>
                )}

                {live && !trackingFailed && phase !== "countdown" && (
                  <p className={`ish-guide-hint is-${shownStatus.level}`} aria-live="polite">
                    <span className="ish-track-dot" aria-hidden="true" />
                    {liveHint(shownStatus, { framingOnly: phase === "ready" })}
                  </p>
                )}
                {live && trackingFailed && (
                  <p className="ish-guide-hint">Framing guidance couldn’t load. You can still record — we’ll check the video after.</p>
                )}
              </div>
            )}

            {failure && (
              <QualityFailure result={failure} actionLabel="Retake" actionIcon={RotateCcw} onAction={recordAgain} />
            )}

            <div className="ish-controls ish-studio-dock" aria-live="polite">
              {phase === "ready" && (
                <>
                  <button
                    type="button"
                    className="ish-record-btn"
                    onClick={beginCountdown}
                    disabled={!canRecord}
                    aria-label="Start recording"
                  >
                    <span className="ish-record-btn-core" aria-hidden="true" />
                  </button>
                  <p className="ish-controls-hint">
                    Press record — a {COUNTDOWN_SECONDS}-second countdown gives you time to get ready.
                  </p>
                  <label className="ish-autostop" htmlFor="ish-autostop">
                    <span>Stop recording</span>
                    <select
                      id="ish-autostop"
                      className="ish-autostop-select"
                      value={autoStop}
                      onChange={(e) => handleAutoStopChange(e.target.value)}
                    >
                      {AUTO_STOP_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}

              {phase === "countdown" && (
                <>
                  <Button variant="secondary" size="lg" onClick={cancelCountdown}>
                    Cancel
                  </Button>
                  <p className="ish-controls-hint">Recording starts in {countdown}…</p>
                </>
              )}

              {phase === "recording" && (
                <>
                  <button
                    ref={stopButtonRef}
                    type="button"
                    className="ish-record-btn is-recording"
                    onClick={stopRecording}
                    aria-label="Stop recording"
                  >
                    <span className="ish-record-btn-core" aria-hidden="true" />
                  </button>
                  <p className="ish-controls-hint">
                    {Number(autoStop) > 0
                      ? `Stops automatically at ${formatTime(recordingLimit)} — or press to stop now.`
                      : `Press to stop when you finish signing (maximum ${formatTime(MAX_SECONDS)}).`}
                  </p>
                  {elapsed < MIN_SECONDS && (
                    <p className="ish-controls-hint ish-controls-hint--muted">Clips need at least {MIN_SECONDS} seconds.</p>
                  )}
                </>
              )}

              {reviewing && !failure && !result && (
                <div className="ish-stack ish-stack--3" style={{ inlineSize: "100%" }}>
                  {stoppedAtLimit && (
                    <p className="ish-note">Recording stopped at the {MAX_SECONDS}-second limit.</p>
                  )}
                  {check?.result?.passed && (
                    <QualityPassed result={check.result} note="The server will confirm it." />
                  )}
                  {check?.browserOnly && (
                    <p className="ish-note">Browser check unavailable — the server will check this video.</p>
                  )}
                  {check?.observations?.length > 0 && showTracking && (
                    <Switch checked={showReviewOverlay} onChange={setShowReviewOverlay} label="Show tracking on playback" />
                  )}
                  <ConsentCheck checked={consent} onChange={setConsent} />
                  {submitting && <CheckProgress value={progress} label={progressLabel} />}
                  {submitting && (
                    <Button variant="ghost" size="sm" onClick={() => abortRef.current?.abort()}>
                      Cancel
                    </Button>
                  )}
                  <div className="ish-controls-row">
                    <Button variant="secondary" size="lg" onClick={recordAgain} disabled={submitting}>
                      <RotateCcw size={18} strokeWidth={2} aria-hidden="true" />
                      <span>Retake</span>
                    </Button>
                    <Button
                      variant="primary"
                      size="lg"
                      onClick={handleSubmit}
                      loading={submitting}
                      loadingLabel="Working…"
                      disabled={!consent}
                    >
                      <span>{recognitionAvailable ? "Check & translate" : "Check video quality"}</span>
                      <ArrowRight size={18} strokeWidth={2} className="ds-rtl-flip" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}

              {receivedOnly && (
                <RecognitionUnavailable
                  result={passedResult}
                  actionLabel="Record another"
                  actionIcon={RotateCcw}
                  onAction={startOver}
                />
              )}
              {recordingError && (
                <AuthFeedback variant="error" title="Something went wrong">
                  <p>{recordingError}</p>
                </AuthFeedback>
              )}
            </div>
          </section>

          <aside className="ish-checklist ish-guide" aria-labelledby="ish-checklist-title">
            <h2 id="ish-checklist-title" className="ds-h4">
              Before you record
            </h2>
            <ul>
              <li>
                <ScanFace size={18} strokeWidth={1.8} aria-hidden="true" />
                <span>Head, shoulders and elbows in the frame</span>
              </li>
              <li>
                <Hand size={18} strokeWidth={1.8} aria-hidden="true" />
                <span>Signing hand (or hands) inside the frame</span>
              </li>
              <li>
                <Sun size={18} strokeWidth={1.8} aria-hidden="true" />
                <span>Even light in front of you</span>
              </li>
              <li>
                <Timer size={18} strokeWidth={1.8} aria-hidden="true" />
                <span>
                  One phrase, {MIN_SECONDS}–{MAX_SECONDS} seconds
                </span>
              </li>
            </ul>
            <p className="ish-guide-note">
              <ShieldCheck size={16} strokeWidth={1.9} aria-hidden="true" />
              <span>
                Hand tracking runs on your device. Nothing is uploaded until you submit, and submitted videos are deleted
                after the check — never used for training.
              </span>
            </p>
          </aside>
        </div>

        <AnimatePresence>
          {result && (
            <motion.div
              className="ish-result-grid"
              initial={reduced ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
              transition={{ duration: reduced ? 0.01 : 0.35, ease: ISHARA_EASE }}
            >
              <div className="ish-stack ish-stack--4">
                <TranslationOutput result={result} />
                <div className="ish-cluster">
                  <Button variant="primary" onClick={startOver}>
                    <RotateCcw size={16} strokeWidth={2} aria-hidden="true" />
                    <span>New recording</span>
                  </Button>
                  <Button variant="ghost" to="/dashboard/translation-history">
                    View history
                  </Button>
                </div>
              </div>
              <AvatarPanel state="unavailable" />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </UserShell>
  );
}
