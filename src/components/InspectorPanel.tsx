import { useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ImagePlus,
  Loader2,
  Palette,
  RotateCw,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  AI_PROMPT_SUGGESTIONS,
  AR_PROPS,
  BACKGROUND_PRESETS,
  BLUSH_SHADES,
  EYESHADOW_SHADES,
  FILTER_CATEGORIES,
  FILTER_PRESETS,
  FREEFORM_STICKERS,
  IRIS_SHADES,
  LIP_SHADES,
  PARTICLE_OPTIONS,
} from '../data/presets';
import type {
  AIStyleRecipe,
  FilterCategory,
  InspectorTab,
  LipFinish,
  SavedPreset,
  StickerItem,
  StudioState,
} from '../types/studio';
import { SliderRow } from './SliderRow';

interface InspectorPanelProps {
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  state: StudioState;
  onUpdateState: (updater: (prev: StudioState) => StudioState, pushHistory?: boolean) => void;
  onCommitHistory: () => void;
  savedPresets: SavedPreset[];
  onApplyPreset: (preset: SavedPreset) => void;
  onDeletePreset: (id: string) => void;
  onRunAiStyle: (mode: 'analyze' | 'prompt', prompt: string) => Promise<AIStyleRecipe | null>;
  aiLoading: boolean;
  aiError: string | null;
  lastAiRecipe: AIStyleRecipe | null;
  onSaveAiRecipe: (recipe: AIStyleRecipe) => void;
  onApplyAiRecipe: (recipe: AIStyleRecipe) => void;
  compactMobile?: boolean;
}

const TABS: Array<{ id: InspectorTab; label: string; icon: typeof SlidersHorizontal }> = [
  { id: 'filters', label: 'Filters', icon: Sparkles },
  { id: 'beauty', label: 'Beauty', icon: SlidersHorizontal },
  { id: 'makeup', label: 'Makeup', icon: Palette },
  { id: 'backdrop', label: 'Backdrop', icon: ImagePlus },
  { id: 'stickers', label: 'Stickers', icon: Smile },
  { id: 'ai', label: 'AI', icon: Wand2 },
];

