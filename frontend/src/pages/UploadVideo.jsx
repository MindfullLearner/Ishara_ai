import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FileVideo,
  FolderOpen,
  Loader2,
  RefreshCw,
  TriangleAlert,
  Hand,
  ScanFace,
  Scissors,
  ShieldCheck,
  Trash2,
  UploadCloud,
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
import criteria from "../quality/criteria";

const MAX_MB = criteria.upload.maxSizeMB;
const MAX_FILE_SIZE = MAX_MB * 1024 * 1024;
const VIDEO_FORMATS = {
  mp4: { mime: "video/mp4", label: "MP4" },
  webm: { mime: "video/webm", label: "WebM" },
  mov: { mime: "video/quicktime", label: "MOV", skipPlayCheck: true },
};

function formatFileSize(bytes) {
  if (bytes < 1024 * 1024)
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "Duration unavailable";
  const total = Math.floor(seconds);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function getSupportedFormat(file) {
  const extension = file.name.split(".").pop()?.toLowerCase();
  const format = VIDEO_FORMATS[extension];
  if (!format)
    return {
      error:
        "This file type isn’t supported. Choose an MP4, WebM or MOV video.",
    };
  if (file.size === 0)
    return { error: "This file is empty. Choose a different video." };
  if (file.size > MAX_FILE_SIZE)
    return {
      error: `This video is too large. Choose a file smaller than ${MAX_MB} MB.`,
    };

  const previewer = document.createElement("video");
  if (!format.skipPlayCheck && !previewer.canPlayType(format.mime)) {
    return {
      error: `${format.label} preview is not supported by this browser. Choose an MP4 or WebM file this browser can play.`,
    };
  }

  return { format };
}

export default function UploadVideo({ user }) {
  const navigate = useNavigate();
  const reduced = usePrefersReducedMotion();
  const inputRef = useRef(null);
  const videoRef = useRef(null);
  const objectUrlRef = useRef("");
  const currentUrlRef = useRef("");

  const [file, setFile] = useState(null);
  const [videoUrl, setVideoUrl] = useState("");
  const [duration, setDuration] = useState(null);
  const [dimensions, setDimensions] = useState(null);
  const [previewState, setPreviewState] = useState("idle");
  const [fileError, setFileError] = useState("");
  const [fileErrorName, setFileErrorName] = useState("");
  const [previewError, setPreviewError] = useState("");
  const [submissionNotice, setSubmissionNotice] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [receivedOnly, setReceivedOnly] = useState(false);
  const [consent, setConsent] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [qualityFailure, setQualityFailure] = useState(null);
  const [qualityPassed, setQualityPassed] = useState(null);
  const abortRef = useRef(null);
  const [cancelled, setCancelled] = useState(false);
  const recognitionAvailable = useRecognitionStatus();

  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    },
    []
  );

  function releaseSelection() {
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    objectUrlRef.current = "";
    currentUrlRef.current = "";
    setVideoUrl("");
    setFile(null);
    setDuration(null);
    setDimensions(null);
    setPreviewState("idle");
    setPreviewError("");
    setSubmissionNotice("");
    setResult(null);
    setReceivedOnly(false);
    setQualityFailure(null);
    setQualityPassed(null);
    setProgress(0);
    setCancelled(false);
  }

  function chooseFile(nextFile) {
    if (!nextFile) return;
    releaseSelection();
    setFileError("");
    setFileErrorName("");

    const result = getSupportedFormat(nextFile);
    if (result.error) {
      setFileError(result.error);
      setFileErrorName(nextFile.name);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    const url = URL.createObjectURL(nextFile);
    objectUrlRef.current = url;
    currentUrlRef.current = url;
    setFile(nextFile);
    setVideoUrl(url);
    setPreviewState("loading");
    setSubmissionNotice("");
    if (inputRef.current) inputRef.current.value = "";
  }

  function handleInput(event) {
    chooseFile(event.target.files?.[0]);
  }

  function handleDrop(event) {
    event.preventDefault();
    setIsDragging(false);
    chooseFile(event.dataTransfer.files?.[0]);
  }

  function handleDragOver(event) {
    event.preventDefault();
    setIsDragging(true);
  }

  function handleDragLeave(event) {
    if (!event.currentTarget.contains(event.relatedTarget))
      setIsDragging(false);
  }

  function handlePreviewError(url) {
    if (currentUrlRef.current !== url) return;
    setDuration(null);
    setPreviewState("error");
    setPreviewError(
      "This video could not be previewed. It may be damaged or encoded with an unsupported codec. Choose another file."
    );
  }

  function removeVideo() {
    releaseSelection();
    setFileError("");
    setFileErrorName("");
    if (inputRef.current) inputRef.current.value = "";
  }

  async function handleSubmit() {
    if (!file || previewState !== "ready" || previewError || submitting || !consent) return;
    setSubmissionNotice("");
    setResult(null);
    setReceivedOnly(false);
    setQualityFailure(null);
    setQualityPassed(null);
    setCancelled(false);
    setSubmitting(true);
    setProgress(0);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      // The backend check is the one that counts.
      setProgressLabel("Uploading…");
      const check = (await submitVideoForCheck(file, {
        source: "upload",
        consent,
        clipDuration: duration,
        signal: controller.signal,
        onUploadProgress: setProgress,
        onProgress: (value) => {
          setProgressLabel("Checking video quality…");
          setProgress(value);
        },
      })).result;

      if (!check?.passed) {
        setQualityFailure(check);
        return;
      }
      setQualityPassed(check);
      setProgress(1);
      setProgressLabel("Checking sign recognition…");
      const translated = await translateIfAvailable(file, { inputSource: "upload", clipDuration: duration });
      if (translated.unavailable) setReceivedOnly(true);
      else setResult(translated.translation);
    } catch (error) {
      if (error?.name === "AbortError") {
        setCancelled(true);
      } else {
        setSubmissionNotice(error.message || "Something went wrong. Please try again.");
      }
    } finally {
      abortRef.current = null;
      setSubmitting(false);
    }
  }

  function cancelSubmit() {
    abortRef.current?.abort();
  }

  function handleLogout() {
    releaseSelection();
    logoutUser();
    navigate("/login", { replace: true });
  }

  const invalid = Boolean(fileError || previewError || previewState === "error");
  const hasSelection = Boolean(file && videoUrl);
  const hasValidPreview = Boolean(file && videoUrl && previewState === "ready" && !previewError);
  const stepIndex = result ? 2 : qualityPassed ? 2 : submitting || qualityFailure ? 1 : 0;
  const formatLabel = file ? VIDEO_FORMATS[file.name.split(".").pop()?.toLowerCase()]?.label : "";
  const fileStatus = invalid
    ? { tone: "error", label: "Can’t preview", Icon: TriangleAlert }
    : qualityFailure
      ? qualityFailure.unavailable
        ? { tone: "error", label: "Check unavailable", Icon: TriangleAlert }
        : { tone: "error", label: "Didn’t pass", Icon: TriangleAlert }
      : submitting
        ? { tone: "busy", label: "Checking…", Icon: Loader2, spin: true }
        : qualityPassed || result || receivedOnly
          ? { tone: "ok", label: "Passed check", Icon: CheckCircle2 }
          : previewState === "loading"
            ? { tone: "busy", label: "Reading video…", Icon: Loader2, spin: true }
            : { tone: "ready", label: "Ready to check", Icon: Clock };

  function startOver() {
    removeVideo();
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  }

  return (
    <UserShell user={user} onLogout={handleLogout} pageTitle="Upload Video">
      <div className="ish-flow">
        <header className="ish-page-head">
          <p className="ish-page-eyebrow">From your device</p>
          <h1 className="ds-h1">Upload a video</h1>
          <p className="ish-page-lead">
            Choose a recording of your signing. We check its quality first, then translate it when sign recognition is
            available.
          </p>
        </header>

        <StepBar steps={["Choose video", "Quality check", "Translate"]} current={stepIndex} label="Upload steps" />

        <input
          ref={inputRef}
          id="ish-upload-input"
          className="ds-sr-only"
          type="file"
          accept=".mp4,.webm,.mov,video/mp4,video/webm,video/quicktime"
          onChange={handleInput}
        />

        <div className="ish-capture-grid">
          <section className="ish-capture ish-studio" aria-label="Video">
            {!hasSelection ? (
              <label
                htmlFor="ish-upload-input"
                className={`ish-dropzone ${isDragging ? "is-dragging" : ""} ${fileError ? "is-error" : ""}`.trim()}
                onDragOver={handleDragOver}
                onDragEnter={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    inputRef.current?.click();
                  }
                }}
              >
                <span className="ish-dropzone-icon" aria-hidden="true">
                  <UploadCloud size={30} strokeWidth={1.7} />
                </span>
                <span className="ish-dropzone-title">
                  {isDragging ? "Release to add your video" : "Drag your video here"}
                </span>
                <span className="ish-dropzone-hint">
                  {isDragging ? "We’ll check it before anything is uploaded." : "or choose a file from your device"}
                </span>
                <span className="ds-btn ds-btn--primary ds-btn--lg ish-dropzone-btn" aria-hidden="true">
                  <FolderOpen size={18} strokeWidth={2} aria-hidden="true" />
                  <span>Browse files</span>
                </span>
                <span className="ish-dropzone-specs" aria-label="Accepted videos">
                  <span>MP4 · WebM · MOV</span>
                  <span>Up to {MAX_MB} MB</span>
                  <span>
                    {criteria.clip.minDurationSeconds}–{criteria.clip.maxDurationSeconds} seconds
                  </span>
                </span>
              </label>
            ) : (
              <div className={`ish-stage is-preview ${invalid ? "is-invalid" : ""}`.trim()}>
                <video
                  ref={videoRef}
                  className="ish-stage-video is-contain"
                  src={videoUrl}
                  controls
                  playsInline
                  preload="metadata"
                  aria-label={`Preview of ${file.name}`}
                  onLoadedMetadata={(event) => {
                    if (currentUrlRef.current !== videoUrl) return;
                    const video = event.currentTarget;
                    if (video.videoWidth <= 0 || video.videoHeight <= 0) {
                      handlePreviewError(videoUrl);
                      return;
                    }
                    setDuration(Number.isFinite(video.duration) && video.duration >= 0 ? video.duration : null);
                    setDimensions({ width: video.videoWidth, height: video.videoHeight });
                    setPreviewError("");
                    setPreviewState("ready");
                  }}
                  onError={() => handlePreviewError(videoUrl)}
                />
              </div>
            )}

            {hasSelection && (
              <div className={`ish-file-card is-${fileStatus.tone}`}>
                <span className="ish-file-icon" aria-hidden="true">
                  <FileVideo size={20} strokeWidth={1.8} />
                </span>
                <div className="ish-file-copy">
                  <strong className="ish-truncate" title={file.name}>
                    {file.name}
                  </strong>
                  <ul className="ish-file-meta" aria-label="Video details">
                    {formatLabel && <li>{formatLabel}</li>}
                    <li>{formatFileSize(file.size)}</li>
                    {duration !== null && <li>{formatDuration(duration)}</li>}
                    {dimensions && (
                      <li>
                        {dimensions.width}×{dimensions.height}
                      </li>
                    )}
                  </ul>
                </div>
                <span className={`ish-file-status is-${fileStatus.tone}`} role="status">
                  <fileStatus.Icon size={14} strokeWidth={2.2} aria-hidden="true" className={fileStatus.spin ? "ish-spin" : undefined} />
                  {fileStatus.label}
                </span>
                {!submitting && !result && !receivedOnly && (
                  <div className="ish-file-actions">
                    <Button variant="secondary" size="sm" onClick={() => inputRef.current?.click()}>
                      <RefreshCw size={15} strokeWidth={2} aria-hidden="true" />
                      <span>Replace</span>
                    </Button>
                    <button type="button" className="ish-icon-toggle ish-file-remove" onClick={removeVideo} aria-label="Remove video">
                      <Trash2 size={17} strokeWidth={1.9} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {(fileError || previewError) && (
              <AuthFeedback variant="error" title={fileErrorName ? `Can’t use ${fileErrorName}` : "Can’t use this video"}>
                <p>{fileError || previewError}</p>
              </AuthFeedback>
            )}

            {qualityFailure && (
              <QualityFailure
                result={qualityFailure}
                actionLabel="Upload another video"
                actionIcon={UploadCloud}
                onAction={() => {
                  removeVideo();
                  inputRef.current?.click();
                }}
              />
            )}

            {qualityPassed && !qualityFailure && !receivedOnly && <QualityPassed result={qualityPassed} />}

            {hasSelection && !result && !qualityFailure && !receivedOnly && (
              <div className="ish-controls ish-stack ish-stack--3">
                {!qualityPassed && <ConsentCheck checked={consent} onChange={setConsent} />}
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  onClick={handleSubmit}
                  disabled={!hasValidPreview || !consent}
                  loading={submitting}
                  loadingLabel="Working…"
                >
                  <span>{recognitionAvailable ? "Check & translate" : "Check video quality"}</span>
                  <ArrowRight size={18} strokeWidth={2} className="ds-rtl-flip" aria-hidden="true" />
                </Button>
                {submitting && (
                  <>
                    <CheckProgress value={progress} label={progressLabel} />
                    <Button variant="ghost" size="sm" onClick={cancelSubmit}>
                      Cancel
                    </Button>
                  </>
                )}
                {cancelled && !submitting && (
                  <p className="ish-note" role="status">
                    Cancelled. Anything already sent is deleted by the server once its check ends.
                  </p>
                )}
              </div>
            )}

            {receivedOnly && (
              <RecognitionUnavailable
                result={qualityPassed}
                actionLabel="Upload another video"
                actionIcon={UploadCloud}
                onAction={startOver}
              />
            )}
            {submissionNotice && (
              <AuthFeedback variant="error" title="Something went wrong">
                <p>{submissionNotice}</p>
                <div className="ish-cluster">
                  <Button variant="secondary" size="sm" onClick={handleSubmit} disabled={!hasValidPreview || !consent}>
                    <RefreshCw size={15} strokeWidth={2} aria-hidden="true" />
                    <span>Try again</span>
                  </Button>
                </div>
              </AuthFeedback>
            )}
          </section>

          <aside className="ish-checklist ish-guide" aria-labelledby="ish-upload-tips">
            <h2 id="ish-upload-tips" className="ds-h4">
              For the best result
            </h2>
            <ul>
              <li>
                <ScanFace size={18} strokeWidth={1.8} aria-hidden="true" />
                <span>Face and upper body clearly visible</span>
              </li>
              <li>
                <Hand size={18} strokeWidth={1.8} aria-hidden="true" />
                <span>Signing hand (or hands) stay in the frame</span>
              </li>
              <li>
                <Scissors size={18} strokeWidth={1.8} aria-hidden="true" />
                <span>One phrase, at least 480p</span>
              </li>
              <li>
                <FileVideo size={18} strokeWidth={1.8} aria-hidden="true" />
                <span>
                  MP4, WebM or MOV, up to {MAX_MB} MB
                </span>
              </li>
            </ul>
            <p className="ish-guide-note">
              <ShieldCheck size={16} strokeWidth={1.9} aria-hidden="true" />
              <span>
                Your video is sent only when you press the button, checked, then deleted. It is never stored or used for
                training.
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
                      <UploadCloud size={16} strokeWidth={2} aria-hidden="true" />
                      <span>Upload another</span>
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
