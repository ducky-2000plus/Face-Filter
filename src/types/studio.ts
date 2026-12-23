export type FilterCategory =
  | 'all'
  | 'trending'
  | 'beauty'
  | 'realistic'
  | 'artistic'
  | 'cinematic'
  | 'aesthetic'
  | 'funny'
  | 'fantasy';

export type MediaSourceKind = 'sample' | 'camera' | 'image' | 'video';

export type ActiveView = 'studio' | 'gallery' | 'ai';

export type InspectorTab = 'filters' | 'beauty' | 'makeup' | 'backdrop' | 'stickers' | 'ai';

export type LipFinish = 'sheer' | 'matte' | 'gloss';

export type ArPropId =
  | 'none'
  | 'crown-gold'
  | 'sunglasses-aviator'
  | 'sunglasses-cat'
  | 'glasses-round'
  | 'cat-ears'
  | 'bunny-ears'
  | 'angel-halo'
  | 'devil-horns'
  | 'flower-crown'
  | 'butterfly-crown'
  | 'cyber-visor'
  | 'blush-hearts'
  | 'party-hat'
  | 'mustache';

export type ParticleId =
  | 'none'
  | 'bokeh'
  | 'sparkles'
  | 'petals'
  | 'snow'
  | 'hearts'
  | 'fireflies'
  | 'dust';

export type SpecialEffectKind =
  | 'none'
  | 'big-eyes'
  | 'tiny-face'
  | 'fisheye'
  | 'swirl'
  | 'pixelate'
  | 'halftone'
  | 'sketch'
  | 'duotone'
  | 'vhs'
  | 'prism'
  | 'letterbox'
  | 'oil'
  | 'riso'
  | 'light-leak'
  | 'flash-chrome'
  | 'polaroid'
  | 'heart-eyes'
  | 'celestial'
  | 'fairy'
  | 'dragon'
  | 'ice'
  | 'cyber'
  | 'angel';

export interface CustomGrade {
  brightness: number; // -30 to 30
  contrast: number; // -30 to 30
  saturation: number; // -50 to 50
  warmth: number; // -40 to 40
  fade: number; // 0 to 40
  vignette: number; // 0 to 60
  grain: number; // 0 to 40
  tintColor: string;
  tintStrength: number; // 0 to 35
}

export interface FilterPreset {
  id: string;
  name: string;
  category: Exclude<FilterCategory, 'all'>;
  cssFilter: string;
  swatch: string;
  tintColor?: string;
  tintOpacity?: number;
  tintBlend?: GlobalCompositeOperation;
  vignette?: number;
  grain?: number;
  fade?: number;
  beautyBoost?: Partial<BeautySettings>;
  makeupBoost?: Partial<MakeupSettings>;
  arPropId?: ArPropId;
  particleId?: ParticleId;
  special?: SpecialEffectKind;
  duotoneColors?: [string, string];
  description: string;
}

export interface BeautySettings {
  smooth: number; // 0..100
  brighten: number; // 0..100
  glow: number; // 0..100
  evenTone: number; // 0..100
  eyeBrighten: number; // 0..100
  teethWhiten: number; // 0..100
  warmth: number; // -50..50
  contour: number; // 0..100
}

export interface MakeupSettings {
  lipEnabled: boolean;
  lipColor: string;
  lipOpacity: number;
  lipFinish: LipFinish;
  blushEnabled: boolean;
  blushColor: string;
  blushOpacity: number;
  eyeshadowEnabled: boolean;
  eyeshadowColor: string;
  eyeshadowOpacity: number;
  eyelinerEnabled: boolean;
  eyelinerColor: string;
  eyelinerOpacity: number;
  browEnabled: boolean;
  browColor: string;
  browOpacity: number;
  irisEnabled: boolean;
  irisColor: string;
  irisOpacity: number;
  highlighterEnabled: boolean;
  highlighterOpacity: number;
}

export interface BackgroundPreset {
  id: string;
  name: string;
  kind: 'none' | 'blur' | 'image' | 'gradient' | 'solid';
  imageUrl?: string;
  colors?: [string, string, string?];
  solid?: string;
  preview: string;
}

export interface StickerItem {
  id: string;
  kind: 'emoji' | 'text';
  content: string;
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  scale: number; // 0.3..3
  rotation: number; // radians
  color?: string;
  fontWeight?: 'normal' | 'bold';
}

export interface StudioState {
  filterId: string;
  filterIntensity: number; // 0..100
  customGrade: CustomGrade;
  beauty: BeautySettings;
  makeup: MakeupSettings;
  backgroundId: string;
  backgroundBlur: number; // 0..100
  backgroundFeather: number; // 0..100
  customBackgroundUrl: string | null;
  arPropId: ArPropId;
  particleId: ParticleId;
  particleIntensity: number; // 0..100
  stickers: StickerItem[];
  showMeshOverlay: boolean;
  mirror: boolean;
}

export interface SavedPreset {
  id: string;
  name: string;
  createdAt: number;
  reasoning?: string;
  statePatch: Partial<StudioState>;
}

export interface GalleryItem {
  id: string;
  kind: 'photo' | 'video';
  name: string;
  mimeType: string;
  blob: Blob;
  thumbnailDataUrl: string;
  createdAt: number;
  width: number;
  height: number;
  durationSec?: number;
  filterName: string;
}

export interface AIStyleRecipe {
  lookName: string;
  reasoning: string;
  filterId: string;
  filterIntensity: number;
  customGrade: CustomGrade;
  beauty: Pick<BeautySettings, 'smooth' | 'brighten' | 'glow' | 'evenTone' | 'eyeBrighten' | 'teethWhiten'>;
  makeup: Pick<
    MakeupSettings,
    | 'lipEnabled'
    | 'lipColor'
    | 'lipOpacity'
    | 'lipFinish'
    | 'blushEnabled'
    | 'blushColor'
    | 'blushOpacity'
    | 'eyeshadowEnabled'
    | 'eyeshadowColor'
    | 'eyeshadowOpacity'
    | 'highlighterEnabled'
    | 'highlighterOpacity'
  >;
  backgroundId: string;
  backgroundBlur: number;
  particleId: ParticleId;
  arPropId: ArPropId;
}

export interface NormalizedPoint {
  x: number;
  y: number;
  z: number;
}

export interface FaceDetectionResult {
  landmarks: NormalizedPoint[];
  smile: number;
  mouthOpen: number;
  leftBlink: number;
  rightBlink: number;
  browRaise: number;
}
