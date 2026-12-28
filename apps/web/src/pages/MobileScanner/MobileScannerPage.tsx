import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Link2,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Send,
  Sparkles,
  Trash2,
  Upload,
  Wifi
} from 'lucide-react';
import type { ConnectionState } from '@formflow/shared-types';
import { createId } from '@formflow/shared-utils';
import {
  areQuadsSimilar,
  checkCameraAvailability,
  computeLaplacianVariance,
  DEFAULT_DOCUMENT_CORNERS,
  detectDocumentBounds,
  enhanceDocumentReadability,
  listCameraDevices,
  requestRearCameraStream,
  rotateCanvas90,
  stopMediaStream,
  warpPerspectiveImageData,
  type CameraDeviceOption,
  type ContrastMode,
  type QuadCorners
} from '../../services/camera';
import { MobilePairingClient } from '../../services/communication';

interface CapturedStudentPage {
  id: string;
  pageNumber: number;
  dataUrl: string;
  blurScore: number;
  isBlurry: boolean;
  uploadState: 'local' | 'uploading' | 'sent' | 'error';
  uploadProgress: number;
}

interface PendingReviewCapture {
  rawCanvas: HTMLCanvasElement;
  processedDataUrl: string;
  corners: QuadCorners;
  blurScore: number;
  isBlurry: boolean;
  contrastMode: ContrastMode;
  targetPageNumber: number;
}

function renderProcessedPreview(
  rawCanvas: HTMLCanvasElement,
  corners: QuadCorners,
  contrastMode: ContrastMode
): { dataUrl: string; blurScore: number; isBlurry: boolean } {
  const srcCtx = rawCanvas.getContext('2d');
  if (!srcCtx) {
    return { dataUrl: rawCanvas.toDataURL('image/jpeg', 0.9), blurScore: 0, isBlurry: true };
  }
  const srcImg = srcCtx.getImageData(0, 0, rawCanvas.width, rawCanvas.height);
  const blur = computeLaplacianVariance(srcImg);

  // Target portrait A4-like width/height capped for smooth mobile canvas performance
  const targetW = 960;
  const targetH = 1358;
  const warped = warpPerspectiveImageData(srcImg, corners, targetW, targetH);
  const enhanced = enhanceDocumentReadability(warped, contrastMode);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = targetW;
  outCanvas.height = targetH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) {
    return { dataUrl: rawCanvas.toDataURL('image/jpeg', 0.9), blurScore: blur.score, isBlurry: blur.isBlurry };
  }
  outCtx.putImageData(enhanced, 0, 0);

  return {
    dataUrl: outCanvas.toDataURL('image/jpeg', 0.92),
    blurScore: blur.score,
    isBlurry: blur.isBlurry
  };
}

