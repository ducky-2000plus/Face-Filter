import { useState } from 'react';
import { ArrowRight, Bookmark, Loader2, Wand2 } from 'lucide-react';
import { AI_PROMPT_SUGGESTIONS } from '../data/presets';
import type { AIStyleRecipe, SavedPreset } from '../types/studio';

interface AILookViewProps {
  onRunAiStyle: (mode: 'analyze' | 'prompt', prompt: string) => Promise<AIStyleRecipe | null>;
  aiLoading: boolean;
  aiError: string | null;
  lastAiRecipe: AIStyleRecipe | null;
  onApplyAndOpenStudio: (recipe: AIStyleRecipe) => void;
  onSaveAiRecipe: (recipe: AIStyleRecipe) => void;
  savedPresets: SavedPreset[];
  onApplyPresetAndOpen: (preset: SavedPreset) => void;
}

export function AILookView({
  onRunAiStyle,
  aiLoading,
  aiError,
  lastAiRecipe,
  onApplyAndOpenStudio,
  onSaveAiRecipe,
  savedPresets,
  onApplyPresetAndOpen,
}: AILookViewProps) {
  const [prompt, setPrompt] = useState('');

  return (
    <div className="flex-1 overflow-y-auto studio-scroll bg-[#0B0C0E] px-4 sm:px-8 py-8 sm:py-12">
      <div className="max-w-3xl mx-auto space-y-8">
        <div className="space-y-2">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-white [text-wrap:balance]">
            Design a custom look for your face and lighting
          </h1>
          <p className="text-sm sm:text-base text-[#98A0AD] max-w-2xl leading-relaxed">
            Let Lumina analyze your active camera frame or uploaded portrait to harmonize filter grading, skin retouching, makeup hues, and backdrop depth automatically.
          </p>
        </div>

        <div className="rounded-2xl bg-[#131519] border border-white/[0.08] p-5 sm:p-6 space-y-5">
          <textarea
            rows={4}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe any aesthetic, lighting mood, film stock, or fantasy concept..."
            className="w-full rounded-xl bg-[#0B0C0E] border border-white/[0.08] p-4 text-sm sm:text-base text-white placeholder-[#6D7584] focus:outline-none focus:border-[#F43F5E] resize-none"
          />

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              disabled={aiLoading || !prompt.trim()}
              onClick={() => onRunAiStyle('prompt', prompt)}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#F43F5E] hover:bg-[#E11D48] disabled:opacity-50 text-white text-sm font-medium transition-colors cursor-pointer min-h-[46px]"
            >
              {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              {aiLoading ? 'Designing recipe...' : 'Generate From Description'}
            </button>

            <button
              type="button"
              disabled={aiLoading}
              onClick={() => onRunAiStyle('analyze', prompt)}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#1B1E24] hover:bg-[#252932] disabled:opacity-50 border border-white/[0.08] text-white text-sm font-medium transition-colors cursor-pointer min-h-[46px] whitespace-nowrap"
            >
              Analyze Current Frame
            </button>
          </div>

          <div className="pt-2 space-y-2">
            <div className="text-xs text-[#8C94A2]">Inspiration prompts</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {AI_PROMPT_SUGGESTIONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    setPrompt(item);
                    onRunAiStyle('prompt', item);
                  }}
                  className="text-left px-3.5 py-2.5 rounded-xl bg-[#191C22] hover:bg-[#22262E] border border-white/[0.06] text-xs sm:text-sm text-[#D1D7E0] transition-colors cursor-pointer"
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          {aiError && (
            <div className="text-sm text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-xl px-4 py-3">
              {aiError}
            </div>
          )}
        </div>

        {lastAiRecipe && (
          <div className="rounded-2xl bg-[#131519] border border-white/[0.12] p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display text-xl font-semibold text-white">{lastAiRecipe.lookName}</h2>
                <p className="text-sm text-[#98A0AD] leading-relaxed">{lastAiRecipe.reasoning}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onSaveAiRecipe(lastAiRecipe)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B1E24] hover:bg-[#252932] border border-white/[0.08] text-white text-sm font-medium cursor-pointer min-h-[42px]"
                >
                  <Bookmark className="w-4 h-4" />
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => onApplyAndOpenStudio(lastAiRecipe)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F43F5E] hover:bg-[#E11D48] text-white text-sm font-medium cursor-pointer min-h-[42px]"
                >
                  Open in Studio
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-white/[0.08] text-xs">
              <div>
                <div className="text-[#8C94A2]">Base Filter</div>
                <div className="text-white font-medium mt-0.5 capitalize">{lastAiRecipe.filterId.replace('-', ' ')}</div>
              </div>
              <div>
                <div className="text-[#8C94A2]">Intensity</div>
                <div className="text-white font-mono tabular-nums mt-0.5">{Math.round(lastAiRecipe.filterIntensity)}%</div>
              </div>
              <div>
                <div className="text-[#8C94A2]">Lipstick</div>
                <div className="flex items-center gap-1.5 text-white mt-0.5">
                  {lastAiRecipe.makeup.lipEnabled ? (
                    <>
                      <span
                        className="w-3 h-3 rounded-full border border-white/20 shrink-0"
                        style={{ backgroundColor: lastAiRecipe.makeup.lipColor }}
                      />
                      <span className="capitalize">{lastAiRecipe.makeup.lipFinish}</span>
                    </>
                  ) : (
                    <span className="text-[#8C94A2]">Natural</span>
                  )}
                </div>
              </div>
              <div>
                <div className="text-[#8C94A2]">Backdrop</div>
                <div className="text-white font-medium mt-0.5 capitalize">{lastAiRecipe.backgroundId.replace('bg-', '').replace('-', ' ')}</div>
              </div>
            </div>
          </div>
        )}

        {savedPresets.length > 0 && (
          <div className="space-y-3">
            <h2 className="font-display text-lg font-semibold text-white">Your Saved Custom Looks</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {savedPresets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onApplyPresetAndOpen(p)}
                  className="rounded-xl bg-[#131519] hover:bg-[#191C22] border border-white/[0.08] p-4 text-left transition-colors cursor-pointer space-y-1"
                >
                  <div className="text-sm font-semibold text-white">{p.name}</div>
                  {p.reasoning && <p className="text-xs text-[#98A0AD] line-clamp-2">{p.reasoning}</p>}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
