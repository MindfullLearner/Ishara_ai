import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  FileVideo,
  Hand,
  ScanFace,
  Scissors,
  ShieldCheck,
  UploadCloud,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { logoutUser } from "../api/auth";
import { IS_DEMO_MODE } from "../api/config";
import { translateVideo } from "../api/translations";
import { recordDemoCheck, submitVideoForCheck } from "../api/videos";
import AuthFeedback from "../components/AuthFeedback";
import Button from "../components/ds/Button";
import StepBar from "../components/ds/StepBar";
import AvatarPanel from "../components/avatar/AvatarPanel";
import TranslationOutput from "../components/ds/TranslationOutput";
import UserShell from "../components/ds/UserShell";
import { ISHARA_EASE, usePrefersReducedMotion } from "../components/ds/MotionPrimitives";
import { CheckProgress, ConsentCheck, QualityFailure, QualityPassed } from "../components/quality/QualityReport";
import criteria from "../quality/criteria";
import { checkClip } from "../quality/clipCheck";
import { reason } from "../quality/evaluate";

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
  const [previewState, setPreviewState] = useState("idle");
  const [fileError, setFileError] = useState("");
  const [fileErrorName, setFileErrorName] = useState("");
  const [previewError, setPreviewError] = useState("");
  const [submissionNotice, setSubmissionNotice] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [consent, setConsent] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [qualityFailure, setQualityFailure] = useState(null);
  const [qualityPassed, setQualityPassed] = useState(null);
  const abortRef = useRef(null);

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
    setPreviewState("idle");
    setPreviewError("");
    setSubmissionNotice("");
    setResult(null);
    setQualityFailure(null);
    setQualityPassed(null);
    setProgress(0);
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
    setQualityFailure(null);
    setQualityPassed(null);
    setSubmitting(true);
    setProgress(0);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      let check;
      if (IS_DEMO_MODE) {
        // Demo: same criteria, run in the browser; storage is simulated.
        setProgressLabel("Checking hands and framing…");
        try {
          check = (await checkClip(file, { onProgress: setProgress, signal: controller.signal })).result;
        } catch (error) {
          if (error?.name === "AbortError") return;
          check = { passed: false, score: 0, reasons: [reason("CHECK_UNAVAILABLE", criteria)] };
        }
        if (check.passed) recordDemoCheck({ file, result: check, source: "upload", clipDuration: duration });
      } else {
        // Real: the backend check is the one that counts.
        setProgressLabel("Uploading and checking on the server…");
        check = (await submitVideoForCheck(file, {
          source: "upload",
          consent,
          clipDuration: duration,
          onProgress: setProgress,
          signal: controller.signal,
        })).result;
      }
      if (!check?.passed) {
        setQualityFailure(check);
        return;
      }
      setQualityPassed(check);
      setProgress(1);
      setProgressLabel("Translating…");
      const data = await translateVideo(file, { inputSource: "upload", clipDuration: duration });
      setResult(data);
    } catch (error) {
      if (error?.name !== "AbortError") {
        setSubmissionNotice(error.message || "Something went wrong. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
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

  function startOver() {
    removeVideo();
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  }

  return (
    <UserShell user={user} onLogout={handleLogout} pageTitle="Upload Video">
      <div className="ish-flow">
        <header className="ish-page-head">
          <h1 className="ds-h1">Upload a video</h1>
          <p className="ish-page-lead">Choose a recording of your signing and we’ll translate it.</p>
        </header>

        <StepBar steps={["Choose", "Check", "Translate"]} current={stepIndex} label="Upload steps" />

        <input
          ref={inputRef}
          id="ish-upload-input"
          className="ds-sr-only"
          type="file"
          accept=".mp4,.webm,.mov,video/mp4,video/webm,video/quicktime"
          onChange={handleInput}
        />

        <div className="ish-capture-grid">
          <section className="ish-capture" aria-label="Video">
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
                  {isDragging ? "Drop your video here" : "Drag a video here, or browse"}
                </span>
                <span className="ish-dropzone-hint">MP4, WebM or MOV · up to {MAX_MB} MB · {criteria.clip.minDurationSeconds}–{criteria.clip.maxDurationSeconds} s</span>
                <span className="ds-btn ds-btn--secondary ds-btn--sm ish-dropzone-btn" aria-hidden="true">
                  Browse files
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
                    setPreviewError("");
                    setPreviewState("ready");
                  }}
                  onError={() => handlePreviewError(videoUrl)}
                />
              </div>
            )}

            {hasSelection && (
              <div className="ish-file-card">
                <span className="ish-file-icon" aria-hidden="true">
                  <FileVideo size={20} strokeWidth={1.8} />
                </span>
                <div className="ish-file-copy">
                  <strong className="ish-truncate" title={file.name}>
                    {file.name}
                  </strong>
                  <span>
                    {formatFileSize(file.size)}
                    {previewState === "loading"
                      ? " · Checking…"
                      : duration !== null
                        ? ` · ${formatDuration(duration)}`
                        : ""}
                  </span>
                </div>
                {!submitting && !result && (
                  <div className="ish-file-actions">
                    <Button variant="ghost" size="sm" onClick={() => inputRef.current?.click()}>
                      Replace
                    </Button>
                    <button type="button" className="ish-icon-toggle" onClick={removeVideo} aria-label="Remove video">
                      <X size={18} strokeWidth={2} aria-hidden="true" />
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

            {qualityPassed && !qualityFailure && <QualityPassed result={qualityPassed} />}

            {hasSelection && !result && !qualityFailure && (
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
                  <span>Check &amp; translate</span>
                  <ArrowRight size={18} strokeWidth={2} className="ds-rtl-flip" aria-hidden="true" />
                </Button>
                {submitting && <CheckProgress value={progress} label={progressLabel} />}
                {IS_DEMO_MODE && <p className="ish-demo-note">Demo mode: checked in your browser, storage is simulated.</p>}
              </div>
            )}

            {submissionNotice && (
              <AuthFeedback variant="error" title="Translation failed">
                <p>{submissionNotice}</p>
              </AuthFeedback>
            )}
          </section>

          <aside className="ish-checklist" aria-labelledby="ish-upload-tips">
            <h2 id="ish-upload-tips" className="ds-h4">
              For the best result
            </h2>
            <ul>
              <li>
                <ScanFace size={20} strokeWidth={1.8} aria-hidden="true" />
                <span>Face and upper body clearly visible</span>
              </li>
              <li>
                <Hand size={20} strokeWidth={1.8} aria-hidden="true" />
                <span>Both hands stay in the frame</span>
              </li>
              <li>
                <Scissors size={20} strokeWidth={1.8} aria-hidden="true" />
                <span>One phrase, at least 480p</span>
              </li>
              <li>
                <ShieldCheck size={20} strokeWidth={1.8} aria-hidden="true" />
                <span>Only videos that pass are stored, privately</span>
              </li>
            </ul>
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
