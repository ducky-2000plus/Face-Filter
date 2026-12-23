import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  ChevronDown,
  ChevronUp,
  Columns2,
  FlipHorizontal2,
  Pause,
  Play,
  Redo2,
  RefreshCw,
  RotateCcw,
  ScanFace,
  Sliders,
  Square,
  Undo2,
  Upload,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AILookView } from './components/AILookView';
import { GalleryView } from './components/GalleryView';
import { InspectorPanel } from './components/InspectorPanel';
import { TopBar } from './components/TopBar';
import { DEFAULT_STUDIO_STATE, FILTER_PRESETS, SAMPLE_PORTRAITS } from './data/presets';
import { faceTracker, type TrackerStatus } from './lib/faceTracker';
import {
  deleteGalleryItem,
  listGalleryItems,
  loadSavedPresets,
  persistSavedPresets,
  saveGalleryItem,
} from './lib/galleryDb';
import { studioRenderer } from './lib/renderer';
import type {
  ActiveView,
  AIStyleRecipe,
  FaceDetectionResult,
  GalleryItem,
  InspectorTab,
  MediaSourceKind,
  SavedPreset,
  StudioState,
} from './types/studio';

function cloneState(s: StudioState): StudioState {
  return {
    ...s,
    customGrade: { ...s.customGrade },
    beauty: { ...s.beauty },
    makeup: { ...s.makeup },
    stickers: s.stickers.map((st) => ({ ...st })),
  };
}

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('studio');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('filters');
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  // Studio state + undo/redo stacks
  const [studioState, setStudioState] = useState<StudioState>(() => cloneState(DEFAULT_STUDIO_STATE));
  const stateRef = useRef<StudioState>(studioState);
  stateRef.current = studioState;

  const historyPastRef = useRef<StudioState[]>([]);
  const historyFutureRef = useRef<StudioState[]>([]);
  const lastCommittedRef = useRef<StudioState>(cloneState(DEFAULT_STUDIO_STATE));
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // Media sources
  const [sourceKind, setSourceKind] = useState<MediaSourceKind>('sample');
  const [activeSampleIdx, setActiveSampleIdx] = useState(0);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isVideoPlaying, setIsVideoPlaying] = useState(true);
  const [isVideoMuted, setIsVideoMuted] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);

  // Canvas & element refs
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);
  const fileUploadRef = useRef<HTMLInputElement>(null);

  // Face tracking & segmentation caches
  const [trackerStatus, setTrackerStatus] = useState<TrackerStatus>('idle');
  const [faceDetected, setFaceDetected] = useState(false);
  const staticFaceRef = useRef<FaceDetectionResult | null>(null);
  const staticSegMaskRef = useRef<HTMLCanvasElement | null>(null);
  const liveFaceRef = useRef<FaceDetectionResult | null>(null);
  const liveSegMaskRef = useRef<HTMLCanvasElement | null>(null);
  const sourceVersionRef = useRef(0);

  // Compare split wipe
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [compareSplit, setCompareSplit] = useState(0.5);
  const compareSplitRef = useRef<number | null>(null);
  compareSplitRef.current = compareEnabled ? compareSplit : null;
  const draggingSplitRef = useRef(false);

  // Sticker drag tracking
  const draggingStickerIdRef = useRef<string | null>(null);

  // Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef<number>(0);

  // Shutter flash & toast feedback
  const [flashActive, setFlashActive] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Gallery & saved custom AI presets
  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>([]);
  const [savedPresets, setSavedPresets] = useState<SavedPreset[]>(() => loadSavedPresets());

  // AI stylist state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [lastAiRecipe, setLastAiRecipe] = useState<AIStyleRecipe | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 2600);
  }, []);

  const syncHistoryFlags = useCallback(() => {
    setCanUndo(historyPastRef.current.length > 0);
    setCanRedo(historyFutureRef.current.length > 0);
  }, []);

  const updateStudioState = useCallback(
    (updater: (prev: StudioState) => StudioState, pushHistory = false) => {
      setStudioState((prev) => {
        const next = updater(prev);
        if (pushHistory) {
          historyPastRef.current = [...historyPastRef.current.slice(-39), cloneState(prev)];
          historyFutureRef.current = [];
          lastCommittedRef.current = cloneState(next);
          syncHistoryFlags();
        }
        return next;
      });
    },
    [syncHistoryFlags]
  );

  const commitHistory = useCallback(() => {
    const prev = lastCommittedRef.current;
    const curr = stateRef.current;
    if (JSON.stringify(prev) !== JSON.stringify(curr)) {
      historyPastRef.current = [...historyPastRef.current.slice(-39), cloneState(prev)];
      historyFutureRef.current = [];
      lastCommittedRef.current = cloneState(curr);
      syncHistoryFlags();
    }
  }, [syncHistoryFlags]);

  const handleUndo = useCallback(() => {
    const past = historyPastRef.current;
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    historyPastRef.current = past.slice(0, -1);
    historyFutureRef.current = [cloneState(stateRef.current), ...historyFutureRef.current.slice(0, 39)];
    lastCommittedRef.current = cloneState(previous);
    setStudioState(previous);
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  const handleRedo = useCallback(() => {
    const future = historyFutureRef.current;
    if (future.length === 0) return;
    const next = future[0];
    historyFutureRef.current = future.slice(1);
    historyPastRef.current = [...historyPastRef.current.slice(-39), cloneState(stateRef.current)];
    lastCommittedRef.current = cloneState(next);
    setStudioState(next);
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  const handleResetEdits = useCallback(() => {
    const curr = stateRef.current;
    historyPastRef.current = [...historyPastRef.current.slice(-39), cloneState(curr)];
    historyFutureRef.current = [];
    const reset = cloneState(DEFAULT_STUDIO_STATE);
    reset.mirror = curr.mirror;
    lastCommittedRef.current = cloneState(reset);
    setStudioState(reset);
    setCompareEnabled(false);
    syncHistoryFlags();
    showToast('All edits reset');
  }, [syncHistoryFlags, showToast]);

  // Load IndexedDB gallery on mount
  useEffect(() => {
    listGalleryItems()
      .then((list) => setGalleryItems(list))
      .catch(() => {});
  }, []);

  // Subscribe to MediaPipe tracker status
  useEffect(() => {
    return faceTracker.onStatusChange((s) => setTrackerStatus(s));
  }, []);

  // Cleanup camera & URLs on unmount
  useEffect(() => {
    return () => {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
      }
    };
  }, []);

  const stopCameraStream = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
  }, []);

  const revokeObjectUrl = useCallback(() => {
    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
  }, []);

  const analyzeStaticImage = useCallback(async (img: HTMLImageElement, version: number) => {
    const detector = await faceTracker.ensureFaceImage();
    if (sourceVersionRef.current !== version) return;
    if (detector) {
      const res = faceTracker.detectOnImage(img);
      staticFaceRef.current = res;
      setFaceDetected(Boolean(res));
    }
    // Pre-warm segmenter when needed or in background
    const seg = await faceTracker.ensureSegImage();
    if (sourceVersionRef.current !== version) return;
    if (seg) {
      staticSegMaskRef.current = faceTracker.segmentImage(img);
    }
  }, []);

  const loadSamplePortrait = useCallback(
    (index: number) => {
      stopCameraStream();
      revokeObjectUrl();
      setCameraError(null);
      setActiveSampleIdx(index);
      setSourceKind('sample');
      sourceVersionRef.current += 1;
      const version = sourceVersionRef.current;
      staticFaceRef.current = null;
      staticSegMaskRef.current = null;
      setFaceDetected(false);

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (sourceVersionRef.current !== version) return;
        imageRef.current = img;
        const canvas = canvasRef.current;
        if (canvas) {
          const maxDim = 1080;
          const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
          canvas.width = Math.round(img.naturalWidth * scale);
          canvas.height = Math.round(img.naturalHeight * scale);
        }
        analyzeStaticImage(img, version);
      };
      img.src = SAMPLE_PORTRAITS[index].url;
      updateStudioState((p) => ({ ...p, mirror: false }), false);
    },
    [stopCameraStream, revokeObjectUrl, analyzeStaticImage, updateStudioState]
  );

  // Load initial sample portrait on boot
  useEffect(() => {
    loadSamplePortrait(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startCamera = useCallback(
    async (mode: 'user' | 'environment' = facingMode) => {
      setCameraError(null);
      try {
        stopCameraStream();
        revokeObjectUrl();
        sourceVersionRef.current += 1;
        faceTracker.resetSmoothing();
        liveFaceRef.current = null;
        liveSegMaskRef.current = null;

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: mode,
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: true,
        });
        mediaStreamRef.current = stream;

        let video = videoRef.current;
        if (!video) {
          video = document.createElement('video');
          videoRef.current = video;
        }
        video.srcObject = stream;
        video.muted = true;
        video.playsInline = true;
        await video.play();

        const canvas = canvasRef.current;
        if (canvas && video.videoWidth > 0) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
        }

        setFacingMode(mode);
        setSourceKind('camera');
        setIsVideoPlaying(true);
        updateStudioState((p) => ({ ...p, mirror: mode === 'user' }), false);

        // Lazy-load video models
        faceTracker.ensureFaceVideo();
        faceTracker.ensureSegVideo();
      } catch {
        setCameraError('Camera access was blocked or unavailable. You can upload a photo/video or edit a studio portrait.');
        showToast('Camera unavailable — using studio portrait');
      }
    },
    [facingMode, stopCameraStream, revokeObjectUrl, updateStudioState, showToast]
  );

  const loadDeviceFile = useCallback(
    (file: File) => {
      stopCameraStream();
      revokeObjectUrl();
      setCameraError(null);
      sourceVersionRef.current += 1;
      const version = sourceVersionRef.current;
      const url = URL.createObjectURL(file);
      activeObjectUrlRef.current = url;
      setActiveView('studio');

      if (file.type.startsWith('video/')) {
        faceTracker.resetSmoothing();
        liveFaceRef.current = null;
        liveSegMaskRef.current = null;
        let video = videoRef.current;
        if (!video) {
          video = document.createElement('video');
          videoRef.current = video;
        }
        video.srcObject = null;
        video.src = url;
        video.loop = true;
        video.muted = isVideoMuted;
        video.playsInline = true;
        video.onloadedmetadata = () => {
          if (sourceVersionRef.current !== version) return;
          setVideoDuration(video!.duration || 0);
          const canvas = canvasRef.current;
          if (canvas && video!.videoWidth > 0) {
            const maxDim = 1280;
            const scale = Math.min(1, maxDim / Math.max(video!.videoWidth, video!.videoHeight));
            canvas.width = Math.round(video!.videoWidth * scale);
            canvas.height = Math.round(video!.videoHeight * scale);
          }
          video!.play().catch(() => {});
          setIsVideoPlaying(true);
        };
        setSourceKind('video');
        updateStudioState((p) => ({ ...p, mirror: false }), false);
        faceTracker.ensureFaceVideo();
        faceTracker.ensureSegVideo();
        showToast(`Loaded video: ${file.name}`);
      } else {
        staticFaceRef.current = null;
        staticSegMaskRef.current = null;
        setFaceDetected(false);
        const img = new Image();
        img.onload = () => {
          if (sourceVersionRef.current !== version) return;
          imageRef.current = img;
          const canvas = canvasRef.current;
          if (canvas) {
            const maxDim = 1440;
            const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
            canvas.width = Math.round(img.naturalWidth * scale);
            canvas.height = Math.round(img.naturalHeight * scale);
          }
          analyzeStaticImage(img, version);
        };
        img.src = url;
        setSourceKind('image');
        updateStudioState((p) => ({ ...p, mirror: false }), false);
        showToast(`Loaded photo: ${file.name}`);
      }
    },
    [stopCameraStream, revokeObjectUrl, isVideoMuted, analyzeStaticImage, updateStudioState, showToast]
  );

  // Sync mute state to uploaded video element
  useEffect(() => {
    if (sourceKind === 'video' && videoRef.current) {
      videoRef.current.muted = isVideoMuted;
    }
  }, [isVideoMuted, sourceKind]);

  // Main real-time animation & rendering loop
  useEffect(() => {
    let rafId = 0;
    let lastSegRun = 0;
    let frameCount = 0;

    const tick = (nowMs: number) => {
      const canvas = canvasRef.current;
      const state = stateRef.current;

      if (canvas && activeView === 'studio') {
        const isLive = sourceKind === 'camera' || sourceKind === 'video';
        if (isLive && videoRef.current && videoRef.current.readyState >= 2) {
          const video = videoRef.current;
          if (canvas.width === 0 && video.videoWidth > 0) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
          }

          if (frameCount % 2 === 0 || !liveFaceRef.current) {
            const detected = faceTracker.detectOnVideo(video, nowMs);
            liveFaceRef.current = detected;
            if (Boolean(detected) !== faceDetected) {
              setFaceDetected(Boolean(detected));
            }
          }

          if (state.backgroundId !== 'none' && nowMs - lastSegRun > 90) {
            liveSegMaskRef.current = faceTracker.segmentVideo(video, nowMs);
            lastSegRun = nowMs;
          }

          studioRenderer.render(
            canvas,
            video,
            state,
            liveFaceRef.current,
            state.backgroundId !== 'none' ? liveSegMaskRef.current : null,
            nowMs / 1000,
            compareSplitRef.current
          );

          if (sourceKind === 'video' && frameCount % 8 === 0 && video.duration > 0) {
            setVideoProgress(video.currentTime / video.duration);
          }
        } else if (!isLive && imageRef.current && imageRef.current.complete && imageRef.current.naturalWidth > 0) {
          studioRenderer.render(
            canvas,
            imageRef.current,
            state,
            staticFaceRef.current,
            state.backgroundId !== 'none' ? staticSegMaskRef.current : null,
            nowMs / 1000,
            compareSplitRef.current
          );
        }
      }

      frameCount++;
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [activeView, sourceKind, faceDetected]);

  // Recording elapsed timer
  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => {
      setRecordSeconds((Date.now() - recordStartRef.current) / 1000);
    }, 250);
    return () => window.clearInterval(id);
  }, [isRecording]);

  // Trigger download helper
  const downloadBlob = useCallback((blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  }, []);

  const getActiveFilterName = useCallback(() => {
    return FILTER_PRESETS.find((f) => f.id === stateRef.current.filterId)?.name || 'Original';
  }, []);

  const handleCapturePhoto = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || canvas.width === 0) return;

    setFlashActive(true);
    window.setTimeout(() => setFlashActive(false), 180);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png', 0.96));
    if (!blob) return;

    // Generate compact gallery thumbnail
    const thumb = document.createElement('canvas');
    const ratio = canvas.height / canvas.width;
    thumb.width = 320;
    thumb.height = Math.round(320 * ratio);
    thumb.getContext('2d')!.drawImage(canvas, 0, 0, thumb.width, thumb.height);
    const thumbnailDataUrl = thumb.toDataURL('image/jpeg', 0.8);

    const filterName = getActiveFilterName();
    const item: GalleryItem = {
      id: `photo-${Date.now()}`,
      kind: 'photo',
      name: `Lumina-${filterName.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}.png`,
      mimeType: 'image/png',
      blob,
      thumbnailDataUrl,
      createdAt: Date.now(),
      width: canvas.width,
      height: canvas.height,
      filterName,
    };

    try {
      await saveGalleryItem(item);
      setGalleryItems((prev) => [item, ...prev]);
    } catch {
      // Proceed with direct download even if storage is unavailable
    }

    downloadBlob(blob, item.name);
    showToast('Photo captured & saved to gallery');
  }, [getActiveFilterName, downloadBlob, showToast]);

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsRecording(false);
  }, []);

  const toggleRecording = useCallback(() => {
    if (isRecording) {
      stopRecording();
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || canvas.width === 0) return;

    const canvasStream = canvas.captureStream(30);
    // Attach microphone audio from active camera stream if present
    if (sourceKind === 'camera' && mediaStreamRef.current) {
      mediaStreamRef.current.getAudioTracks().forEach((track) => canvasStream.addTrack(track));
    }

    const mimeCandidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
      'video/mp4',
    ];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';

    try {
      const recorder = new MediaRecorder(canvasStream, { mimeType });
      recordChunksRef.current = [];
      recordStartRef.current = Date.now();
      setRecordSeconds(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const blob = new Blob(recordChunksRef.current, { type: mimeType });
        const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
        const durationSec = (Date.now() - recordStartRef.current) / 1000;
        const filterName = getActiveFilterName();

        const thumb = document.createElement('canvas');
        const ratio = canvas.height / canvas.width;
        thumb.width = 320;
        thumb.height = Math.round(320 * ratio);
        thumb.getContext('2d')!.drawImage(canvas, 0, 0, thumb.width, thumb.height);

        const item: GalleryItem = {
          id: `video-${Date.now()}`,
          kind: 'video',
          name: `Lumina-${filterName.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}.${ext}`,
          mimeType,
          blob,
          thumbnailDataUrl: thumb.toDataURL('image/jpeg', 0.8),
          createdAt: Date.now(),
          width: canvas.width,
          height: canvas.height,
          durationSec,
          filterName,
        };

        try {
          await saveGalleryItem(item);
          setGalleryItems((prev) => [item, ...prev]);
        } catch {
          // ignore
        }

        downloadBlob(blob, item.name);
        showToast('Video saved to gallery & downloaded');
      };

      recorderRef.current = recorder;
      recorder.start(200);
      setIsRecording(true);
      showToast('Recording started');
    } catch {
      showToast('Video recording is not supported in this browser.');
    }
  }, [isRecording, stopRecording, sourceKind, getActiveFilterName, downloadBlob, showToast]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // Canvas pointer interactions (Before/After split wipe + sticker dragging)
  const getCanvasNormalizedPoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasNormalizedPoint(e.clientX, e.clientY);
    if (!pt) return;

    if (compareEnabled && Math.abs(pt.x - compareSplit) < 0.05) {
      draggingSplitRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    // Hit-test freeform stickers (reverse order for top layer)
    const stickers = stateRef.current.stickers;
    for (let i = stickers.length - 1; i >= 0; i--) {
      const s = stickers[i];
      if (Math.hypot(pt.x - s.x, pt.y - s.y) < 0.1 * s.scale) {
        draggingStickerIdRef.current = s.id;
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
    }

    if (compareEnabled) {
      draggingSplitRef.current = true;
      setCompareSplit(pt.x);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasNormalizedPoint(e.clientX, e.clientY);
    if (!pt) return;

    if (draggingSplitRef.current) {
      setCompareSplit(pt.x);
      return;
    }

    if (draggingStickerIdRef.current) {
      const id = draggingStickerIdRef.current;
      updateStudioState(
        (prev) => ({
          ...prev,
          stickers: prev.stickers.map((s) => (s.id === id ? { ...s, x: pt.x, y: pt.y } : s)),
        }),
        false
      );
    }
  };

  const handleCanvasPointerUp = () => {
    if (draggingStickerIdRef.current) {
      commitHistory();
    }
    draggingSplitRef.current = false;
    draggingStickerIdRef.current = null;
  };

  // Capture compact frame for Gemini Vision
  const captureFrameDataUrl = (): string | undefined => {
    const canvas = canvasRef.current;
    if (!canvas || canvas.width === 0) return undefined;
    const tmp = document.createElement('canvas');
    const maxW = 640;
    const scale = Math.min(1, maxW / canvas.width);
    tmp.width = Math.round(canvas.width * scale);
    tmp.height = Math.round(canvas.height * scale);
    const ctx = tmp.getContext('2d')!;
    if (sourceKind === 'camera' || sourceKind === 'video') {
      if (videoRef.current) ctx.drawImage(videoRef.current, 0, 0, tmp.width, tmp.height);
    } else if (imageRef.current) {
      ctx.drawImage(imageRef.current, 0, 0, tmp.width, tmp.height);
    } else {
      ctx.drawImage(canvas, 0, 0, tmp.width, tmp.height);
    }
    return tmp.toDataURL('image/jpeg', 0.8);
  };

  const applyAiRecipe = useCallback(
    (recipe: AIStyleRecipe) => {
      updateStudioState(
        (prev) => ({
          ...prev,
          filterId: FILTER_PRESETS.some((f) => f.id === recipe.filterId) ? recipe.filterId : 'none',
          filterIntensity: Math.max(0, Math.min(100, recipe.filterIntensity)),
          customGrade: { ...prev.customGrade, ...recipe.customGrade },
          beauty: { ...prev.beauty, ...recipe.beauty },
          makeup: { ...prev.makeup, ...recipe.makeup },
          backgroundId: recipe.backgroundId || 'none',
          backgroundBlur: Math.max(0, Math.min(100, recipe.backgroundBlur ?? 55)),
          particleId: recipe.particleId || 'none',
          arPropId: recipe.arPropId || 'none',
        }),
        true
      );
      showToast(`Applied "${recipe.lookName}"`);
    },
    [updateStudioState, showToast]
  );

  const handleRunAiStyle = useCallback(
    async (mode: 'analyze' | 'prompt', prompt: string): Promise<AIStyleRecipe | null> => {
      setAiLoading(true);
      setAiError(null);
      try {
        const imageDataUrl = captureFrameDataUrl();
        const res = await fetch('/api/ai/style-advisor', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode, prompt, imageDataUrl }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Could not generate AI look.');
        }
        const recipe = data.recipe as AIStyleRecipe;
        setLastAiRecipe(recipe);
        applyAiRecipe(recipe);
        return recipe;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to reach AI stylist.';
        setAiError(msg);
        return null;
      } finally {
        setAiLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [applyAiRecipe, sourceKind]
  );

  const handleSaveAiRecipe = useCallback(
    (recipe: AIStyleRecipe) => {
      const preset: SavedPreset = {
        id: `ai-${Date.now()}`,
        name: recipe.lookName,
        reasoning: recipe.reasoning,
        createdAt: Date.now(),
        statePatch: {
          filterId: recipe.filterId,
          filterIntensity: recipe.filterIntensity,
          customGrade: recipe.customGrade,
          beauty: { ...DEFAULT_STUDIO_STATE.beauty, ...recipe.beauty },
          makeup: { ...DEFAULT_STUDIO_STATE.makeup, ...recipe.makeup },
          backgroundId: recipe.backgroundId,
          backgroundBlur: recipe.backgroundBlur,
          particleId: recipe.particleId,
          arPropId: recipe.arPropId,
        },
      };
      const updated = [preset, ...savedPresets];
      setSavedPresets(updated);
      persistSavedPresets(updated);
      showToast(`Saved "${recipe.lookName}"`);
    },
    [savedPresets, showToast]
  );

  const handleApplySavedPreset = useCallback(
    (preset: SavedPreset) => {
      updateStudioState(
        (prev) => ({
          ...prev,
          ...preset.statePatch,
          customGrade: preset.statePatch.customGrade ?? prev.customGrade,
          beauty: preset.statePatch.beauty ?? prev.beauty,
          makeup: preset.statePatch.makeup ?? prev.makeup,
        }),
        true
      );
      showToast(`Applied "${preset.name}"`);
    },
    [updateStudioState, showToast]
  );

  const handleDeleteSavedPreset = useCallback(
    (id: string) => {
      const next = savedPresets.filter((p) => p.id !== id);
      setSavedPresets(next);
      persistSavedPresets(next);
    },
    [savedPresets]
  );

  const handleDeleteGalleryItem = useCallback(
    async (id: string) => {
      try {
        await deleteGalleryItem(id);
        setGalleryItems((prev) => prev.filter((item) => item.id !== id));
        showToast('Item removed from gallery');
      } catch {
        showToast('Could not remove item');
      }
    },
    [showToast]
  );

  const handleOpenCaptureInStudio = useCallback(
    (item: GalleryItem) => {
      const file = new File([item.blob], item.name, { type: item.mimeType });
      loadDeviceFile(file);
    },
    [loadDeviceFile]
  );

  const handleTogglePlayVideo = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
      setIsVideoPlaying(true);
    } else {
      v.pause();
      setIsVideoPlaying(false);
    }
  };

  return (
    <div className="h-[100dvh] w-full flex flex-col bg-[#0B0C0E] text-[#F5F6F8] overflow-hidden">
      <TopBar
        activeView={activeView}
        onChangeView={(v) => setActiveView(v)}
        onExport={handleCapturePhoto}
        galleryCount={galleryItems.length}
      />

      {/* Hidden shared upload input */}
      <input
        ref={fileUploadRef}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) loadDeviceFile(f);
          e.target.value = '';
        }}
      />

      {activeView === 'gallery' && (
        <GalleryView
          items={galleryItems}
          onDeleteItem={handleDeleteGalleryItem}
          onOpenCaptureInStudio={handleOpenCaptureInStudio}
          onOpenDeviceFile={loadDeviceFile}
          onDownloadItem={(item) => downloadBlob(item.blob, item.name)}
          onSwitchToCamera={() => setActiveView('studio')}
        />
      )}

      {activeView === 'ai' && (
        <AILookView
          onRunAiStyle={handleRunAiStyle}
          aiLoading={aiLoading}
          aiError={aiError}
          lastAiRecipe={lastAiRecipe}
          onApplyAndOpenStudio={(r) => {
            applyAiRecipe(r);
            setActiveView('studio');
          }}
          onSaveAiRecipe={handleSaveAiRecipe}
          savedPresets={savedPresets}
          onApplyPresetAndOpen={(p) => {
            handleApplySavedPreset(p);
            setActiveView('studio');
          }}
        />
      )}

      {activeView === 'studio' && (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Main Viewport Stage */}
          <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#08090B] relative">
            {/* Compact Source & Utility Strip */}
            <div className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 py-2.5 border-b border-white/[0.06] bg-[#0B0C0E]/90">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => (sourceKind === 'camera' ? loadSamplePortrait(activeSampleIdx) : startCamera(facingMode))}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer min-h-[36px] ${
                    sourceKind === 'camera'
                      ? 'bg-[#F43F5E] text-white'
                      : 'bg-[#171A20] hover:bg-[#22262F] text-white border border-white/[0.08]'
                  }`}
                >
                  {sourceKind === 'camera' ? <CameraOff className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
                  {sourceKind === 'camera' ? 'Stop Camera' : 'Live Camera'}
                </button>

                <button
                  type="button"
                  onClick={() => fileUploadRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#171A20] hover:bg-[#22262F] text-[#E2E6EC] text-xs font-medium border border-white/[0.08] whitespace-nowrap shrink-0 transition-colors cursor-pointer min-h-[36px]"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload
                </button>

                {SAMPLE_PORTRAITS.map((sp, i) => (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => loadSamplePortrait(i)}
                    className={`hidden sm:inline-flex items-center px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer min-h-[36px] ${
                      sourceKind === 'sample' && activeSampleIdx === i
                        ? 'bg-white/12 text-white'
                        : 'text-[#8C94A2] hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {sourceKind === 'camera' && (
                  <button
                    type="button"
                    onClick={() => startCamera(facingMode === 'user' ? 'environment' : 'user')}
                    className="p-2 rounded-lg text-[#CBD2DC] hover:text-white hover:bg-white/10 transition-colors cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
                    title="Switch camera"
                    aria-label="Switch camera"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => updateStudioState((p) => ({ ...p, mirror: !p.mirror }), true)}
                  className={`p-2 rounded-lg transition-colors cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center ${
                    studioState.mirror ? 'text-[#F43F5E] bg-rose-500/10' : 'text-[#98A0AD] hover:text-white hover:bg-white/10'
                  }`}
                  title="Mirror horizontally"
                  aria-label="Mirror horizontally"
                >
                  <FlipHorizontal2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => updateStudioState((p) => ({ ...p, showMeshOverlay: !p.showMeshOverlay }), false)}
                  className={`p-2 rounded-lg transition-colors cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center ${
                    studioState.showMeshOverlay ? 'text-[#F43F5E] bg-rose-500/10' : 'text-[#98A0AD] hover:text-white hover:bg-white/10'
                  }`}
                  title="Show AI face tracking mesh"
                  aria-label="Show AI face tracking mesh"
                >
                  <ScanFace className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCompareEnabled((v) => !v)}
                  className={`p-2 rounded-lg transition-colors cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center ${
                    compareEnabled ? 'text-[#F43F5E] bg-rose-500/10' : 'text-[#98A0AD] hover:text-white hover:bg-white/10'
                  }`}
                  title="Before / After compare"
                  aria-label="Before / After compare"
                >
                  <Columns2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Live Canvas Viewport */}
            <div
              ref={stageRef}
              className="flex-1 min-h-0 relative flex items-center justify-center p-2 sm:p-5 overflow-hidden select-none"
            >
              <div className="relative max-w-full max-h-full flex items-center justify-center">
                <canvas
                  ref={canvasRef}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  onPointerCancel={handleCanvasPointerUp}
                  className="max-w-full max-h-[calc(100dvh-230px)] lg:max-h-[calc(100dvh-190px)] w-auto h-auto rounded-2xl shadow-2xl shadow-black/70 border border-white/[0.08] touch-none cursor-crosshair bg-[#111317]"
                />

                {/* Shutter flash overlay */}
                {flashActive && (
                  <div className="pointer-events-none absolute inset-0 rounded-2xl bg-white/80 transition-opacity duration-150" />
                )}

                {/* Before / After visual divider handle */}
                {compareEnabled && (
                  <div
                    className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-white/90 shadow"
                    style={{ left: `${compareSplit * 100}%` }}
                  >
                    <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 px-2 py-1 rounded-md bg-black/80 text-[10px] font-medium text-white whitespace-nowrap border border-white/20">
                      Before | After
                    </div>
                  </div>
                )}

                {/* Active recording indicator (real live recording timer) */}
                {isRecording && (
                  <div className="absolute top-3 left-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-black/80 border border-rose-500/40 text-white text-xs font-mono tabular-nums">
                    <span className="w-2 h-2 rounded-full bg-[#F43F5E]" />
                    REC {formatTimer(recordSeconds)}
                  </div>
                )}

                {/* Subtle face detection status hint */}
                {!isRecording && trackerStatus === 'ready' && !faceDetected && (
                  <div className="pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded-md bg-black/65 text-[11px] text-white/80">
                    Center a face for makeup & AR tracking
                  </div>
                )}
              </div>

              {cameraError && (
                <div className="absolute top-4 left-1/2 -translate-x-1/2 max-w-md px-4 py-2 rounded-xl bg-rose-950/90 border border-rose-500/30 text-xs text-rose-100 text-center">
                  {cameraError}
                </div>
              )}

              {toastMessage && (
                <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 px-4 py-2 rounded-lg bg-[#16191F]/95 border border-white/[0.12] text-xs font-medium text-white shadow-xl whitespace-nowrap">
                  {toastMessage}
                </div>
              )}
            </div>

            {/* Uploaded Video Playback Bar */}
            {sourceKind === 'video' && (
              <div className="shrink-0 px-4 py-2 border-t border-white/[0.06] bg-[#0F1115] flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleTogglePlayVideo}
                  className="p-2 rounded-lg bg-[#1B1E24] text-white hover:bg-[#252A33] cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
                  aria-label={isVideoPlaying ? 'Pause video' : 'Play video'}
                >
                  {isVideoPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.002}
                  value={videoProgress}
                  onChange={(e) => {
                    const p = Number(e.target.value);
                    setVideoProgress(p);
                    if (videoRef.current && videoDuration > 0) {
                      videoRef.current.currentTime = p * videoDuration;
                    }
                  }}
                  className="studio-slider flex-1"
                  aria-label="Seek video"
                />
                <span className="font-mono text-[11px] text-[#98A0AD] tabular-nums shrink-0">
                  {formatTimer(videoProgress * videoDuration)} / {formatTimer(videoDuration)}
                </span>
                <button
                  type="button"
                  onClick={() => setIsVideoMuted((m) => !m)}
                  className="p-2 rounded-lg text-[#CBD2DC] hover:text-white cursor-pointer"
                  aria-label={isVideoMuted ? 'Unmute' : 'Mute'}
                >
                  {isVideoMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              </div>
            )}

            {/* Bottom Capture / Edit Action Dock */}
            <div className="shrink-0 border-t border-white/[0.08] bg-[#0B0C0E] px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2 pb-safe">
              {/* Undo / Redo / Reset */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!canUndo}
                  onClick={handleUndo}
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium text-[#CBD2DC] hover:text-white hover:bg-white/[0.07] disabled:opacity-35 transition-colors cursor-pointer min-h-[42px]"
                  title="Undo (Ctrl+Z)"
                >
                  <Undo2 className="w-4 h-4" />
                  <span className="hidden sm:inline">Undo</span>
                </button>
                <button
                  type="button"
                  disabled={!canRedo}
                  onClick={handleRedo}
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium text-[#CBD2DC] hover:text-white hover:bg-white/[0.07] disabled:opacity-35 transition-colors cursor-pointer min-h-[42px]"
                  title="Redo (Ctrl+Shift+Z)"
                >
                  <Redo2 className="w-4 h-4" />
                  <span className="hidden sm:inline">Redo</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetEdits}
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium text-[#98A0AD] hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer min-h-[42px]"
                  title="Reset edits"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span className="hidden sm:inline">Reset</span>
                </button>
              </div>

              {/* Primary Shutter & Video Record Controls */}
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleCapturePhoto}
                  className="w-12 h-12 rounded-full bg-white hover:bg-zinc-200 active:scale-95 text-[#0B0C0E] flex items-center justify-center shadow-lg transition-all cursor-pointer"
                  title="Capture photo"
                  aria-label="Capture photo"
                >
                  <Camera className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={toggleRecording}
                  className={`inline-flex items-center gap-2 px-4 h-12 rounded-full font-medium text-xs sm:text-sm transition-all active:scale-95 cursor-pointer whitespace-nowrap ${
                    isRecording
                      ? 'bg-[#F43F5E] text-white'
                      : 'bg-[#1B1E24] hover:bg-[#252932] text-white border border-white/[0.12]'
                  }`}
                >
                  {isRecording ? <Square className="w-3.5 h-3.5 fill-current" /> : <Video className="w-4 h-4 text-[#F43F5E]" />}
                  <span>{isRecording ? 'Stop' : 'Record'}</span>
                </button>
              </div>

              {/* Mobile Controls Toggle / Desktop Active Filter Readout */}
              <div className="flex items-center justify-end min-w-[44px] lg:min-w-[140px]">
                <button
                  type="button"
                  onClick={() => setMobileSheetOpen((v) => !v)}
                  className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#171A20] border border-white/[0.1] text-xs font-medium text-white cursor-pointer min-h-[42px]"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Tools</span>
                  {mobileSheetOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                </button>
                <div className="hidden lg:block text-right text-xs text-[#98A0AD] truncate max-w-[160px]">
                  {FILTER_PRESETS.find((f) => f.id === studioState.filterId)?.name ?? 'Original'} ·{' '}
                  <span className="font-mono tabular-nums">{Math.round(studioState.filterIntensity)}%</span>
                </div>
              </div>
            </div>
          </main>

          {/* Desktop Inspector Sidebar */}
          <div className="hidden lg:flex h-full min-h-0">
            <InspectorPanel
              activeTab={inspectorTab}
              onChangeTab={setInspectorTab}
              state={studioState}
              onUpdateState={updateStudioState}
              onCommitHistory={commitHistory}
              savedPresets={savedPresets}
              onApplyPreset={handleApplySavedPreset}
              onDeletePreset={handleDeleteSavedPreset}
              onRunAiStyle={handleRunAiStyle}
              aiLoading={aiLoading}
              aiError={aiError}
              lastAiRecipe={lastAiRecipe}
              onSaveAiRecipe={handleSaveAiRecipe}
              onApplyAiRecipe={applyAiRecipe}
            />
          </div>

          {/* Mobile Expandable Bottom Sheet */}
          {mobileSheetOpen && (
            <div className="lg:hidden fixed inset-x-0 bottom-0 z-40 h-[56dvh] bg-[#111317] rounded-t-3xl border-t border-white/[0.12] shadow-2xl flex flex-col overflow-hidden">
              <div className="shrink-0 flex items-center justify-between px-4 py-2 border-b border-white/[0.06]">
                <div className="w-10 h-1 rounded-full bg-white/20 mx-auto" />
                <button
                  type="button"
                  onClick={() => setMobileSheetOpen(false)}
                  className="text-xs font-medium text-[#CBD2DC] px-2 py-1 cursor-pointer"
                >
                  Done
                </button>
              </div>
              <div className="flex-1 min-h-0">
                <InspectorPanel
                  activeTab={inspectorTab}
                  onChangeTab={setInspectorTab}
                  state={studioState}
                  onUpdateState={updateStudioState}
                  onCommitHistory={commitHistory}
                  savedPresets={savedPresets}
                  onApplyPreset={handleApplySavedPreset}
                  onDeletePreset={handleDeleteSavedPreset}
                  onRunAiStyle={handleRunAiStyle}
                  aiLoading={aiLoading}
                  aiError={aiError}
                  lastAiRecipe={lastAiRecipe}
                  onSaveAiRecipe={handleSaveAiRecipe}
                  onApplyAiRecipe={applyAiRecipe}
                  compactMobile
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
