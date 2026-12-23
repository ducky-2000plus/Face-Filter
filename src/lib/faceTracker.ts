import {
  FaceLandmarker,
  FilesetResolver,
  ImageSegmenter,
} from '@mediapipe/tasks-vision';
import type { FaceDetectionResult, NormalizedPoint } from '../types/studio';

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const SEG_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

export type TrackerStatus = 'idle' | 'loading' | 'ready' | 'error';

class FaceStudioTracker {
  private visionPromise: ReturnType<typeof FilesetResolver.forVisionTasks> | null = null;
  private faceVideo: FaceLandmarker | null = null;
  private faceImage: FaceLandmarker | null = null;
  private segVideo: ImageSegmenter | null = null;
  private segImage: ImageSegmenter | null = null;

  private faceVideoPromise: Promise<FaceLandmarker | null> | null = null;
  private faceImagePromise: Promise<FaceLandmarker | null> | null = null;
  private segVideoPromise: Promise<ImageSegmenter | null> | null = null;
  private segImagePromise: Promise<ImageSegmenter | null> | null = null;

  private smoothedLandmarks: NormalizedPoint[] | null = null;
  private lastVideoTimestamp = -1;
  private lastSegTimestamp = -1;
  private status: TrackerStatus = 'idle';
  private listeners = new Set<(s: TrackerStatus) => void>();

  // Reusable segmentation mask canvas
  private maskCanvas: HTMLCanvasElement | null = null;

  onStatusChange(cb: (s: TrackerStatus) => void): () => void {
    this.listeners.add(cb);
    cb(this.status);
    return () => this.listeners.delete(cb);
  }

  private setStatus(next: TrackerStatus) {
    if (this.status === next) return;
    this.status = next;
    this.listeners.forEach((fn) => fn(next));
  }

  private getVision() {
    if (!this.visionPromise) {
      this.visionPromise = FilesetResolver.forVisionTasks(WASM_CDN).catch((err) => {
        this.visionPromise = null;
        throw err;
      });
    }
    return this.visionPromise;
  }