export function MobileScannerPage() {
  const [searchParams] = useSearchParams();

  // Pairing & Realtime state
  const [sessionId, setSessionId] = useState(searchParams.get('session') ?? '');
  const [pairingToken, setPairingToken] = useState(searchParams.get('token') ?? '');
  const [wsUrl, setWsUrl] = useState(
    searchParams.get('ws') ?? (import.meta.env.VITE_WS_URL || 'ws://localhost:4000/ws')
  );
  const [pairingLinkInput, setPairingLinkInput] = useState('');
  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected');
  const [connectionError, setConnectionError] = useState<string | null>(null);

  // Camera state
  const cameraAvail = checkCameraAvailability();
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<CameraDeviceOption[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [autoCapture, setAutoCapture] = useState(false);
  const [liveQuad, setLiveQuad] = useState<QuadCorners | null>(null);
  const [liveSharpness, setLiveSharpness] = useState<number | null>(null);

  // Student multi-page state
  const [studentGroupId, setStudentGroupId] = useState(() => createId('mobstu'));
  const [studentCounter, setStudentCounter] = useState(1);
  const [pages, setPages] = useState<CapturedStudentPage[]>([]);
  const [targetPageNumber, setTargetPageNumber] = useState<number>(1);
  const [pendingReview, setPendingReview] = useState<PendingReviewCapture | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const clientRef = useRef<MobilePairingClient | null>(null);
  const lastStableQuadRef = useRef<QuadCorners | null>(null);
  const stableHitsRef = useRef(0);

  const connectPairing = useCallback(
    (sid: string, tok: string, url: string) => {
      if (!sid.trim() || !tok.trim() || !url.trim()) {
        setConnectionError('Session ID, pairing token, and WebSocket URL are required.');
        return;
      }
      setConnectionError(null);
      clientRef.current?.disconnect();
      const label =
        typeof navigator !== 'undefined'
          ? `Mobile (${navigator.platform || 'Browser'})`
          : 'Mobile Browser';

      const client = new MobilePairingClient(sid.trim(), tok.trim(), url.trim(), label, {
        onStateChange: (state) => setConnectionState(state),
        onAck: (ack) => {
          setPages((prev) =>
            prev.map((p) =>
              p.pageNumber === ack.pageNumber
                ? { ...p, uploadState: 'sent', uploadProgress: 100 }
                : p
            )
          );
          setStatusMessage(`Page ${ack.pageNumber} synced to desktop (${ack.studentId}).`);
        },
        onRevoked: () => {
          setConnectionState('disconnected');
          setConnectionError('Session was revoked by the desktop operator.');
        },
        onError: (msg) => setConnectionError(msg)
      });
      clientRef.current = client;
      client.connect();
    },
    []
  );

  // Auto-connect if launched via QR URL
  useEffect(() => {
    const sid = searchParams.get('session');
    const tok = searchParams.get('token');
    const ws = searchParams.get('ws') ?? (import.meta.env.VITE_WS_URL || 'ws://localhost:4000/ws');
    if (sid && tok) {
      connectPairing(sid, tok, ws);
    }
    return () => {
      clientRef.current?.disconnect();
      stopMediaStream(streamRef.current);
    };
  }, [searchParams, connectPairing]);

  const startCamera = async (deviceId?: string) => {
    setCameraError(null);
    stopMediaStream(streamRef.current);
    try {
      const stream = await requestRearCameraStream(deviceId);
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      const list = await listCameraDevices();
      setCameras(list);
    } catch (err) {
      setCameraActive(false);
      setCameraError(
        err instanceof Error
          ? err.message
          : 'Camera permission denied or unavailable on this device.'
      );
    }
  };

  const stopCamera = () => {
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    setCameraActive(false);
    setLiveQuad(null);
  };

  const captureFrameFromCanvas = useCallback(
    (sourceCanvas: HTMLCanvasElement, detectedCorners?: QuadCorners) => {
      const ctx = sourceCanvas.getContext('2d');
      if (!ctx) return;
      const imgData = ctx.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height);
      const detection = detectedCorners
        ? { corners: detectedCorners }
        : detectDocumentBounds(imgData);
      const result = renderProcessedPreview(sourceCanvas, detection.corners, 'document');

      setPendingReview({
        rawCanvas: sourceCanvas,
        processedDataUrl: result.dataUrl,
        corners: detection.corners,
        blurScore: result.blurScore,
        isBlurry: result.isBlurry,
        contrastMode: 'document',
        targetPageNumber
      });
    },
    [targetPageNumber]
  );

  const handleManualCapture = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    captureFrameFromCanvas(canvas, liveQuad ?? undefined);
  }, [captureFrameFromCanvas, liveQuad]);

  // Live document boundary + auto-capture polling loop
  useEffect(() => {
    if (!cameraActive || pendingReview) return;

    const interval = setInterval(() => {
      const video = videoRef.current;
      if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

      const sampleCanvas = document.createElement('canvas');
      const sampleW = 320;
      const sampleH = Math.round((video.videoHeight / video.videoWidth) * sampleW);
      sampleCanvas.width = sampleW;
      sampleCanvas.height = sampleH;
      const sCtx = sampleCanvas.getContext('2d');
      if (!sCtx) return;

      sCtx.drawImage(video, 0, 0, sampleW, sampleH);
      const sampleData = sCtx.getImageData(0, 0, sampleW, sampleH);
      const detection = detectDocumentBounds(sampleData);
      const blur = computeLaplacianVariance(sampleData);
      setLiveSharpness(blur.score);
      setLiveQuad(detection.detected ? detection.corners : null);

      if (autoCapture && detection.detected && !blur.isBlurry) {
        if (
          lastStableQuadRef.current &&
          areQuadsSimilar(lastStableQuadRef.current, detection.corners)
        ) {
          stableHitsRef.current += 1;
        } else {
          stableHitsRef.current = 1;
        }
        lastStableQuadRef.current = detection.corners;

        if (stableHitsRef.current >= 3) {
          stableHitsRef.current = 0;
          handleManualCapture();
        }
      } else {
        stableHitsRef.current = 0;
      }
    }, 350);

    return () => clearInterval(interval);
  }, [cameraActive, autoCapture, pendingReview, handleManualCapture]);

  const handleFileCapture = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      captureFrameFromCanvas(canvas);
    };
    img.src = dataUrl;
  };

  const handleRotatePending = (dir: 'cw' | 'ccw') => {
    if (!pendingReview) return;
    const rotated = rotateCanvas90(pendingReview.rawCanvas, dir);
    const res = renderProcessedPreview(
      rotated,
      DEFAULT_DOCUMENT_CORNERS,
      pendingReview.contrastMode
    );
    setPendingReview({
      ...pendingReview,
      rawCanvas: rotated,
      corners: DEFAULT_DOCUMENT_CORNERS,
      processedDataUrl: res.dataUrl,
      blurScore: res.blurScore,
      isBlurry: res.isBlurry
    });
  };

  const handleToggleContrast = () => {
    if (!pendingReview) return;
    const nextMode: ContrastMode =
      pendingReview.contrastMode === 'document' ? 'natural' : 'document';
    const res = renderProcessedPreview(
      pendingReview.rawCanvas,
      pendingReview.corners,
      nextMode
    );
    setPendingReview({
      ...pendingReview,
      contrastMode: nextMode,
      processedDataUrl: res.dataUrl
    });
  };

  const handleAcceptPendingPage = () => {
    if (!pendingReview) return;
    const newPage: CapturedStudentPage = {
      id: createId('cpage'),
      pageNumber: pendingReview.targetPageNumber,
      dataUrl: pendingReview.processedDataUrl,
      blurScore: pendingReview.blurScore,
      isBlurry: pendingReview.isBlurry,
      uploadState: 'local',
      uploadProgress: 0
    };

    setPages((prev) => {
      const filtered = prev.filter((p) => p.pageNumber !== newPage.pageNumber);
      return [...filtered, newPage].sort((a, b) => a.pageNumber - b.pageNumber);
    });
    setPendingReview(null);
    setTargetPageNumber((prev) => Math.max(prev + 1, pages.length + 2));
  };

  const handleSendAllToDesktop = async () => {
    const client = clientRef.current;
    if (!client || connectionState !== 'connected') {
      setConnectionError('Pair and connect to a desktop session before uploading pages.');
      return;
    }

    const pendingPages = pages.filter((p) => p.uploadState !== 'sent');
    for (const page of pendingPages) {
      setPages((prev) =>
        prev.map((p) =>
          p.id === page.id ? { ...p, uploadState: 'uploading', uploadProgress: 5 } : p
        )
      );
      try {
        await client.sendPage({
          studentGroupId,
          pageNumber: page.pageNumber,
          totalPages: pages.length,
          mimeType: 'image/jpeg',
          dataUrl: page.dataUrl,
          blurScore: page.blurScore,
          onProgress: (percent) => {
            setPages((prev) =>
              prev.map((p) =>
                p.id === page.id ? { ...p, uploadProgress: percent } : p
              )
            );
          }
        });
      } catch (err) {
        setPages((prev) =>
          prev.map((p) => (p.id === page.id ? { ...p, uploadState: 'error' } : p))
        );
        setConnectionError(err instanceof Error ? err.message : 'Failed to upload page');
      }
    }
  };

  const handleApplyPairingLink = () => {
    try {
      const parsed = new URL(pairingLinkInput.trim());
      const sid = parsed.searchParams.get('session') ?? '';
      const tok = parsed.searchParams.get('token') ?? '';
      const ws = parsed.searchParams.get('ws') ?? wsUrl;
      setSessionId(sid);
      setPairingToken(tok);
      setWsUrl(ws);
      connectPairing(sid, tok, ws);
    } catch {
      setConnectionError('Invalid pairing URL pasted.');
    }
  };

  const handleStartNextStudent = () => {
    setStudentGroupId(createId('mobstu'));
    setStudentCounter((c) => c + 1);
    setPages([]);
    setTargetPageNumber(1);
    setPendingReview(null);
    setStatusMessage('Ready to scan next student admission form.');
  };

  return (
    <div className="flex-1 flex flex-col gap-3">
      {/* Pairing Status Bar */}
      <div className="rounded-xl bg-forest-900 border border-forest-800 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wifi
              className={`w-4 h-4 ${
                connectionState === 'connected' ? 'text-emerald-400' : 'text-amber-300'
              }`}
            />
            <span className="text-xs font-semibold text-white capitalize">
              {connectionState.replace('_', ' ')}
            </span>
          </div>
          <span className="text-[11px] text-emerald-200/80">
            Student #{studentCounter} · {pages.length} page(s)
          </span>
        </div>

        {connectionState !== 'connected' ? (
          <div className="space-y-2 pt-1 border-t border-forest-800">
            <div className="flex gap-1.5">
              <input
                type="url"
                value={pairingLinkInput}
                onChange={(e) => setPairingLinkInput(e.target.value)}
                placeholder="Paste desktop pairing link..."
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-forest-950 border border-forest-700 text-xs text-white placeholder:text-emerald-200/40"
              />
              <button
                type="button"
                onClick={handleApplyPairingLink}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                Pair
              </button>
            </div>
            {sessionId && pairingToken ? (
              <button
                type="button"
                onClick={() => connectPairing(sessionId, pairingToken, wsUrl)}
                className="w-full py-1.5 rounded-lg bg-forest-800 hover:bg-forest-700 text-xs font-medium text-white cursor-pointer"
              >
                Reconnect to Session {sessionId}
              </button>
            ) : null}
          </div>
        ) : null}

        {connectionError ? (
          <p className="text-[11px] text-rose-300 bg-rose-950/60 px-2.5 py-1.5 rounded-md">
            {connectionError}
          </p>
        ) : null}
      </div>

      {statusMessage ? (
        <div className="rounded-lg bg-emerald-900/60 border border-emerald-700 px-3 py-2 text-xs text-emerald-100 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      ) : null}

      {/* Main Viewport: Either Pending Crop/Blur Review OR Live Camera */}
      {pendingReview ? (
        <div className="rounded-2xl bg-forest-900 border border-forest-800 p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white">
              Review Page {pendingReview.targetPageNumber}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                pendingReview.isBlurry
                  ? 'bg-rose-500/20 text-rose-200 border border-rose-400/40'
                  : 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
              }`}
            >
              Sharpness {pendingReview.blurScore} {pendingReview.isBlurry ? '· Blurry' : '· Clear'}
            </span>
          </div>

          {pendingReview.isBlurry ? (
            <div className="rounded-lg bg-amber-500/15 border border-amber-400/40 p-2.5 text-[11px] text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <span>
                Image appears blurry for English handwriting OCR. Recapture with steady hands for
                best accuracy.
              </span>
            </div>
          ) : null}

          <img
            src={pendingReview.processedDataUrl}
            alt="Processed admission page preview"
            className="w-full max-h-80 object-contain rounded-xl bg-black/40 border border-forest-800"
          />

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => handleRotatePending('ccw')}
              className="py-2 rounded-lg bg-forest-950 border border-forest-800 text-xs text-emerald-100 inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Rotate L
            </button>
            <button
              type="button"
              onClick={() => handleRotatePending('cw')}
              className="py-2 rounded-lg bg-forest-950 border border-forest-800 text-xs text-emerald-100 inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
              Rotate R
            </button>
            <button
              type="button"
              onClick={handleToggleContrast}
              className="py-2 rounded-lg bg-forest-950 border border-forest-800 text-xs text-emerald-100 inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {pendingReview.contrastMode === 'document' ? 'Enhanced' : 'Natural'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPendingReview(null)}
              className="py-2.5 rounded-xl bg-forest-800 text-xs font-medium text-white cursor-pointer"
            >
              Recapture
            </button>
            <button
              type="button"
              onClick={handleAcceptPendingPage}
              className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              Keep Page {pendingReview.targetPageNumber}
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-forest-900/70 border border-forest-800 overflow-hidden flex flex-col">
          <div className="relative aspect-[3/4] bg-black flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
            />

            {cameraActive && liveQuad ? (
              <svg
                viewBox="0 0 1 1"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none"
              >
                <polygon
                  points={`${liveQuad.topLeft.x},${liveQuad.topLeft.y} ${liveQuad.topRight.x},${liveQuad.topRight.y} ${liveQuad.bottomRight.x},${liveQuad.bottomRight.y} ${liveQuad.bottomLeft.x},${liveQuad.bottomLeft.y}`}
                  fill="rgba(16, 185, 129, 0.12)"
                  stroke="#34D399"
                  strokeWidth="0.008"
                />
              </svg>
            ) : null}

            {!cameraActive ? (
              <div className="p-6 text-center space-y-3">
                <Camera className="w-10 h-10 text-emerald-300 mx-auto" />
                <p className="text-sm font-medium text-white">
                  Ready to Scan Page {targetPageNumber}
                </p>
                <p className="text-xs text-emerald-200/75 max-w-xs">
                  {cameraAvail.supported
                    ? 'Enable rear camera for live boundary detection & perspective correction.'
                    : 'Use photo upload below if browser camera API is unavailable.'}
                </p>
                {cameraError ? (
                  <p className="text-xs text-rose-300">{cameraError}</p>
                ) : null}
                <div className="flex flex-col gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void startCamera(selectedCameraId || undefined)}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
                  >
                    Start Rear Camera
                  </button>
                  <label className="px-4 py-2 rounded-xl bg-forest-950 border border-forest-700 text-xs text-emerald-100 inline-flex items-center justify-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    Capture / Choose Photo
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => void handleFileCapture(e.target.files)}
                    />
                  </label>
                </div>
              </div>
            ) : null}

            {cameraActive && liveSharpness !== null ? (
              <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/60 text-[11px] text-emerald-200">
                Focus: {liveSharpness}
              </span>
            ) : null}
          </div>

          {cameraActive ? (
            <div className="p-3 bg-forest-950 border-t border-forest-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <label className="inline-flex items-center gap-1.5 text-emerald-100">
                  <input
                    type="checkbox"
                    checked={autoCapture}
                    onChange={(e) => setAutoCapture(e.target.checked)}
                  />
                  Auto-detect &amp; capture
                </label>

                {cameras.length > 1 ? (
                  <select
                    value={selectedCameraId}
                    onChange={(e) => {
                      setSelectedCameraId(e.target.value);
                      void startCamera(e.target.value);
                    }}
                    className="px-2 py-1 rounded bg-forest-900 border border-forest-700 text-[11px] text-white max-w-[140px]"
                  >
                    {cameras.map((cam) => (
                      <option key={cam.deviceId} value={cam.deviceId}>
                        {cam.label}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleManualCapture}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
                >
                  Capture Page {targetPageNumber}
                </button>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="px-3 py-2.5 rounded-xl bg-forest-900 border border-forest-700 text-xs text-emerald-100 cursor-pointer"
                >
                  Stop
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* Multi-Page Thumbnails & Actions */}
      <div className="rounded-xl bg-forest-900 border border-forest-800 p-3.5 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-white">Student Pages (Page 1, Page 2+)</p>
          <button
            type="button"
            onClick={() => setTargetPageNumber(pages.length + 1)}
            className="text-[11px] text-emerald-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Add Page {pages.length + 1}
          </button>
        </div>

        {pages.length === 0 ? (
          <p className="text-[11px] text-emerald-200/70">
            Capture Page 1 and Page 2 of the Student Admission Form to group them under one student.
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {pages.map((page) => (
              <div
                key={page.id}
                className="rounded-lg bg-forest-950 border border-forest-800 p-1.5 space-y-1"
              >
                <img
                  src={page.dataUrl}
                  alt={`Page ${page.pageNumber}`}
                  className="w-full h-20 object-cover rounded"
                />
                <div className="flex items-center justify-between text-[10px] text-emerald-100">
                  <span>P{page.pageNumber}</span>
                  <span>
                    {page.uploadState === 'sent'
                      ? 'Sent'
                      : page.uploadState === 'uploading'
                        ? `${page.uploadProgress}%`
                        : 'Ready'}
                  </span>
                </div>
                <div className="flex justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => setTargetPageNumber(page.pageNumber)}
                    className="flex-1 py-0.5 rounded bg-forest-800 text-[10px] text-white cursor-pointer"
                    title="Replace page"
                  >
                    <RefreshCw className="w-2.5 h-2.5 mx-auto" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPages((prev) =>
                        prev
                          .filter((p) => p.id !== page.id)
                          .map((p, idx) => ({ ...p, pageNumber: idx + 1 }))
                      )
                    }
                    className="flex-1 py-0.5 rounded bg-rose-900/70 text-[10px] text-rose-200 cursor-pointer"
                    title="Delete page"
                  >
                    <Trash2 className="w-2.5 h-2.5 mx-auto" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={handleStartNextStudent}
            className="py-2 rounded-xl bg-forest-950 border border-forest-700 text-xs font-medium text-emerald-100 cursor-pointer"
          >
            Next Student
          </button>
          <button
            type="button"
            disabled={pages.length === 0}
            onClick={() => void handleSendAllToDesktop()}
            className="py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            Send to Desktop
          </button>
        </div>
      </div>
    </div>
  );
}
