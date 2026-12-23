import { BACKGROUND_PRESETS, FILTER_PRESETS } from '../data/presets';
import type {
  ArPropId,
  FaceDetectionResult,
  FilterPreset,
  NormalizedPoint,
  ParticleId,
  StickerItem,
  StudioState,
} from '../types/studio';

// MediaPipe FaceMesh landmark indices
const FACE_OVAL = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288,
  397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
  172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
];

const LIPS_OUTER = [
  61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291,
  409, 270, 269, 267, 0, 37, 39, 40, 185,
];

const LIPS_INNER = [
  78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308,
  415, 310, 311, 312, 13, 82, 81, 80, 191,
];

const LEFT_EYE = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7];
const RIGHT_EYE = [362, 398, 384, 385, 386, 387, 388, 466, 263, 249, 390, 373, 374, 380, 381, 382];
const LEFT_BROW = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46];
const RIGHT_BROW = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276];
const LEFT_UPPER_LID = [33, 246, 161, 160, 159, 158, 157, 173, 133];
const RIGHT_UPPER_LID = [362, 398, 384, 385, 386, 387, 388, 466, 263];

const LEFT_SHADOW_POLY = [226, 113, 225, 224, 223, 222, 221, 189, 244, 243, 173, 157, 158, 159, 160, 161, 246, 33];
const RIGHT_SHADOW_POLY = [446, 342, 445, 444, 443, 442, 441, 413, 464, 463, 398, 384, 385, 386, 387, 388, 466, 263];

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  alpha: number;
  hue: number;
  rot: number;
  vrot: number;
}

class StudioRenderer {
  private workCanvas = document.createElement('canvas');
  private effectCanvas = document.createElement('canvas');
  private bgCanvas = document.createElement('canvas');
  private grainCanvas = document.createElement('canvas');
  private warpCanvas = document.createElement('canvas');
  private particles: Particle[] = [];
  private activeParticleType: ParticleId = 'none';
  private bgImageCache = new Map<string, HTMLImageElement>();
  private lastGrainTime = 0;

  constructor() {
    this.grainCanvas.width = 180;
    this.grainCanvas.height = 180;
    this.regenerateGrain();
  }