  private async createFaceLandmarker(runningMode: 'VIDEO' | 'IMAGE'): Promise<FaceLandmarker | null> {
    this.setStatus('loading');
    try {
      const vision = await this.getVision();
      const make = async (delegate: 'GPU' | 'CPU') =>
        FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate },
          runningMode,
          numFaces: 2,
          outputFaceBlendshapes: true,
          minFaceDetectionConfidence: 0.45,
          minFacePresenceConfidence: 0.45,
          minTrackingConfidence: 0.45,
        });

      let detector: FaceLandmarker;
      try {
        detector = await make('GPU');
      } catch {
        detector = await make('CPU');
      }
      this.setStatus('ready');
      return detector;
    } catch (err) {
      console.warn('FaceLandmarker unavailable:', err);
      this.setStatus('error');
      return null;
    }
  }

  private async createSegmenter(runningMode: 'VIDEO' | 'IMAGE'): Promise<ImageSegmenter | null> {
    try {
      const vision = await this.getVision();
      const make = async (delegate: 'GPU' | 'CPU') =>
        ImageSegmenter.createFromOptions(vision, {
          baseOptions: { modelAssetPath: SEG_MODEL_URL, delegate },
          runningMode,
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        });
      try {
        return await make('GPU');
      } catch {
        return await make('CPU');
      }
    } catch (err) {
      console.warn('ImageSegmenter unavailable:', err);
      return null;
    }
  }

  ensureFaceVideo(): Promise<FaceLandmarker | null> {
    if (!this.faceVideoPromise) {
      this.faceVideoPromise = this.createFaceLandmarker('VIDEO').then((d) => {
        this.faceVideo = d;
        return d;
      });
    }
    return this.faceVideoPromise;
  }

  ensureFaceImage(): Promise<FaceLandmarker | null> {
    if (!this.faceImagePromise) {
      this.faceImagePromise = this.createFaceLandmarker('IMAGE').then((d) => {
        this.faceImage = d;
        return d;
      });
    }
    return this.faceImagePromise;
  }

  ensureSegVideo(): Promise<ImageSegmenter | null> {
    if (!this.segVideoPromise) {
      this.segVideoPromise = this.createSegmenter('VIDEO').then((d) => {
        this.segVideo = d;
        return d;
      });
    }
    return this.segVideoPromise;
  }

  ensureSegImage(): Promise<ImageSegmenter | null> {
    if (!this.segImagePromise) {
      this.segImagePromise = this.createSegmenter('IMAGE').then((d) => {
        this.segImage = d;
        return d;
      });
    }
    return this.segImagePromise;
  }

  resetSmoothing() {
    this.smoothedLandmarks = null;
  }

  private extractBlendshapes(
    blendshapes: Array<{ categories: Array<{ categoryName: string; score: number }> }> | undefined
  ) {
    const map = new Map<string, number>();
    if (blendshapes && blendshapes[0]?.categories) {
      for (const c of blendshapes[0].categories) {
        map.set(c.categoryName, c.score);
      }
    }
    const smile = Math.min(1, ((map.get('mouthSmileLeft') ?? 0) + (map.get('mouthSmileRight') ?? 0)) * 0.65);
    const mouthOpen = Math.min(1, map.get('jawOpen') ?? 0);
    const leftBlink = map.get('eyeBlinkLeft') ?? 0;
    const rightBlink = map.get('eyeBlinkRight') ?? 0;
    const browRaise = map.get('browInnerUp') ?? 0;
    return { smile, mouthOpen, leftBlink, rightBlink, browRaise };
  }

  private smooth(raw: NormalizedPoint[], alpha = 0.48): NormalizedPoint[] {
    if (!this.smoothedLandmarks || this.smoothedLandmarks.length !== raw.length) {
      this.smoothedLandmarks = raw.map((p) => ({ x: p.x, y: p.y, z: p.z }));
      return this.smoothedLandmarks;
    }
    const out = this.smoothedLandmarks;
    for (let i = 0; i < raw.length; i++) {
      out[i].x += (raw[i].x - out[i].x) * alpha;
      out[i].y += (raw[i].y - out[i].y) * alpha;
      out[i].z += (raw[i].z - out[i].z) * alpha;
    }
    return out;
  }

  detectOnImage(img: HTMLImageElement): FaceDetectionResult | null {
    if (!this.faceImage) return null;
    try {
      const res = this.faceImage.detect(img);
      if (!res.faceLandmarks || res.faceLandmarks.length === 0) return null;
      const lm = res.faceLandmarks[0].map((p) => ({ x: p.x, y: p.y, z: p.z }));
      return {
        landmarks: lm,
        ...this.extractBlendshapes(res.faceBlendshapes),
      };
    } catch {
      return null;
    }
  }

  detectOnVideo(video: HTMLVideoElement, timestampMs: number): FaceDetectionResult | null {
    if (!this.faceVideo || video.readyState < 2) return null;
    const ts = timestampMs <= this.lastVideoTimestamp ? this.lastVideoTimestamp + 1 : timestampMs;
    this.lastVideoTimestamp = ts;
    try {
      const res = this.faceVideo.detectForVideo(video, ts);
      if (!res.faceLandmarks || res.faceLandmarks.length === 0) {
        this.smoothedLandmarks = null;
        return null;
      }
      const lm = this.smooth(res.faceLandmarks[0]);
      return {
        landmarks: lm,
        ...this.extractBlendshapes(res.faceBlendshapes),
      };
    } catch {
      return null;
    }
  }

  private writeMaskCanvas(maskData: Float32Array, w: number, h: number): HTMLCanvasElement {
    if (!this.maskCanvas) {
      this.maskCanvas = document.createElement('canvas');
    }
    const c = this.maskCanvas;
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const ctx = c.getContext('2d')!;
    const imgData = ctx.createImageData(w, h);
    const data = imgData.data;
    for (let i = 0; i < w * h; i++) {
      // Smooth contrast S-curve for cleaner hair/shoulder edges
      const v = maskData[i];
      const clamped = Math.max(0, Math.min(1, (v - 0.18) / 0.62));
      const smooth = clamped * clamped * (3 - 2 * clamped);
      const a = Math.round(smooth * 255);
      const idx = i * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = a;
    }
    ctx.putImageData(imgData, 0, 0);
    return c;
  }

  segmentImage(img: HTMLImageElement): HTMLCanvasElement | null {
    if (!this.segImage) return null;
    try {
      const res = this.segImage.segment(img);
      const cm = res.confidenceMasks?.[0];
      if (!cm) return null;
      const w = cm.width;
      const h = cm.height;
      const arr = cm.getAsFloat32Array();
      const copy = new Float32Array(arr);
      cm.close();
      return this.writeMaskCanvas(copy, w, h);
    } catch {
      return null;
    }
  }

  segmentVideo(video: HTMLVideoElement, timestampMs: number): HTMLCanvasElement | null {
    if (!this.segVideo || video.readyState < 2) return null;
    const ts = timestampMs <= this.lastSegTimestamp ? this.lastSegTimestamp + 1 : timestampMs;
    this.lastSegTimestamp = ts;
    try {
      const res = this.segVideo.segmentForVideo(video, ts);
      const cm = res.confidenceMasks?.[0];
      if (!cm) return null;
      const w = cm.width;
      const h = cm.height;
      const arr = cm.getAsFloat32Array();
      const copy = new Float32Array(arr);
      cm.close();
      return this.writeMaskCanvas(copy, w, h);
    } catch {
      return null;
    }
  }
}

export const faceTracker = new FaceStudioTracker();