export function InspectorPanel({
  activeTab,
  onChangeTab,
  state,
  onUpdateState,
  onCommitHistory,
  savedPresets,
  onApplyPreset,
  onDeletePreset,
  onRunAiStyle,
  aiLoading,
  aiError,
  lastAiRecipe,
  onSaveAiRecipe,
  onApplyAiRecipe,
  compactMobile = false,
}: InspectorPanelProps) {
  const [category, setCategory] = useState<FilterCategory>('all');
  const [textDraft, setTextDraft] = useState('');
  const [textColor, setTextColor] = useState('#ffffff');
  const [aiPrompt, setAiPrompt] = useState('');
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(null);
  const bgUploadRef = useRef<HTMLInputElement>(null);

  const visibleFilters =
    category === 'all'
      ? FILTER_PRESETS
      : FILTER_PRESETS.filter((f) => f.category === category);

  const activeFilter = FILTER_PRESETS.find((f) => f.id === state.filterId) || FILTER_PRESETS[0];

  const addSticker = (kind: 'emoji' | 'text', content: string) => {
    const id = `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const next: StickerItem = {
      id,
      kind,
      content,
      x: 0.5 + (Math.random() - 0.5) * 0.14,
      y: kind === 'text' ? 0.8 : 0.34 + (Math.random() - 0.5) * 0.12,
      scale: 1,
      rotation: 0,
      color: kind === 'text' ? textColor : undefined,
      fontWeight: kind === 'text' ? 'bold' : undefined,
    };
    onUpdateState((prev) => ({ ...prev, stickers: [...prev.stickers, next] }), true);
    setSelectedStickerId(id);
  };

  const selectedSticker = state.stickers.find((s) => s.id === selectedStickerId) || state.stickers[state.stickers.length - 1];

  return (
    <aside
      className={`flex flex-col bg-[#111317] ${
        compactMobile ? 'h-full' : 'w-full lg:w-[368px] shrink-0 border-l border-white/[0.08] h-full min-h-0'
      }`}
    >
      {/* Inspector Tab Bar */}
      <div className="shrink-0 grid grid-cols-6 border-b border-white/[0.08] bg-[#0F1115]">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onChangeTab(t.id)}
              className={`relative flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition-colors cursor-pointer min-h-[52px] ${
                active ? 'text-white bg-white/[0.04]' : 'text-[#8C94A2] hover:text-[#E2E6EC]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">{t.label}</span>
              {active && <span className="absolute bottom-0 inset-x-2 h-[2px] bg-[#F43F5E] rounded-full" />}
            </button>
          );
        })}
      </div>

      {/* Scrollable Tab Body */}
      <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-4 space-y-5" onPointerUp={onCommitHistory}>
        {activeTab === 'filters' && (
          <>
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-white">{activeFilter.name}</h2>
                <span className="text-xs text-[#98A0AD] truncate">{visibleFilters.length} looks</span>
              </div>
              <SliderRow
                label="Filter Intensity"
                value={state.filterIntensity}
                onChange={(v) => onUpdateState((prev) => ({ ...prev, filterIntensity: v }), false)}
              />
            </div>

            {/* Category filter strip */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {FILTER_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer min-h-[34px] ${
                    category === cat.id
                      ? 'bg-[#F43F5E] text-white'
                      : 'bg-[#181B21] text-[#A2AAB6] hover:text-white border border-white/[0.06]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Saved custom AI presets */}
            {savedPresets.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#CBD2DC]">Saved AI Looks</span>
                </div>
                <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                  {savedPresets.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-lg bg-[#1A1D24] border border-white/[0.08] shrink-0"
                    >
                      <button
                        type="button"
                        onClick={() => onApplyPreset(p)}
                        className="text-xs font-medium text-white hover:text-rose-300 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {p.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePreset(p.id)}
                        className="p-1 text-[#8C94A2] hover:text-rose-400 cursor-pointer"
                        aria-label={`Delete ${p.name}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Filter Grid */}
            <div className="grid grid-cols-3 gap-2.5">
              {visibleFilters.map((preset) => {
                const selected = state.filterId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onUpdateState(
                        (prev) => ({
                          ...prev,
                          filterId: preset.id,
                          filterIntensity: prev.filterId === preset.id ? prev.filterIntensity : 85,
                        }),
                        true
                      )
                    }
                    className={`group flex flex-col gap-1.5 rounded-xl p-1.5 text-left transition-all cursor-pointer border ${
                      selected
                        ? 'bg-white/[0.07] border-[#F43F5E]'
                        : 'bg-[#171A20] border-white/[0.06] hover:border-white/[0.16]'
                    }`}
                    title={preset.description}
                  >
                    <div
                      className="relative aspect-[4/3] w-full rounded-lg overflow-hidden"
                      style={{ background: preset.swatch }}
                    >
                      {selected && (
                        <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#F43F5E] text-white flex items-center justify-center">
                          <Check className="w-3 h-3" />
                        </div>
                      )}
                    </div>
                    <span className={`text-[11px] font-medium truncate px-0.5 ${selected ? 'text-white' : 'text-[#CBD2DC]'}`}>
                      {preset.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {activeTab === 'beauty' && (
          <div className="space-y-5">
            <div className="space-y-3.5" onPointerUp={onCommitHistory}>
              <h2 className="font-display text-sm font-semibold text-white">Skin Enhancement</h2>
              <SliderRow
                label="Skin Smooth"
                value={state.beauty.smooth}
                onChange={(v) => onUpdateState((p) => ({ ...p, beauty: { ...p.beauty, smooth: v } }), false)}
              />
              <SliderRow
                label="Face Brighten"
                value={state.beauty.brighten}
                onChange={(v) => onUpdateState((p) => ({ ...p, beauty: { ...p.beauty, brighten: v } }), false)}
              />
              <SliderRow
                label="Soft Glow"
                value={state.beauty.glow}
                onChange={(v) => onUpdateState((p) => ({ ...p, beauty: { ...p.beauty, glow: v } }), false)}
              />
              <SliderRow
                label="Even Skin Tone"
                value={state.beauty.evenTone}
                onChange={(v) => onUpdateState((p) => ({ ...p, beauty: { ...p.beauty, evenTone: v } }), false)}
              />
              <SliderRow
                label="Eye Brighten"
                value={state.beauty.eyeBrighten}
                onChange={(v) => onUpdateState((p) => ({ ...p, beauty: { ...p.beauty, eyeBrighten: v } }), false)}
              />
              <SliderRow
                label="Teeth Whiten"
                value={state.beauty.teethWhiten}
                onChange={(v) => onUpdateState((p) => ({ ...p, beauty: { ...p.beauty, teethWhiten: v } }), false)}
              />
              <SliderRow
                label="Sculpt Contour"
                value={state.beauty.contour}
                onChange={(v) => onUpdateState((p) => ({ ...p, beauty: { ...p.beauty, contour: v } }), false)}
              />
              <SliderRow
                label="Skin Warmth"
                value={state.beauty.warmth}
                min={-50}
                max={50}
                suffix=""
                onChange={(v) => onUpdateState((p) => ({ ...p, beauty: { ...p.beauty, warmth: v } }), false)}
              />
            </div>

            <div className="pt-4 border-t border-white/[0.08] space-y-3.5" onPointerUp={onCommitHistory}>
              <h2 className="font-display text-sm font-semibold text-white">Fine Color Grade</h2>
              <SliderRow
                label="Exposure"
                value={state.customGrade.brightness}
                min={-30}
                max={30}
                suffix=""
                onChange={(v) => onUpdateState((p) => ({ ...p, customGrade: { ...p.customGrade, brightness: v } }), false)}
              />
              <SliderRow
                label="Contrast"
                value={state.customGrade.contrast}
                min={-30}
                max={30}
                suffix=""
                onChange={(v) => onUpdateState((p) => ({ ...p, customGrade: { ...p.customGrade, contrast: v } }), false)}
              />
              <SliderRow
                label="Saturation"
                value={state.customGrade.saturation}
                min={-50}
                max={50}
                suffix=""
                onChange={(v) => onUpdateState((p) => ({ ...p, customGrade: { ...p.customGrade, saturation: v } }), false)}
              />
              <SliderRow
                label="Fade"
                value={state.customGrade.fade}
                max={40}
                onChange={(v) => onUpdateState((p) => ({ ...p, customGrade: { ...p.customGrade, fade: v } }), false)}
              />
              <SliderRow
                label="Vignette"
                value={state.customGrade.vignette}
                max={60}
                onChange={(v) => onUpdateState((p) => ({ ...p, customGrade: { ...p.customGrade, vignette: v } }), false)}
              />
              <SliderRow
                label="Film Grain"
                value={state.customGrade.grain}
                max={40}
                onChange={(v) => onUpdateState((p) => ({ ...p, customGrade: { ...p.customGrade, grain: v } }), false)}
              />
            </div>
          </div>
        )}

        {activeTab === 'makeup' && (
          <div className="space-y-5">
            {/* Lips */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Lipstick</h3>
                <button
                  type="button"
                  onClick={() => onUpdateState((p) => ({ ...p, makeup: { ...p.makeup, lipEnabled: !p.makeup.lipEnabled } }), true)}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    state.makeup.lipEnabled ? 'bg-[#F43F5E] text-white' : 'bg-[#1B1E24] text-[#98A0AD]'
                  }`}
                >
                  {state.makeup.lipEnabled ? 'On' : 'Off'}
                </button>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {LIP_SHADES.map((s) => (
                  <button
                    key={s.hex}
                    type="button"
                    onClick={() =>
                      onUpdateState((p) => ({ ...p, makeup: { ...p.makeup, lipEnabled: true, lipColor: s.hex } }), true)
                    }
                    className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                      state.makeup.lipEnabled && state.makeup.lipColor === s.hex
                        ? 'border-white scale-110'
                        : 'border-transparent hover:scale-105'
                    }`}
                    style={{ backgroundColor: s.hex }}
                    title={s.name}
                    aria-label={s.name}
                  />
                ))}
              </div>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#171A20]">
                {(['sheer', 'matte', 'gloss'] as LipFinish[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => onUpdateState((p) => ({ ...p, makeup: { ...p.makeup, lipEnabled: true, lipFinish: f } }), true)}
                    className={`py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
                      state.makeup.lipFinish === f ? 'bg-white/12 text-white' : 'text-[#8C94A2] hover:text-white'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <SliderRow
                label="Opacity"
                value={state.makeup.lipOpacity}
                onChange={(v) => onUpdateState((p) => ({ ...p, makeup: { ...p.makeup, lipEnabled: true, lipOpacity: v } }), false)}
              />
            </section>

            {/* Blush */}
            <section className="pt-4 border-t border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Cheek Blush</h3>
                <button
                  type="button"
                  onClick={() => onUpdateState((p) => ({ ...p, makeup: { ...p.makeup, blushEnabled: !p.makeup.blushEnabled } }), true)}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    state.makeup.blushEnabled ? 'bg-[#F43F5E] text-white' : 'bg-[#1B1E24] text-[#98A0AD]'
                  }`}
                >
                  {state.makeup.blushEnabled ? 'On' : 'Off'}
                </button>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {BLUSH_SHADES.map((s) => (
                  <button
                    key={s.hex}
                    type="button"
                    onClick={() =>
                      onUpdateState((p) => ({ ...p, makeup: { ...p.makeup, blushEnabled: true, blushColor: s.hex } }), true)
                    }
                    className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                      state.makeup.blushEnabled && state.makeup.blushColor === s.hex
                        ? 'border-white scale-110'
                        : 'border-transparent hover:scale-105'
                    }`}
                    style={{ backgroundColor: s.hex }}
                    title={s.name}
                    aria-label={s.name}
                  />
                ))}
              </div>
              <SliderRow
                label="Intensity"
                value={state.makeup.blushOpacity}
                onChange={(v) => onUpdateState((p) => ({ ...p, makeup: { ...p.makeup, blushEnabled: true, blushOpacity: v } }), false)}
              />
            </section>

            {/* Eyeshadow */}
            <section className="pt-4 border-t border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Eyeshadow</h3>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateState((p) => ({ ...p, makeup: { ...p.makeup, eyeshadowEnabled: !p.makeup.eyeshadowEnabled } }), true)
                  }
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    state.makeup.eyeshadowEnabled ? 'bg-[#F43F5E] text-white' : 'bg-[#1B1E24] text-[#98A0AD]'
                  }`}
                >
                  {state.makeup.eyeshadowEnabled ? 'On' : 'Off'}
                </button>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {EYESHADOW_SHADES.map((s) => (
                  <button
                    key={s.hex}
                    type="button"
                    onClick={() =>
                      onUpdateState((p) => ({ ...p, makeup: { ...p.makeup, eyeshadowEnabled: true, eyeshadowColor: s.hex } }), true)
                    }
                    className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                      state.makeup.eyeshadowEnabled && state.makeup.eyeshadowColor === s.hex
                        ? 'border-white scale-110'
                        : 'border-transparent hover:scale-105'
                    }`}
                    style={{ backgroundColor: s.hex }}
                    title={s.name}
                    aria-label={s.name}
                  />
                ))}
              </div>
              <SliderRow
                label="Intensity"
                value={state.makeup.eyeshadowOpacity}
                onChange={(v) =>
                  onUpdateState((p) => ({ ...p, makeup: { ...p.makeup, eyeshadowEnabled: true, eyeshadowOpacity: v } }), false)
                }
              />
            </section>

            {/* Color Contacts */}
            <section className="pt-4 border-t border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Eye Color</h3>
                <button
                  type="button"
                  onClick={() => onUpdateState((p) => ({ ...p, makeup: { ...p.makeup, irisEnabled: !p.makeup.irisEnabled } }), true)}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    state.makeup.irisEnabled ? 'bg-[#F43F5E] text-white' : 'bg-[#1B1E24] text-[#98A0AD]'
                  }`}
                >
                  {state.makeup.irisEnabled ? 'On' : 'Off'}
                </button>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {IRIS_SHADES.map((s) => (
                  <button
                    key={s.hex}
                    type="button"
                    onClick={() =>
                      onUpdateState((p) => ({ ...p, makeup: { ...p.makeup, irisEnabled: true, irisColor: s.hex } }), true)
                    }
                    className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                      state.makeup.irisEnabled && state.makeup.irisColor === s.hex
                        ? 'border-white scale-110'
                        : 'border-transparent hover:scale-105'
                    }`}
                    style={{ backgroundColor: s.hex }}
                    title={s.name}
                    aria-label={s.name}
                  />
                ))}
              </div>
              <SliderRow
                label="Tint Strength"
                value={state.makeup.irisOpacity}
                onChange={(v) =>
                  onUpdateState((p) => ({ ...p, makeup: { ...p.makeup, irisEnabled: true, irisOpacity: v } }), false)
                }
              />
            </section>

            {/* Liner, Brows, Highlighter */}
            <section className="pt-4 border-t border-white/[0.08] space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateState((p) => ({ ...p, makeup: { ...p.makeup, eyelinerEnabled: !p.makeup.eyelinerEnabled } }), true)
                  }
                  className={`py-2 px-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    state.makeup.eyelinerEnabled
                      ? 'bg-rose-500/15 border-[#F43F5E] text-white'
                      : 'bg-[#171A20] border-white/[0.08] text-[#98A0AD]'
                  }`}
                >
                  Eyeliner
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateState((p) => ({ ...p, makeup: { ...p.makeup, browEnabled: !p.makeup.browEnabled } }), true)}
                  className={`py-2 px-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    state.makeup.browEnabled
                      ? 'bg-rose-500/15 border-[#F43F5E] text-white'
                      : 'bg-[#171A20] border-white/[0.08] text-[#98A0AD]'
                  }`}
                >
                  Brow Fill
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateState(
                      (p) => ({ ...p, makeup: { ...p.makeup, highlighterEnabled: !p.makeup.highlighterEnabled } }),
                      true
                    )
                  }
                  className={`py-2 px-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    state.makeup.highlighterEnabled
                      ? 'bg-rose-500/15 border-[#F43F5E] text-white'
                      : 'bg-[#171A20] border-white/[0.08] text-[#98A0AD]'
                  }`}
                >
                  Highlight
                </button>
              </div>
              {state.makeup.highlighterEnabled && (
                <SliderRow
                  label="Highlighter Glow"
                  value={state.makeup.highlighterOpacity}
                  onChange={(v) =>
                    onUpdateState((p) => ({ ...p, makeup: { ...p.makeup, highlighterOpacity: v } }), false)
                  }
                />
              )}
            </section>
          </div>
        )}

        {activeTab === 'backdrop' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-semibold text-white">Virtual Background</h2>
                <p className="text-xs text-[#98A0AD] mt-0.5">AI subject segmentation cuts you out smoothly</p>
              </div>
              <button
                type="button"
                onClick={() => bgUploadRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1B1E24] hover:bg-[#252932] border border-white/[0.08] text-xs font-medium text-white cursor-pointer shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload
              </button>
              <input
                ref={bgUploadRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const url = URL.createObjectURL(file);
                  onUpdateState((p) => ({ ...p, backgroundId: 'custom', customBackgroundUrl: url }), true);
                  e.target.value = '';
                }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {BACKGROUND_PRESETS.map((bg) => {
                const selected = state.backgroundId === bg.id;
                const isImg = bg.kind === 'image';
                return (
                  <button
                    key={bg.id}
                    type="button"
                    onClick={() => onUpdateState((p) => ({ ...p, backgroundId: bg.id }), true)}
                    className={`flex flex-col gap-1.5 rounded-xl p-1.5 border text-left transition-all cursor-pointer ${
                      selected
                        ? 'bg-white/[0.07] border-[#F43F5E]'
                        : 'bg-[#171A20] border-white/[0.06] hover:border-white/[0.16]'
                    }`}
                  >
                    <div
                      className="relative aspect-[16/10] w-full rounded-lg overflow-hidden bg-[#1D2026]"
                      style={!isImg ? { background: bg.preview } : undefined}
                    >
                      {isImg && (
                        <img
                          src={bg.preview}
                          alt={bg.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      )}
                      {selected && (
                        <div className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#F43F5E] text-white flex items-center justify-center">
                          <Check className="w-2.5 h-2.5" />
                        </div>
                      )}
                    </div>
                    <span className="text-[11px] font-medium text-[#CBD2DC] truncate px-0.5">{bg.name}</span>
                  </button>
                );
              })}

              {state.customBackgroundUrl && (
                <button
                  type="button"
                  onClick={() => onUpdateState((p) => ({ ...p, backgroundId: 'custom' }), true)}
                  className={`flex flex-col gap-1.5 rounded-xl p-1.5 border text-left transition-all cursor-pointer ${
                    state.backgroundId === 'custom'
                      ? 'bg-white/[0.07] border-[#F43F5E]'
                      : 'bg-[#171A20] border-white/[0.06]'
                  }`}
                >
                  <div className="relative aspect-[16/10] w-full rounded-lg overflow-hidden">
                    <img src={state.customBackgroundUrl} alt="Custom backdrop" className="w-full h-full object-cover" />
                  </div>
                  <span className="text-[11px] font-medium text-[#CBD2DC] truncate px-0.5">Custom</span>
                </button>
              )}
            </div>

            {state.backgroundId !== 'none' && (
              <div className="pt-4 border-t border-white/[0.08] space-y-3.5" onPointerUp={onCommitHistory}>
                <SliderRow
                  label="Background Blur"
                  value={state.backgroundBlur}
                  onChange={(v) => onUpdateState((p) => ({ ...p, backgroundBlur: v }), false)}
                />
                <SliderRow
                  label="Edge Softness"
                  value={state.backgroundFeather}
                  onChange={(v) => onUpdateState((p) => ({ ...p, backgroundFeather: v }), false)}
                />
              </div>
            )}
          </div>
        )}

        {activeTab === 'stickers' && (
          <div className="space-y-5">
            {/* Face-tracked AR Props */}
            <section className="space-y-2.5">
              <h2 className="font-display text-sm font-semibold text-white">Face-Tracked AR Props</h2>
              <div className="grid grid-cols-3 gap-2">
                {AR_PROPS.map((prop) => {
                  const selected = state.arPropId === prop.id;
                  return (
                    <button
                      key={prop.id}
                      type="button"
                      onClick={() => onUpdateState((p) => ({ ...p, arPropId: prop.id }), true)}
                      className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1.5 rounded-xl border text-center transition-colors cursor-pointer min-h-[58px] ${
                        selected
                          ? 'bg-rose-500/15 border-[#F43F5E] text-white'
                          : 'bg-[#171A20] border-white/[0.06] text-[#CBD2DC] hover:border-white/[0.16]'
                      }`}
                    >
                      <span className="text-lg leading-none">{prop.glyph}</span>
                      <span className="text-[11px] font-medium truncate w-full">{prop.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Animated Particles */}
            <section className="pt-4 border-t border-white/[0.08] space-y-3">
              <h3 className="text-sm font-semibold text-white">Animated Effects</h3>
              <div className="grid grid-cols-4 gap-1.5">
                {PARTICLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateState((p) => ({ ...p, particleId: opt.id }), true)}
                    className={`py-2 px-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer truncate ${
                      state.particleId === opt.id
                        ? 'bg-[#F43F5E] border-[#F43F5E] text-white'
                        : 'bg-[#171A20] border-white/[0.06] text-[#A2AAB6] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {state.particleId !== 'none' && (
                <SliderRow
                  label="Density"
                  value={state.particleIntensity}
                  onChange={(v) => onUpdateState((p) => ({ ...p, particleIntensity: v }), false)}
                />
              )}
            </section>

            {/* Freeform stickers */}
            <section className="pt-4 border-t border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Draggable Stickers</h3>
                <span className="text-xs text-[#98A0AD]">Tap to add · drag on canvas</span>
              </div>
              <div className="grid grid-cols-8 gap-1.5">
                {FREEFORM_STICKERS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => addSticker('emoji', emoji)}
                    className="aspect-square rounded-lg bg-[#171A20] hover:bg-[#232730] border border-white/[0.06] flex items-center justify-center text-lg cursor-pointer transition-transform active:scale-95"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </section>

            {/* Text Overlay */}
            <section className="pt-4 border-t border-white/[0.08] space-y-2.5">
              <h3 className="text-sm font-semibold text-white">Add Text Caption</h3>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={textDraft}
                  onChange={(e) => setTextDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && textDraft.trim()) {
                      addSticker('text', textDraft.trim());
                      setTextDraft('');
                    }
                  }}
                  placeholder="Write caption..."
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#171A20] border border-white/[0.08] text-sm text-white placeholder-[#6D7584] focus:outline-none focus:border-[#F43F5E]"
                />
                <input
                  type="color"
                  value={textColor}
                  onChange={(e) => setTextColor(e.target.value)}
                  className="w-10 h-10 rounded-lg border border-white/[0.08] bg-transparent cursor-pointer shrink-0"
                  aria-label="Text color"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!textDraft.trim()) return;
                    addSticker('text', textDraft.trim());
                    setTextDraft('');
                  }}
                  className="px-3.5 py-2 rounded-lg bg-[#F43F5E] hover:bg-[#E11D48] text-white text-xs font-medium cursor-pointer shrink-0"
                >
                  Add
                </button>
              </div>
            </section>

            {/* Selected sticker controls */}
            {selectedSticker && (
              <section className="pt-4 border-t border-white/[0.08] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#CBD2DC] truncate">
                    Active Layer: {selectedSticker.content}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateState(
                          (p) => ({
                            ...p,
                            stickers: p.stickers.map((s) =>
                              s.id === selectedSticker.id ? { ...s, rotation: s.rotation + Math.PI / 12 } : s
                            ),
                          }),
                          true
                        )
                      }
                      className="p-1.5 rounded-md bg-[#1B1E24] text-[#CBD2DC] hover:text-white cursor-pointer"
                      aria-label="Rotate sticker"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateState(
                          (p) => ({
                            ...p,
                            stickers: p.stickers.filter((s) => s.id !== selectedSticker.id),
                          }),
                          true
                        )
                      }
                      className="p-1.5 rounded-md bg-[#1B1E24] text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                      aria-label="Remove sticker"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <SliderRow
                  label="Scale"
                  value={Math.round(selectedSticker.scale * 100)}
                  min={40}
                  max={240}
                  onChange={(v) =>
                    onUpdateState(
                      (p) => ({
                        ...p,
                        stickers: p.stickers.map((s) =>
                          s.id === selectedSticker.id ? { ...s, scale: v / 100 } : s
                        ),
                      }),
                      false
                    )
                  }
                />
              </section>
            )}
          </div>
        )}

        {activeTab === 'ai' && (
          <div className="space-y-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-white">AI Look Designer</h2>
              <p className="text-xs text-[#98A0AD] mt-1 leading-relaxed">
                Analyze your current portrait lighting or describe any style to generate a custom filter, beauty retouch, and makeup recipe.
              </p>
            </div>

            <button
              type="button"
              disabled={aiLoading}
              onClick={() => onRunAiStyle('analyze', aiPrompt)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F43F5E] hover:bg-[#E11D48] disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer min-h-[44px]"
            >
              {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              {aiLoading ? 'Designing look...' : 'Analyze & Style My Portrait'}
            </button>

            <div className="space-y-2">
              <label className="text-xs font-medium text-[#CBD2DC] block">Or describe a vibe</label>
              <textarea
                rows={3}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="e.g. Moody 90s cinema rain glow with plum lips..."
                className="w-full rounded-xl bg-[#171A20] border border-white/[0.08] p-3 text-sm text-white placeholder-[#6D7584] focus:outline-none focus:border-[#F43F5E] resize-none"
              />
              <button
                type="button"
                disabled={aiLoading || !aiPrompt.trim()}
                onClick={() => onRunAiStyle('prompt', aiPrompt)}
                className="w-full py-2.5 rounded-xl bg-[#1B1E24] hover:bg-[#252932] disabled:opacity-50 border border-white/[0.08] text-white text-xs font-medium transition-colors cursor-pointer min-h-[40px]"
              >
                Generate Custom Look
              </button>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs text-[#8C94A2]">Quick ideas</span>
              <div className="flex flex-wrap gap-1.5">
                {AI_PROMPT_SUGGESTIONS.slice(0, 4).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setAiPrompt(s);
                      onRunAiStyle('prompt', s);
                    }}
                    className="text-left text-[11px] px-2.5 py-1.5 rounded-lg bg-[#171A20] hover:bg-[#22262F] border border-white/[0.06] text-[#CBD2DC] transition-colors cursor-pointer"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {aiError && (
              <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-xl p-3 leading-relaxed">
                {aiError}
              </div>
            )}

            {lastAiRecipe && (
              <div className="rounded-xl bg-[#171A20] border border-white/[0.1] p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-white">{lastAiRecipe.lookName}</div>
                    <p className="text-xs text-[#98A0AD] mt-1 leading-relaxed">{lastAiRecipe.reasoning}</p>
                  </div>
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onApplyAiRecipe(lastAiRecipe)}
                    className="flex-1 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-medium cursor-pointer"
                  >
                    Re-apply
                  </button>
                  <button
                    type="button"
                    onClick={() => onSaveAiRecipe(lastAiRecipe)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#F43F5E]/15 hover:bg-[#F43F5E]/25 text-rose-200 text-xs font-medium cursor-pointer"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    Save
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