  private regenerateGrain() {
    const ctx = this.grainCanvas.getContext('2d')!;
    const img = ctx.createImageData(180, 180);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.floor(Math.random() * 255);
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 36;
    }
    ctx.putImageData(img, 0, 0);
  }

  private getBgImage(url: string): HTMLImageElement | null {
    const cached = this.bgImageCache.get(url);
    if (cached) return cached.complete && cached.naturalWidth > 0 ? cached : null;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    this.bgImageCache.set(url, img);
    return null;
  }

  private ensureParticles(kind: ParticleId, count: number) {
    if (this.activeParticleType === kind && this.particles.length >= count) return;
    this.activeParticleType = kind;
    this.particles = Array.from({ length: Math.max(count, 45) }, () => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.04,
      vy:
        kind === 'fireflies' || kind === 'hearts'
          ? -0.04 - Math.random() * 0.06
          : kind === 'snow' || kind === 'petals'
          ? 0.03 + Math.random() * 0.06
          : (Math.random() - 0.5) * 0.02,
      size: 0.4 + Math.random() * 1.1,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.35 + Math.random() * 0.65,
      hue: Math.random() * 360,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 1.4,
    }));
  }

  private pt(lm: NormalizedPoint[], idx: number, w: number, h: number, mirror: boolean) {
    const p = lm[idx];
    return { x: (mirror ? 1 - p.x : p.x) * w, y: p.y * h };
  }

  private tracePath(
    ctx: CanvasRenderingContext2D,
    lm: NormalizedPoint[],
    indices: number[],
    w: number,
    h: number,
    mirror: boolean,
    close = true
  ) {
    ctx.beginPath();
    for (let i = 0; i < indices.length; i++) {
      const p = this.pt(lm, indices[i], w, h, mirror);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    if (close) ctx.closePath();
  }

  private getFaceMetrics(lm: NormalizedPoint[], w: number, h: number, mirror: boolean) {
    const leftEye = this.pt(lm, 33, w, h, mirror);
    const rightEye = this.pt(lm, 263, w, h, mirror);
    const leftEyeInner = this.pt(lm, 133, w, h, mirror);
    const rightEyeInner = this.pt(lm, 362, w, h, mirror);
    const leftIris = lm.length > 473 ? this.pt(lm, 468, w, h, mirror) : {
      x: (leftEye.x + leftEyeInner.x) / 2,
      y: (leftEye.y + leftEyeInner.y) / 2,
    };
    const rightIris = lm.length > 473 ? this.pt(lm, 473, w, h, mirror) : {
      x: (rightEye.x + rightEyeInner.x) / 2,
      y: (rightEye.y + rightEyeInner.y) / 2,
    };
    const nose = this.pt(lm, 1, w, h, mirror);
    const noseBridge = this.pt(lm, 6, w, h, mirror);
    const forehead = this.pt(lm, 10, w, h, mirror);
    const chin = this.pt(lm, 152, w, h, mirror);
    const leftCheek = this.pt(lm, 234, w, h, mirror);
    const rightCheek = this.pt(lm, 454, w, h, mirror);
    const upperLip = this.pt(lm, 13, w, h, mirror);
    const lowerLip = this.pt(lm, 14, w, h, mirror);
    const mouthCenter = { x: (upperLip.x + lowerLip.x) / 2, y: (upperLip.y + lowerLip.y) / 2 };

    // Left-right ordering on canvas
    const eyeA = leftEye.x < rightEye.x ? leftEye : rightEye;
    const eyeB = leftEye.x < rightEye.x ? rightEye : leftEye;
    const angle = Math.atan2(eyeB.y - eyeA.y, eyeB.x - eyeA.x);
    const eyeCenter = { x: (leftIris.x + rightIris.x) / 2, y: (leftIris.y + rightIris.y) / 2 };
    const eyeDist = Math.hypot(eyeB.x - eyeA.x, eyeB.y - eyeA.y);
    const faceWidth = Math.hypot(rightCheek.x - leftCheek.x, rightCheek.y - leftCheek.y);
    const faceHeight = Math.hypot(chin.x - forehead.x, chin.y - forehead.y);

    return {
      leftEye,
      rightEye,
      leftIris,
      rightIris,
      eyeCenter,
      eyeDist,
      nose,
      noseBridge,
      forehead,
      chin,
      mouthCenter,
      leftCheek,
      rightCheek,
      faceWidth,
      faceHeight,
      angle,
    };
  }

  private drawSourceCover(
    ctx: CanvasRenderingContext2D,
    src: HTMLImageElement | HTMLVideoElement,
    w: number,
    h: number,
    mirror: boolean
  ) {
    ctx.save();
    if (mirror) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(src, 0, 0, w, h);
    ctx.restore();
  }

  private drawCoverImage(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    w: number,
    h: number
  ) {
    const ir = img.naturalWidth / img.naturalHeight;
    const cr = w / h;
    let dw = w;
    let dh = h;
    let dx = 0;
    let dy = 0;
    if (ir > cr) {
      dh = h;
      dw = h * ir;
      dx = (w - dw) / 2;
    } else {
      dw = w;
      dh = w / ir;
      dy = (h - dh) / 2;
    }
    ctx.drawImage(img, dx, dy, dw, dh);
  }

  private applyCompositeBackground(
    outCtx: CanvasRenderingContext2D,
    src: HTMLImageElement | HTMLVideoElement,
    segMask: HTMLCanvasElement | null,
    state: StudioState,
    w: number,
    h: number
  ) {
    const isCustomBg = state.backgroundId === 'custom' && Boolean(state.customBackgroundUrl);
    const preset = BACKGROUND_PRESETS.find((b) => b.id === state.backgroundId);
    if ((!isCustomBg && (!preset || preset.kind === 'none')) || !segMask) {
      this.drawSourceCover(outCtx, src, w, h, state.mirror);
      return;
    }

    // 1. Render chosen background onto outCtx
    outCtx.save();
    if (isCustomBg && state.customBackgroundUrl) {
      const bgImg = this.getBgImage(state.customBackgroundUrl);
      if (bgImg) {
        if (state.backgroundBlur > 8) {
          outCtx.filter = `blur(${(state.backgroundBlur / 100) * 14}px)`;
        }
        this.drawCoverImage(outCtx, bgImg, w, h);
        outCtx.filter = 'none';
      } else {
        outCtx.fillStyle = '#181b21';
        outCtx.fillRect(0, 0, w, h);
      }
    } else if (preset?.kind === 'blur') {
      const blurPx = 4 + (state.backgroundBlur / 100) * 26;
      outCtx.filter = `blur(${blurPx}px)`;
      this.drawSourceCover(outCtx, src, w, h, state.mirror);
      outCtx.filter = 'none';
    } else if (preset?.kind === 'image' && preset.imageUrl) {
      const bgImg = this.getBgImage(preset.imageUrl);
      if (bgImg) {
        if (state.backgroundBlur > 8) {
          outCtx.filter = `blur(${(state.backgroundBlur / 100) * 14}px)`;
        }
        this.drawCoverImage(outCtx, bgImg, w, h);
        outCtx.filter = 'none';
      } else {
        outCtx.fillStyle = '#181b21';
        outCtx.fillRect(0, 0, w, h);
      }
    } else if (preset?.kind === 'gradient' && preset.colors) {
      const g = outCtx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, preset.colors[0]);
      g.addColorStop(0.55, preset.colors[1]);
      if (preset.colors[2]) g.addColorStop(1, preset.colors[2]);
      outCtx.fillStyle = g;
      outCtx.fillRect(0, 0, w, h);
    } else if (preset?.kind === 'solid') {
      outCtx.fillStyle = preset.solid || '#111317';
      outCtx.fillRect(0, 0, w, h);
    }
    outCtx.restore();

    // 2. Cut out foreground person using segmentation mask on bgCanvas
    const bgc = this.bgCanvas;
    if (bgc.width !== w || bgc.height !== h) {
      bgc.width = w;
      bgc.height = h;
    }
    const bctx = bgc.getContext('2d')!;
    bctx.clearRect(0, 0, w, h);
    bctx.save();
    this.drawSourceCover(bctx, src, w, h, state.mirror);
    bctx.globalCompositeOperation = 'destination-in';
    const feather = (state.backgroundFeather / 100) * 4;
    if (feather > 0.3) bctx.filter = `blur(${feather}px)`;
    if (state.mirror) {
      bctx.translate(w, 0);
      bctx.scale(-1, 1);
    }
    bctx.drawImage(segMask, 0, 0, w, h);
    bctx.restore();

    outCtx.drawImage(bgc, 0, 0);
  }

  private applyBeautyPass(
    ctx: CanvasRenderingContext2D,
    srcCanvas: HTMLCanvasElement,
    face: FaceDetectionResult | null,
    state: StudioState,
    preset: FilterPreset | undefined,
    w: number,
    h: number
  ) {
    const intensity = state.filterIntensity / 100;
    const smooth = Math.min(100, state.beauty.smooth + (preset?.beautyBoost?.smooth ?? 0) * intensity);
    const brighten = Math.min(100, state.beauty.brighten + (preset?.beautyBoost?.brighten ?? 0) * intensity);
    const glow = Math.min(100, state.beauty.glow + (preset?.beautyBoost?.glow ?? 0) * intensity);
    const evenTone = Math.min(100, state.beauty.evenTone + (preset?.beautyBoost?.evenTone ?? 0) * intensity);
    const eyeBrighten = Math.min(100, state.beauty.eyeBrighten + (preset?.beautyBoost?.eyeBrighten ?? 0) * intensity);
    const teethWhiten = Math.min(100, state.beauty.teethWhiten + (preset?.beautyBoost?.teethWhiten ?? 0) * intensity);
    const contour = Math.min(100, state.beauty.contour + (preset?.beautyBoost?.contour ?? 0) * intensity);

    if (smooth > 4) {
      ctx.save();
      const blurAmt = Math.max(2, (smooth / 100) * (Math.min(w, h) * 0.012));
      if (face) {
        this.tracePath(ctx, face.landmarks, FACE_OVAL, w, h, state.mirror);
        ctx.clip();
      }
      ctx.globalAlpha = (smooth / 100) * (face ? 0.56 : 0.25);
      ctx.filter = `blur(${blurAmt}px) brightness(${1 + brighten * 0.0012})`;
      ctx.drawImage(srcCanvas, 0, 0);
      ctx.restore();
    }

    if (evenTone > 6 && face) {
      ctx.save();
      this.tracePath(ctx, face.landmarks, FACE_OVAL, w, h, state.mirror);
      ctx.clip();
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle = `rgba(248, 224, 210, ${(evenTone / 100) * 0.34})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    if (glow > 6) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = (glow / 100) * 0.28;
      ctx.filter = `blur(${Math.max(8, Math.min(w, h) * 0.025)}px)`;
      ctx.drawImage(srcCanvas, 0, 0);
      ctx.restore();
    }

    if (brighten > 6 && face) {
      const m = this.getFaceMetrics(face.landmarks, w, h, state.mirror);
      ctx.save();
      const g = ctx.createRadialGradient(
        m.nose.x,
        m.nose.y - m.faceHeight * 0.08,
        m.faceWidth * 0.06,
        m.nose.x,
        m.nose.y,
        m.faceWidth * 0.85
      );
      g.addColorStop(0, `rgba(255, 250, 245, ${(brighten / 100) * 0.24})`);
      g.addColorStop(1, 'rgba(255, 250, 245, 0)');
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    if (contour > 6 && face) {
      const m = this.getFaceMetrics(face.landmarks, w, h, state.mirror);
      ctx.save();
      this.tracePath(ctx, face.landmarks, FACE_OVAL, w, h, state.mirror);
      ctx.clip();
      ctx.globalCompositeOperation = 'multiply';
      const alpha = (contour / 100) * 0.26;
      const drawHollow = (p: { x: number; y: number }) => {
        const g = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, m.faceWidth * 0.28);
        g.addColorStop(0, `rgba(92, 60, 44, ${alpha})`);
        g.addColorStop(1, 'rgba(92, 60, 44, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(p.x - m.faceWidth * 0.3, p.y - m.faceWidth * 0.3, m.faceWidth * 0.6, m.faceWidth * 0.6);
      };
      drawHollow(this.pt(face.landmarks, 123, w, h, state.mirror));
      drawHollow(this.pt(face.landmarks, 352, w, h, state.mirror));
      ctx.restore();
    }

    if (eyeBrighten > 8 && face) {
      const brightenEye = (indices: number[]) => {
        ctx.save();
        this.tracePath(ctx, face.landmarks, indices, w, h, state.mirror);
        ctx.clip();
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = `rgba(240, 248, 255, ${(eyeBrighten / 100) * 0.22})`;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      };
      brightenEye(LEFT_EYE);
      brightenEye(RIGHT_EYE);
    }

    if (teethWhiten > 8 && face && face.mouthOpen > 0.08) {
      ctx.save();
      this.tracePath(ctx, face.landmarks, LIPS_INNER, w, h, state.mirror);
      ctx.clip();
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = `rgba(246, 250, 255, ${(teethWhiten / 100) * 0.26})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

  private applyMakeup(
    ctx: CanvasRenderingContext2D,
    face: FaceDetectionResult,
    state: StudioState,
    preset: FilterPreset | undefined,
    w: number,
    h: number
  ) {
    const lm = face.landmarks;
    const mirror = state.mirror;
    const m = this.getFaceMetrics(lm, w, h, mirror);
    const boost = preset?.makeupBoost;
    const fi = state.filterIntensity / 100;

    // 1. Iris color contacts
    if (state.makeup.irisEnabled || (boost?.irisEnabled && fi > 0.15)) {
      const color = state.makeup.irisEnabled ? state.makeup.irisColor : (boost?.irisColor || '#4a90b8');
      const opacity = (state.makeup.irisEnabled ? state.makeup.irisOpacity : (boost?.irisOpacity ?? 45) * fi) / 100;
      const drawIris = (eyeIndices: number[], center: { x: number; y: number }) => {
        const radius = Math.max(4, m.eyeDist * 0.145);
        ctx.save();
        this.tracePath(ctx, lm, eyeIndices, w, h, mirror);
        ctx.clip();
        ctx.globalCompositeOperation = 'color';
        const g = ctx.createRadialGradient(center.x, center.y, radius * 0.22, center.x, center.y, radius);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(0.35, color);
        g.addColorStop(0.95, color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = opacity * 0.85;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
        ctx.fill();
        // Catchlight spark
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = opacity * 0.55;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(center.x - radius * 0.3, center.y - radius * 0.3, radius * 0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      drawIris(LEFT_EYE, m.leftIris);
      drawIris(RIGHT_EYE, m.rightIris);
    }

    // 2. Eyeshadow
    if (state.makeup.eyeshadowEnabled || (boost?.eyeshadowEnabled && fi > 0.15)) {
      const color = state.makeup.eyeshadowEnabled ? state.makeup.eyeshadowColor : (boost?.eyeshadowColor || '#8f6b5a');
      const opacity = (state.makeup.eyeshadowEnabled ? state.makeup.eyeshadowOpacity : (boost?.eyeshadowOpacity ?? 40) * fi) / 100;
      const drawLid = (indices: number[]) => {
        ctx.save();
        this.tracePath(ctx, lm, indices, w, h, mirror);
        ctx.globalCompositeOperation = 'multiply';
        ctx.globalAlpha = opacity * 0.62;
        ctx.filter = `blur(${Math.max(4, m.eyeDist * 0.08)}px)`;
        ctx.fillStyle = color;
        ctx.fill();
        ctx.restore();
      };
      drawLid(LEFT_SHADOW_POLY);
      drawLid(RIGHT_SHADOW_POLY);
    }

    // 3. Eyeliner
    if (state.makeup.eyelinerEnabled || (boost?.eyelinerEnabled && fi > 0.15)) {
      const color = state.makeup.eyelinerEnabled ? state.makeup.eyelinerColor : (boost?.eyelinerColor || '#1a1715');
      const opacity = (state.makeup.eyelinerEnabled ? state.makeup.eyelinerOpacity : (boost?.eyelinerOpacity ?? 55) * fi) / 100;
      const drawLiner = (indices: number[]) => {
        ctx.save();
        this.tracePath(ctx, lm, indices, w, h, mirror, false);
        ctx.strokeStyle = color;
        ctx.globalAlpha = opacity * 0.85;
        ctx.lineWidth = Math.max(1.8, m.eyeDist * 0.042);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.restore();
      };
      drawLiner(LEFT_UPPER_LID);
      drawLiner(RIGHT_UPPER_LID);
    }

    // 4. Eyebrows
    if (state.makeup.browEnabled || (boost?.browEnabled && fi > 0.15)) {
      const color = state.makeup.browEnabled ? state.makeup.browColor : (boost?.browColor || '#3a2c24');
      const opacity = (state.makeup.browEnabled ? state.makeup.browOpacity : (boost?.browOpacity ?? 38) * fi) / 100;
      const drawBrow = (indices: number[]) => {
        ctx.save();
        this.tracePath(ctx, lm, indices, w, h, mirror);
        ctx.globalCompositeOperation = 'multiply';
        ctx.globalAlpha = opacity * 0.6;
        ctx.filter = `blur(${Math.max(1.5, m.eyeDist * 0.025)}px)`;
        ctx.fillStyle = color;
        ctx.fill();
        ctx.restore();
      };
      drawBrow(LEFT_BROW);
      drawBrow(RIGHT_BROW);
    }

    // 5. Cheek Blush
    if (state.makeup.blushEnabled || (boost?.blushEnabled && fi > 0.15)) {
      const color = state.makeup.blushEnabled ? state.makeup.blushColor : (boost?.blushColor || '#e07a7c');
      const opacity = (state.makeup.blushEnabled ? state.makeup.blushOpacity : (boost?.blushOpacity ?? 42) * fi) / 100;
      const drawCheek = (idx: number) => {
        const p = this.pt(lm, idx, w, h, mirror);
        const r = m.faceWidth * 0.21;
        ctx.save();
        this.tracePath(ctx, lm, FACE_OVAL, w, h, mirror);
        ctx.clip();
        ctx.globalCompositeOperation = 'multiply';
        const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, r);
        g.addColorStop(0, color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = opacity * 0.55;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      drawCheek(50);
      drawCheek(280);
    }

    // 6. Highlighter (nose bridge, tip, cheekbones)
    if (state.makeup.highlighterEnabled || (boost?.highlighterEnabled && fi > 0.15)) {
      const opacity = (state.makeup.highlighterEnabled ? state.makeup.highlighterOpacity : (boost?.highlighterOpacity ?? 40) * fi) / 100;
      const glowDot = (x: number, y: number, rx: number, ry: number) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(m.angle);
        ctx.globalCompositeOperation = 'screen';
        const g = ctx.createRadialGradient(0, 0, 1, 0, 0, Math.max(rx, ry));
        g.addColorStop(0, `rgba(255, 248, 235, ${opacity * 0.52})`);
        g.addColorStop(1, 'rgba(255, 248, 235, 0)');
        ctx.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(rx, ry), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      glowDot(m.noseBridge.x, (m.noseBridge.y + m.nose.y) / 2, m.faceWidth * 0.045, m.faceHeight * 0.14);
      glowDot(m.nose.x, m.nose.y, m.faceWidth * 0.055, m.faceWidth * 0.05);
      const lC = this.pt(lm, 117, w, h, mirror);
      const rC = this.pt(lm, 346, w, h, mirror);
      glowDot(lC.x, lC.y, m.faceWidth * 0.12, m.faceWidth * 0.055);
      glowDot(rC.x, rC.y, m.faceWidth * 0.12, m.faceWidth * 0.055);
    }

    // 7. Lipstick with inner mouth cutout
    if (state.makeup.lipEnabled || (boost?.lipEnabled && fi > 0.15)) {
      const color = state.makeup.lipEnabled ? state.makeup.lipColor : (boost?.lipColor || '#b94a57');
      const opacity = (state.makeup.lipEnabled ? state.makeup.lipOpacity : (boost?.lipOpacity ?? 45) * fi) / 100;
      const finish = state.makeup.lipEnabled ? state.makeup.lipFinish : (boost?.lipFinish || 'sheer');
      ctx.save();
      ctx.beginPath();
      LIPS_OUTER.forEach((idx, i) => {
        const p = this.pt(lm, idx, w, h, mirror);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.closePath();
      if (face.mouthOpen > 0.06) {
        LIPS_INNER.forEach((idx, i) => {
          const p = this.pt(lm, idx, w, h, mirror);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.closePath();
      }
      ctx.globalCompositeOperation = finish === 'matte' ? 'multiply' : 'soft-light';
      ctx.globalAlpha = opacity * (finish === 'matte' ? 0.78 : finish === 'gloss' ? 0.72 : 0.6);
      ctx.filter = `blur(${Math.max(0.8, m.faceWidth * 0.005)}px)`;
      ctx.fillStyle = color;
      ctx.fill('evenodd');

      if (finish === 'gloss' || finish === 'matte') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = opacity * (finish === 'matte' ? 0.34 : 0.28);
        ctx.fill('evenodd');
      }

      if (finish === 'gloss') {
        const lowerMid = this.pt(lm, 17, w, h, mirror);
        const upperMid = this.pt(lm, 14, w, h, mirror);
        ctx.globalCompositeOperation = 'screen';
        ctx.filter = 'blur(2px)';
        ctx.globalAlpha = opacity * 0.55;
        ctx.fillStyle = '#fff5f7';
        ctx.beginPath();
        ctx.ellipse(
          (lowerMid.x + upperMid.x) / 2,
          (lowerMid.y + upperMid.y) / 2 + 1,
          m.faceWidth * 0.08,
          m.faceHeight * 0.015,
          m.angle,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawRadialWarp(
    ctx: CanvasRenderingContext2D,
    srcCanvas: HTMLCanvasElement,
    cx: number,
    cy: number,
    radius: number,
    strength: number
  ) {
    const size = Math.ceil(radius * 2);
    if (size < 16) return;
    const x0 = Math.max(0, Math.floor(cx - radius));
    const y0 = Math.max(0, Math.floor(cy - radius));
    const x1 = Math.min(srcCanvas.width, Math.ceil(cx + radius));
    const y1 = Math.min(srcCanvas.height, Math.ceil(cy + radius));
    const bw = x1 - x0;
    const bh = y1 - y0;
    if (bw <= 4 || bh <= 4) return;

    const sctx = srcCanvas.getContext('2d')!;
    const srcImg = sctx.getImageData(x0, y0, bw, bh);
    const dstImg = sctx.createImageData(bw, bh);
    const sd = srcImg.data;
    const dd = dstImg.data;
    const lcx = cx - x0;
    const lcy = cy - y0;

    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        const dx = x - lcx;
        const dy = y - lcy;
        const dist = Math.hypot(dx, dy);
        let sx = x;
        let sy = y;
        if (dist < radius && dist > 0.001) {
          const rNorm = dist / radius;
          const factor = strength > 0
            ? Math.pow(rNorm, 1 + strength)
            : Math.pow(rNorm, 1 / (1 + Math.abs(strength)));
          const scale = factor / rNorm;
          sx = lcx + dx * scale;
          sy = lcy + dy * scale;
        }
        const ix = Math.max(0, Math.min(bw - 1, Math.round(sx)));
        const iy = Math.max(0, Math.min(bh - 1, Math.round(sy)));
        const di = (y * bw + x) * 4;
        const si = (iy * bw + ix) * 4;
        dd[di] = sd[si];
        dd[di + 1] = sd[si + 1];
        dd[di + 2] = sd[si + 2];
        dd[di + 3] = sd[si + 3];
      }
    }
    ctx.putImageData(dstImg, x0, y0);
  }

  private drawSwirlWarp(
    ctx: CanvasRenderingContext2D,
    srcCanvas: HTMLCanvasElement,
    cx: number,
    cy: number,
    radius: number,
    twist: number
  ) {
    const x0 = Math.max(0, Math.floor(cx - radius));
    const y0 = Math.max(0, Math.floor(cy - radius));
    const x1 = Math.min(srcCanvas.width, Math.ceil(cx + radius));
    const y1 = Math.min(srcCanvas.height, Math.ceil(cy + radius));
    const bw = x1 - x0;
    const bh = y1 - y0;
    if (bw <= 4 || bh <= 4) return;
    const sctx = srcCanvas.getContext('2d')!;
    const srcImg = sctx.getImageData(x0, y0, bw, bh);
    const dstImg = sctx.createImageData(bw, bh);
    const sd = srcImg.data;
    const dd = dstImg.data;
    const lcx = cx - x0;
    const lcy = cy - y0;
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        const dx = x - lcx;
        const dy = y - lcy;
        const dist = Math.hypot(dx, dy);
        let sx = x;
        let sy = y;
        if (dist < radius) {
          const percent = (radius - dist) / radius;
          const theta = percent * percent * twist;
          const cos = Math.cos(theta);
          const sin = Math.sin(theta);
          sx = lcx + (dx * cos - dy * sin);
          sy = lcy + (dx * sin + dy * cos);
        }
        const ix = Math.max(0, Math.min(bw - 1, Math.round(sx)));
        const iy = Math.max(0, Math.min(bh - 1, Math.round(sy)));
        const di = (y * bw + x) * 4;
        const si = (iy * bw + ix) * 4;
        dd[di] = sd[si];
        dd[di + 1] = sd[si + 1];
        dd[di + 2] = sd[si + 2];
        dd[di + 3] = sd[si + 3];
      }
    }
    ctx.putImageData(dstImg, x0, y0);
  }

  private drawArProp(
    ctx: CanvasRenderingContext2D,
    propId: ArPropId,
    face: FaceDetectionResult,
    mirror: boolean,
    w: number,
    h: number,
    timeSec: number
  ) {
    if (propId === 'none') return;
    const m = this.getFaceMetrics(face.landmarks, w, h, mirror);
    const fw = m.faceWidth;

    ctx.save();
    if (propId === 'crown-gold') {
      ctx.translate(m.forehead.x, m.forehead.y - m.faceHeight * 0.2);
      ctx.rotate(m.angle);
      const cw = fw * 0.78;
      const ch = cw * 0.42;
      const g = ctx.createLinearGradient(-cw / 2, -ch, cw / 2, 0);
      g.addColorStop(0, '#b45309');
      g.addColorStop(0.35, '#fde047');
      g.addColorStop(0.65, '#f59e0b');
      g.addColorStop(1, '#fef08a');
      ctx.fillStyle = g;
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = Math.max(2, cw * 0.015);
      ctx.beginPath();
      ctx.moveTo(-cw * 0.48, ch * 0.2);
      ctx.lineTo(-cw * 0.56, -ch * 0.65);
      ctx.lineTo(-cw * 0.22, -ch * 0.12);
      ctx.lineTo(0, -ch * 0.92);
      ctx.lineTo(cw * 0.22, -ch * 0.12);
      ctx.lineTo(cw * 0.56, -ch * 0.65);
      ctx.lineTo(cw * 0.48, ch * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Jewels
      const jewels = [
        { x: 0, y: -ch * 0.22, c: '#f43f5e' },
        { x: -cw * 0.28, y: -ch * 0.02, c: '#38bdf8' },
        { x: cw * 0.28, y: -ch * 0.02, c: '#38bdf8' },
      ];
      jewels.forEach((j) => {
        ctx.fillStyle = j.c;
        ctx.beginPath();
        ctx.arc(j.x, j.y, cw * 0.042, 0, Math.PI * 2);
        ctx.fill();
      });
    } else if (propId === 'angel-halo') {
      const floatY = Math.sin(timeSec * 2.4) * (m.faceHeight * 0.025);
      ctx.translate(m.forehead.x, m.forehead.y - m.faceHeight * 0.34 + floatY);
      ctx.rotate(m.angle);
      ctx.shadowColor = '#fde047';
      ctx.shadowBlur = 24;
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = Math.max(4, fw * 0.045);
      ctx.beginPath();
      ctx.ellipse(0, 0, fw * 0.42, fw * 0.12, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.5, fw * 0.015);
      ctx.stroke();
    } else if (propId === 'sunglasses-aviator') {
      ctx.translate(m.eyeCenter.x, m.eyeCenter.y + m.faceHeight * 0.015);
      ctx.rotate(m.angle);
      const gw = m.eyeDist * 0.62;
      const gh = gw * 0.8;
      const drawLens = (sign: number) => {
        ctx.save();
        ctx.translate(sign * m.eyeDist * 0.52, 0);
        const lg = ctx.createLinearGradient(-gw / 2, -gh / 2, gw / 2, gh / 2);
        lg.addColorStop(0, '#0f172a');
        lg.addColorStop(0.55, '#1e293b');
        lg.addColorStop(1, '#475569');
        ctx.fillStyle = lg;
        ctx.strokeStyle = '#d4af37';
        ctx.lineWidth = Math.max(2.5, fw * 0.022);
        ctx.beginPath();
        ctx.moveTo(-gw * 0.45, -gh * 0.4);
        ctx.quadraticCurveTo(0, -gh * 0.46, gw * 0.45, -gh * 0.35);
        ctx.quadraticCurveTo(gw * 0.5, gh * 0.45, 0, gh * 0.48);
        ctx.quadraticCurveTo(-gw * 0.5, gh * 0.36, -gw * 0.45, -gh * 0.4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Diagonal glare
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.beginPath();
        ctx.moveTo(-gw * 0.25, -gh * 0.32);
        ctx.lineTo(-gw * 0.02, -gh * 0.34);
        ctx.lineTo(-gw * 0.22, gh * 0.22);
        ctx.lineTo(-gw * 0.36, gh * 0.14);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };
      // Bridge
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = Math.max(2.5, fw * 0.022);
      ctx.beginPath();
      ctx.moveTo(-m.eyeDist * 0.16, -gh * 0.26);
      ctx.lineTo(m.eyeDist * 0.16, -gh * 0.26);
      ctx.moveTo(-m.eyeDist * 0.14, -gh * 0.12);
      ctx.quadraticCurveTo(0, -gh * 0.22, m.eyeDist * 0.14, -gh * 0.12);
      ctx.stroke();
      drawLens(-1);
      drawLens(1);
    } else if (propId === 'sunglasses-cat') {
      ctx.translate(m.eyeCenter.x, m.eyeCenter.y);
      ctx.rotate(m.angle);
      const gw = m.eyeDist * 0.62;
      const gh = gw * 0.62;
      const drawCat = (sign: number) => {
        ctx.save();
        ctx.translate(sign * m.eyeDist * 0.52, 0);
        ctx.fillStyle = '#09090b';
        ctx.strokeStyle = '#f4f4f5';
        ctx.lineWidth = Math.max(2, fw * 0.015);
        ctx.beginPath();
        ctx.moveTo(-gw * 0.52 * sign, -gh * 0.15);
        ctx.quadraticCurveTo(0, -gh * 0.55, gw * 0.68 * sign, -gh * 0.62);
        ctx.quadraticCurveTo(gw * 0.56 * sign, gh * 0.35, 0, gh * 0.45);
        ctx.quadraticCurveTo(-gw * 0.48 * sign, gh * 0.36, -gw * 0.52 * sign, -gh * 0.15);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      };
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = Math.max(3, fw * 0.028);
      ctx.beginPath();
      ctx.moveTo(-m.eyeDist * 0.14, -gh * 0.1);
      ctx.lineTo(m.eyeDist * 0.14, -gh * 0.1);
      ctx.stroke();
      drawCat(-1);
      drawCat(1);
    } else if (propId === 'glasses-round') {
      ctx.translate(m.eyeCenter.x, m.eyeCenter.y);
      ctx.rotate(m.angle);
      const r = m.eyeDist * 0.36;
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = Math.max(2.5, fw * 0.018);
      ctx.fillStyle = 'rgba(200, 230, 255, 0.12)';
      [-1, 1].forEach((sign) => {
        ctx.beginPath();
        ctx.arc(sign * m.eyeDist * 0.52, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
      ctx.beginPath();
      ctx.moveTo(-m.eyeDist * 0.52 + r, 0);
      ctx.quadraticCurveTo(0, -r * 0.25, m.eyeDist * 0.52 - r, 0);
      ctx.stroke();
    } else if (propId === 'cat-ears') {
      ctx.translate(m.forehead.x, m.forehead.y - m.faceHeight * 0.16);
      ctx.rotate(m.angle);
      [-1, 1].forEach((sign) => {
        ctx.save();
        ctx.translate(sign * fw * 0.34, 0);
        ctx.rotate(sign * 0.28);
        const s = fw * 0.26;
        ctx.fillStyle = '#18181b';
        ctx.beginPath();
        ctx.moveTo(-s * 0.55, s * 0.3);
        ctx.lineTo(0, -s * 0.95);
        ctx.lineTo(s * 0.55, s * 0.3);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f9a8d4';
        ctx.beginPath();
        ctx.moveTo(-s * 0.28, s * 0.12);
        ctx.lineTo(0, -s * 0.58);
        ctx.lineTo(s * 0.28, s * 0.12);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      });
    } else if (propId === 'bunny-ears') {
      ctx.translate(m.forehead.x, m.forehead.y - m.faceHeight * 0.2);
      ctx.rotate(m.angle);
      [-1, 1].forEach((sign) => {
        ctx.save();
        const wobble = Math.sin(timeSec * 3 + sign) * 0.05;
        ctx.translate(sign * fw * 0.24, 0);
        ctx.rotate(sign * 0.16 + wobble);
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.ellipse(0, -fw * 0.32, fw * 0.11, fw * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fbcfe8';
        ctx.beginPath();
        ctx.ellipse(0, -fw * 0.29, fw * 0.055, fw * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
    } else if (propId === 'devil-horns') {
      ctx.translate(m.forehead.x, m.forehead.y - m.faceHeight * 0.12);
      ctx.rotate(m.angle);
      [-1, 1].forEach((sign) => {
        ctx.save();
        ctx.translate(sign * fw * 0.3, 0);
        const g = ctx.createLinearGradient(0, 0, sign * fw * 0.12, -fw * 0.34);
        g.addColorStop(0, '#7f1d1d');
        g.addColorStop(0.6, '#dc2626');
        g.addColorStop(1, '#fb923c');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-sign * fw * 0.09, 0);
        ctx.quadraticCurveTo(sign * fw * 0.02, -fw * 0.24, sign * fw * 0.2, -fw * 0.32);
        ctx.quadraticCurveTo(sign * fw * 0.14, -fw * 0.08, sign * fw * 0.09, fw * 0.03);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      });
    } else if (propId === 'flower-crown') {
      ctx.translate(m.forehead.x, m.forehead.y - m.faceHeight * 0.06);
      ctx.rotate(m.angle);
      const colors = ['#fda4af', '#fef08a', '#f9a8d4', '#fbcfe8', '#fde68a', '#f472b6', '#fca5a5'];
      for (let i = -3; i <= 3; i++) {
        const fx = (i / 3) * (fw * 0.44);
        const fy = Math.abs(i) * (fw * 0.035);
        const r = fw * (0.075 - Math.abs(i) * 0.006);
        ctx.save();
        ctx.translate(fx, fy);
        // Leaves
        ctx.fillStyle = '#4ade80';
        ctx.beginPath();
        ctx.ellipse(-r, r * 0.3, r * 0.7, r * 0.28, -0.4, 0, Math.PI * 2);
        ctx.ellipse(r, r * 0.3, r * 0.7, r * 0.28, 0.4, 0, Math.PI * 2);
        ctx.fill();
        // Petals
        ctx.fillStyle = colors[i + 3];
        for (let p = 0; p < 5; p++) {
          const a = (p / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, r * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (propId === 'butterfly-crown') {
      ctx.translate(m.forehead.x, m.forehead.y - m.faceHeight * 0.14);
      ctx.rotate(m.angle);
      const count = 5;
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1) - 0.5;
        const bx = t * fw * 0.92;
        const by = t * t * fw * 0.45 - Math.sin(timeSec * 3.5 + i) * 5;
        const s = fw * 0.075 * (1 - Math.abs(t) * 0.45);
        const flap = 0.55 + Math.abs(Math.sin(timeSec * 6 + i * 1.1)) * 0.45;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(t * 0.6);
        const hue = 290 + i * 24;
        ctx.fillStyle = `hsla(${hue}, 82%, 76%, 0.9)`;
        ctx.scale(flap, 1);
        ctx.beginPath();
        ctx.ellipse(-s * 0.7, -s * 0.3, s * 0.85, s * 0.55, -0.35, 0, Math.PI * 2);
        ctx.ellipse(s * 0.7, -s * 0.3, s * 0.85, s * 0.55, 0.35, 0, Math.PI * 2);
        ctx.ellipse(-s * 0.5, s * 0.4, s * 0.55, s * 0.38, 0.45, 0, Math.PI * 2);
        ctx.ellipse(s * 0.5, s * 0.4, s * 0.55, s * 0.38, -0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (propId === 'cyber-visor') {
      ctx.translate(m.eyeCenter.x, m.eyeCenter.y);
      ctx.rotate(m.angle);
      const vw = fw * 0.96;
      const vh = fw * 0.25;
      const g = ctx.createLinearGradient(-vw / 2, 0, vw / 2, 0);
      g.addColorStop(0, 'rgba(56, 189, 248, 0.72)');
      g.addColorStop(0.5, 'rgba(14, 165, 233, 0.38)');
      g.addColorStop(1, 'rgba(244, 63, 94, 0.72)');
      ctx.fillStyle = g;
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.9)';
      ctx.lineWidth = Math.max(2, fw * 0.015);
      ctx.beginPath();
      ctx.moveTo(-vw * 0.5, -vh * 0.38);
      ctx.lineTo(vw * 0.5, -vh * 0.38);
      ctx.lineTo(vw * 0.42, vh * 0.48);
      ctx.lineTo(vw * 0.1, vh * 0.42);
      ctx.lineTo(0, vh * 0.16);
      ctx.lineTo(-vw * 0.1, vh * 0.42);
      ctx.lineTo(-vw * 0.42, vh * 0.48);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Animated scanline across visor
      const scanX = ((timeSec * 0.6) % 1 - 0.5) * vw * 0.85;
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(scanX - 6, -vh * 0.35, 12, vh * 0.76);
    } else if (propId === 'blush-hearts') {
      const pulse = 1 + Math.sin(timeSec * 4) * 0.08 + face.smile * 0.25;
      [50, 280].forEach((idx, i) => {
        const p = this.pt(face.landmarks, idx, w, h, mirror);
        ctx.save();
        ctx.translate(p.x, p.y - fw * 0.01);
        ctx.rotate(m.angle + (i === 0 ? -0.18 : 0.18));
        ctx.scale(pulse, pulse);
        this.drawHeart(ctx, 0, 0, fw * 0.095, '#fb7185');
        ctx.restore();
      });
    } else if (propId === 'party-hat') {
      ctx.translate(m.forehead.x + fw * 0.06, m.forehead.y - m.faceHeight * 0.14);
      ctx.rotate(m.angle + 0.14);
      const pw = fw * 0.52;
      const ph = fw * 0.68;
      const g = ctx.createLinearGradient(-pw / 2, 0, pw / 2, -ph);
      g.addColorStop(0, '#e11d48');
      g.addColorStop(0.5, '#f59e0b');
      g.addColorStop(1, '#38bdf8');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-pw / 2, 0);
      ctx.lineTo(0, -ph);
      ctx.lineTo(pw / 2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(0, -ph, fw * 0.065, 0, Math.PI * 2);
      ctx.fill();
    } else if (propId === 'mustache') {
      const upper = this.pt(face.landmarks, 164, w, h, mirror);
      ctx.translate(upper.x, upper.y + fw * 0.015);
      ctx.rotate(m.angle);
      const mw = fw * 0.44;
      ctx.fillStyle = '#27201c';
      ctx.beginPath();
      ctx.moveTo(0, -mw * 0.08);
      ctx.bezierCurveTo(-mw * 0.2, -mw * 0.24, -mw * 0.45, -mw * 0.06, -mw * 0.56, -mw * 0.2);
      ctx.bezierCurveTo(-mw * 0.48, mw * 0.18, -mw * 0.16, mw * 0.18, 0, mw * 0.04);
      ctx.bezierCurveTo(mw * 0.16, mw * 0.18, mw * 0.48, mw * 0.18, mw * 0.56, -mw * 0.2);
      ctx.bezierCurveTo(mw * 0.45, -mw * 0.06, mw * 0.2, -mw * 0.24, 0, -mw * 0.08);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawHeart(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.35);
    ctx.bezierCurveTo(x - s * 0.6, y - s * 0.05, x - s * 0.65, y - s * 0.55, x, y - s * 0.22);
    ctx.bezierCurveTo(x + s * 0.65, y - s * 0.55, x + s * 0.6, y - s * 0.05, x, y + s * 0.35);
    ctx.fill();
  }

  private drawParticles(
    ctx: CanvasRenderingContext2D,
    kind: ParticleId,
    intensity: number,
    w: number,
    h: number,
    timeSec: number
  ) {
    if (kind === 'none' || intensity <= 2) return;
    const count = Math.max(8, Math.round((intensity / 100) * (kind === 'dust' ? 40 : 32)));
    this.ensureParticles(kind, count);

    ctx.save();
    for (let i = 0; i < count; i++) {
      const p = this.particles[i];
      const px = ((p.x + p.vx * timeSec + 10) % 1) * w;
      const py = ((p.y + p.vy * timeSec + 10) % 1) * h;
      const twinkle = 0.55 + 0.45 * Math.sin(timeSec * 3.2 + p.phase);
      const alpha = p.alpha * (intensity / 100) * twinkle;

      if (kind === 'bokeh') {
        const r = Math.max(12, Math.min(w, h) * 0.045 * p.size);
        const g = ctx.createRadialGradient(px, py, 0, px, py, r);
        g.addColorStop(0, `rgba(255, 224, 150, ${alpha * 0.42})`);
        g.addColorStop(1, 'rgba(255, 224, 150, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'sparkles') {
        const r = Math.max(5, Math.min(w, h) * 0.015 * p.size * twinkle);
        ctx.save();
        ctx.translate(px, py);
        ctx.fillStyle = `rgba(255, 250, 220, ${alpha * 0.92})`;
        ctx.beginPath();
        ctx.moveTo(0, -r);
        ctx.lineTo(r * 0.24, -r * 0.24);
        ctx.lineTo(r, 0);
        ctx.lineTo(r * 0.24, r * 0.24);
        ctx.lineTo(0, r);
        ctx.lineTo(-r * 0.24, r * 0.24);
        ctx.lineTo(-r, 0);
        ctx.lineTo(-r * 0.24, -r * 0.24);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (kind === 'petals') {
        const r = Math.max(5, Math.min(w, h) * 0.014 * p.size);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.rot + timeSec * p.vrot);
        ctx.fillStyle = `rgba(253, 186, 210, ${alpha * 0.85})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, r, r * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (kind === 'snow') {
        const r = Math.max(2, Math.min(w, h) * 0.006 * p.size);
        ctx.fillStyle = `rgba(240, 249, 255, ${alpha * 0.88})`;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'hearts') {
        const r = Math.max(10, Math.min(w, h) * 0.025 * p.size);
        ctx.globalAlpha = alpha * 0.82;
        this.drawHeart(ctx, px, py, r, i % 2 === 0 ? '#fb7185' : '#f43f5e');
        ctx.globalAlpha = 1;
      } else if (kind === 'fireflies') {
        const r = Math.max(4, Math.min(w, h) * 0.012 * p.size);
        const g = ctx.createRadialGradient(px, py, 0, px, py, r * 2.2);
        g.addColorStop(0, `rgba(254, 215, 170, ${alpha})`);
        g.addColorStop(0.4, `rgba(249, 115, 22, ${alpha * 0.7})`);
        g.addColorStop(1, 'rgba(249, 115, 22, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, r * 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'dust') {
        ctx.fillStyle = `rgba(255, 248, 232, ${alpha * 0.45})`;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1, p.size * 1.4), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawSpecialEffect(
    ctx: CanvasRenderingContext2D,
    preset: FilterPreset,
    face: FaceDetectionResult | null,
    mirror: boolean,
    w: number,
    h: number,
    timeSec: number,
    intensity: number
  ) {
    const sp = preset.special;
    if (!sp || sp === 'none') return;

    if (sp === 'big-eyes' && face) {
      const m = this.getFaceMetrics(face.landmarks, w, h, mirror);
      const r = m.eyeDist * 0.42;
      this.drawRadialWarp(ctx, ctx.canvas, m.leftIris.x, m.leftIris.y, r, -0.52 * intensity);
      this.drawRadialWarp(ctx, ctx.canvas, m.rightIris.x, m.rightIris.y, r, -0.52 * intensity);
    } else if (sp === 'tiny-face' && face) {
      const m = this.getFaceMetrics(face.landmarks, w, h, mirror);
      this.drawRadialWarp(ctx, ctx.canvas, m.nose.x, m.nose.y, m.faceWidth * 0.65, 0.78 * intensity);
    } else if (sp === 'fisheye') {
      const cx = face ? this.getFaceMetrics(face.landmarks, w, h, mirror).nose.x : w / 2;
      const cy = face ? this.getFaceMetrics(face.landmarks, w, h, mirror).nose.y : h / 2;
      this.drawRadialWarp(ctx, ctx.canvas, cx, cy, Math.min(w, h) * 0.48, -0.58 * intensity);
    } else if (sp === 'swirl') {
      const cx = face ? this.getFaceMetrics(face.landmarks, w, h, mirror).nose.x : w / 2;
      const cy = face ? this.getFaceMetrics(face.landmarks, w, h, mirror).nose.y : h / 2;
      this.drawSwirlWarp(ctx, ctx.canvas, cx, cy, Math.min(w, h) * 0.36, 2.8 * intensity * Math.sin(timeSec * 0.8 + 0.6));
    } else if (sp === 'pixelate') {
      const scale = Math.max(0.03, 0.11 - intensity * 0.065);
      const pw = Math.max(16, Math.floor(w * scale));
      const ph = Math.max(16, Math.floor(h * scale));
      this.warpCanvas.width = pw;
      this.warpCanvas.height = ph;
      const wctx = this.warpCanvas.getContext('2d')!;
      wctx.imageSmoothingEnabled = false;
      wctx.drawImage(ctx.canvas, 0, 0, pw, ph);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.warpCanvas, 0, 0, pw, ph, 0, 0, w, h);
      ctx.restore();
    } else if (sp === 'halftone') {
      ctx.save();
      const step = Math.max(6, Math.round(Math.min(w, h) / 70));
      ctx.fillStyle = `rgba(15, 18, 24, ${0.22 * intensity})`;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          ctx.beginPath();
          ctx.arc(x + ((y / step) % 2) * (step / 2), y, step * 0.22, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    } else if (sp === 'sketch') {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = 0.28 * intensity;
      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 1;
      for (let i = -h; i < w; i += 10) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + h * 0.45, h);
        ctx.stroke();
      }
      ctx.restore();
    } else if (sp === 'oil') {
      ctx.save();
      ctx.globalAlpha = 0.25 * intensity;
      ctx.filter = `blur(2px)`;
      ctx.drawImage(ctx.canvas, 0, 0);
      ctx.restore();
    } else if (sp === 'duotone' && preset.duotoneColors) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.65 * intensity;
      ctx.fillStyle = preset.duotoneColors[0];
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = 0.72 * intensity;
      ctx.fillStyle = preset.duotoneColors[1];
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    } else if (sp === 'riso') {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = 0.22 * intensity;
      ctx.drawImage(ctx.canvas, 5, 0);
      ctx.fillStyle = 'rgba(225, 29, 72, 0.14)';
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    } else if (sp === 'prism') {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.26 * intensity;
      ctx.drawImage(ctx.canvas, -7, 0);
      ctx.drawImage(ctx.canvas, 7, 0);
      const lg = ctx.createLinearGradient(0, 0, w, h);
      lg.addColorStop(0, 'rgba(56, 189, 248, 0.28)');
      lg.addColorStop(0.5, 'rgba(255,255,255,0)');
      lg.addColorStop(1, 'rgba(251, 113, 133, 0.3)');
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    } else if (sp === 'vhs') {
      ctx.save();
      ctx.globalAlpha = 0.18 * intensity;
      ctx.fillStyle = '#000';
      for (let y = 0; y < h; y += 4) {
        ctx.fillRect(0, y, w, 1.5);
      }
      ctx.globalAlpha = 0.85 * intensity;
      ctx.font = `500 ${Math.max(12, Math.round(w * 0.025))}px "JetBrains Mono", monospace`;
      ctx.fillStyle = '#fde68a';
      ctx.shadowColor = 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = 4;
      const now = new Date();
      ctx.fillText(`PLAY  ${now.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }).toUpperCase()}`, w * 0.05, h * 0.08);
      ctx.restore();
    } else if (sp === 'light-leak') {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const g = ctx.createRadialGradient(w * 0.92, h * 0.14, 0, w * 0.92, h * 0.14, w * 0.68);
      g.addColorStop(0, `rgba(251, 146, 60, ${0.42 * intensity})`);
      g.addColorStop(0.45, `rgba(244, 63, 94, ${0.22 * intensity})`);
      g.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    } else if (sp === 'flash-chrome') {
      ctx.save();
      const g = ctx.createRadialGradient(w / 2, h * 0.42, w * 0.12, w / 2, h / 2, w * 0.72);
      g.addColorStop(0, `rgba(255,255,255,${0.22 * intensity})`);
      g.addColorStop(1, `rgba(0,0,0,${0.32 * intensity})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    } else if (sp === 'heart-eyes' && face) {
      const m = this.getFaceMetrics(face.landmarks, w, h, mirror);
      const beat = 1 + Math.sin(timeSec * 6.5) * 0.12 + face.smile * 0.3;
      const hs = m.eyeDist * 0.25 * beat;
      ctx.save();
      this.drawHeart(ctx, m.leftIris.x, m.leftIris.y, hs, '#f43f5e');
      this.drawHeart(ctx, m.rightIris.x, m.rightIris.y, hs, '#f43f5e');
      ctx.restore();
    } else if (sp === 'dragon' && face && face.mouthOpen > 0.22) {
      const m = this.getFaceMetrics(face.landmarks, w, h, mirror);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const power = Math.min(1, (face.mouthOpen - 0.18) * 1.8);
      for (let i = 0; i < 16; i++) {
        const px = m.mouthCenter.x + (Math.sin(timeSec * 14 + i * 2.1) * m.faceWidth * 0.12);
        const py = m.mouthCenter.y + ((i / 15) * m.faceHeight * 0.7 * power);
        const r = m.faceWidth * (0.05 + (i / 15) * 0.16) * power;
        const g = ctx.createRadialGradient(px, py, 0, px, py, r);
        g.addColorStop(0, `rgba(254, 240, 138, ${0.65 * power})`);
        g.addColorStop(0.5, `rgba(249, 115, 22, ${0.45 * power})`);
        g.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (sp === 'ice') {
      ctx.save();
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.7);
      g.addColorStop(0, 'rgba(186, 230, 253, 0)');
      g.addColorStop(1, `rgba(56, 189, 248, ${0.38 * intensity})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    } else if (sp === 'letterbox') {
      ctx.save();
      ctx.fillStyle = '#050608';
      const bar = Math.round(h * 0.1 * intensity);
      ctx.fillRect(0, 0, w, bar);
      ctx.fillRect(0, h - bar, w, bar);
      ctx.restore();
    } else if (sp === 'polaroid') {
      ctx.save();
      const side = Math.round(Math.min(w, h) * 0.045);
      const bottom = Math.round(Math.min(w, h) * 0.14);
      ctx.fillStyle = '#f4f1ea';
      ctx.fillRect(0, 0, w, side);
      ctx.fillRect(0, 0, side, h);
      ctx.fillRect(w - side, 0, side, h);
      ctx.fillRect(0, h - bottom, w, bottom);
      ctx.restore();
    }
  }

  private drawStickers(ctx: CanvasRenderingContext2D, stickers: StickerItem[], w: number, h: number) {
    for (const s of stickers) {
      ctx.save();
      ctx.translate(s.x * w, s.y * h);
      ctx.rotate(s.rotation);
      const baseSize = Math.min(w, h) * (s.kind === 'emoji' ? 0.12 : 0.065) * s.scale;
      if (s.kind === 'emoji') {
        ctx.font = `${Math.round(baseSize)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(s.content, 0, 0);
      } else {
        ctx.font = `${s.fontWeight === 'bold' ? '700' : '500'} ${Math.round(baseSize)}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0,0,0,0.65)';
        ctx.shadowBlur = 10;
        ctx.fillStyle = s.color || '#ffffff';
        ctx.fillText(s.content, 0, 0);
      }
      ctx.restore();
    }
  }

  private drawMeshOverlay(ctx: CanvasRenderingContext2D, face: FaceDetectionResult, mirror: boolean, w: number, h: number) {
    const lm = face.landmarks;
    ctx.save();
    ctx.strokeStyle = 'rgba(244, 244, 248, 0.5)';
    ctx.lineWidth = 1;
    [FACE_OVAL, LEFT_EYE, RIGHT_EYE, LEFT_BROW, RIGHT_BROW, LIPS_OUTER].forEach((loop) => {
      this.tracePath(ctx, lm, loop, w, h, mirror, loop !== LEFT_BROW && loop !== RIGHT_BROW);
      ctx.stroke();
    });
    ctx.fillStyle = 'rgba(244, 63, 94, 0.85)';
    for (let i = 0; i < lm.length; i += 6) {
      const p = this.pt(lm, i, w, h, mirror);
      ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
    }
    ctx.restore();
  }

  render(
    outCanvas: HTMLCanvasElement,
    src: HTMLImageElement | HTMLVideoElement,
    state: StudioState,
    face: FaceDetectionResult | null,
    segMask: HTMLCanvasElement | null,
    timeSec: number,
    compareSplit: number | null // null = off, 0..1 = split position
  ) {
    const w = outCanvas.width;
    const h = outCanvas.height;
    if (w === 0 || h === 0) return;

    const outCtx = outCanvas.getContext('2d')!;
    const preset = FILTER_PRESETS.find((f) => f.id === state.filterId) || FILTER_PRESETS[0];
    const intensity = state.filterIntensity / 100;

    // 1. Compose source + background replacement on workCanvas
    const wc = this.workCanvas;
    if (wc.width !== w || wc.height !== h) {
      wc.width = w;
      wc.height = h;
    }
    const wctx = wc.getContext('2d')!;
    wctx.clearRect(0, 0, w, h);
    this.applyCompositeBackground(wctx, src, segMask, state, w, h);

    // 2. Apply beauty pass & makeup onto effectCanvas
    const ec = this.effectCanvas;
    if (ec.width !== w || ec.height !== h) {
      ec.width = w;
      ec.height = h;
    }
    const ectx = ec.getContext('2d')!;
    ectx.clearRect(0, 0, w, h);

    // Build combined CSS filter string
    const cg = state.customGrade;
    const filters: string[] = [];
    if (preset.cssFilter && preset.cssFilter !== 'none' && intensity > 0.01) {
      filters.push(preset.cssFilter);
    }
    const bVal = 1 + cg.brightness / 100;
    const cVal = 1 + cg.contrast / 100;
    const sVal = 1 + cg.saturation / 100;
    const warmVal = cg.warmth + state.beauty.warmth * 0.4;
    if (Math.abs(cg.brightness) > 0.5) filters.push(`brightness(${bVal.toFixed(3)})`);
    if (Math.abs(cg.contrast) > 0.5) filters.push(`contrast(${cVal.toFixed(3)})`);
    if (Math.abs(cg.saturation) > 0.5) filters.push(`saturate(${sVal.toFixed(3)})`);
    if (warmVal > 1) filters.push(`sepia(${(warmVal / 140).toFixed(3)})`);
    if (warmVal < -1) filters.push(`hue-rotate(${(warmVal * 0.55).toFixed(1)}deg)`);

    // Draw base (unfiltered) first, then blend filtered layer by intensity
    ectx.drawImage(wc, 0, 0);
    if (filters.length > 0) {
      ectx.save();
      ectx.globalAlpha = preset.id === 'none' ? 1 : intensity;
      ectx.filter = filters.join(' ');
      ectx.drawImage(wc, 0, 0);
      ectx.restore();
    }

    // Beauty pass
    this.applyBeautyPass(ectx, wc, face, state, preset, w, h);

    // Makeup pass (tracked)
    if (face) {
      this.applyMakeup(ectx, face, state, preset, w, h);
    }

    // Preset tint & custom tint
    if (preset.tintColor && preset.tintOpacity) {
      ectx.save();
      ectx.globalCompositeOperation = preset.tintBlend || 'soft-light';
      ectx.fillStyle = preset.tintColor;
      ectx.globalAlpha = preset.tintOpacity * intensity;
      ectx.fillRect(0, 0, w, h);
      ectx.restore();
    }
    if (cg.tintStrength > 0.5) {
      ectx.save();
      ectx.globalCompositeOperation = 'soft-light';
      ectx.fillStyle = cg.tintColor;
      ectx.globalAlpha = cg.tintStrength / 100;
      ectx.fillRect(0, 0, w, h);
      ectx.restore();
    }

    // Fade lift
    const fadeAmt = Math.min(45, (preset.fade ?? 0) * intensity + cg.fade);
    if (fadeAmt > 1) {
      ectx.save();
      ectx.globalCompositeOperation = 'lighten';
      ectx.fillStyle = `rgba(34, 34, 42, ${(fadeAmt / 100) * 0.9})`;
      ectx.fillRect(0, 0, w, h);
      ectx.restore();
    }

    // Special effects
    this.drawSpecialEffect(ectx, preset, face, state.mirror, w, h, timeSec, intensity);

    // AR Face-tracked prop
    const propId = state.arPropId !== 'none' ? state.arPropId : (preset.arPropId || 'none');
    if (face && propId !== 'none') {
      this.drawArProp(ectx, propId, face, state.mirror, w, h, timeSec);
    }

    // Vignette
    const vig = Math.min(75, (preset.vignette ?? 0) * intensity + cg.vignette);
    if (vig > 2) {
      const g = ectx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.28, w / 2, h / 2, Math.max(w, h) * 0.72);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, `rgba(0,0,0,${(vig / 100) * 0.85})`);
      ectx.fillStyle = g;
      ectx.fillRect(0, 0, w, h);
    }

    // Film grain
    const grain = Math.min(60, (preset.grain ?? 0) * intensity + cg.grain);
    if (grain > 2) {
      if (timeSec - this.lastGrainTime > 0.08) {
        this.regenerateGrain();
        this.lastGrainTime = timeSec;
      }
      ectx.save();
      ectx.globalAlpha = (grain / 100) * 0.9;
      ectx.globalCompositeOperation = 'overlay';
      const pat = ectx.createPattern(this.grainCanvas, 'repeat');
      if (pat) {
        ectx.fillStyle = pat;
        ectx.fillRect(0, 0, w, h);
      }
      ectx.restore();
    }

    // Animated particles
    const particleId = state.particleId !== 'none' ? state.particleId : (preset.particleId || 'none');
    if (particleId !== 'none') {
      this.drawParticles(ectx, particleId, state.particleIntensity, w, h, timeSec);
    }

    // Freeform stickers & text
    if (state.stickers.length > 0) {
      this.drawStickers(ectx, state.stickers, w, h);
    }

    // Optional AI tracking mesh wireframe
    if (state.showMeshOverlay && face) {
      this.drawMeshOverlay(ectx, face, state.mirror, w, h);
    }

    // Final output (with optional Before/After comparison split wipe)
    outCtx.clearRect(0, 0, w, h);
    if (compareSplit !== null) {
      const splitX = Math.round(compareSplit * w);
      outCtx.drawImage(ec, 0, 0);
      outCtx.save();
      outCtx.beginPath();
      outCtx.rect(0, 0, splitX, h);
      outCtx.clip();
      this.drawSourceCover(outCtx, src, w, h, state.mirror);
      outCtx.restore();
    } else {
      outCtx.drawImage(ec, 0, 0);
    }
  }
}

export const studioRenderer = new StudioRenderer();
