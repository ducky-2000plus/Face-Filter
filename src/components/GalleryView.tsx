import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Play,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { GalleryItem } from '../types/studio';

interface DeviceMediaEntry {
  id: string;
  file: File;
  url: string;
  kind: 'photo' | 'video';
  name: string;
  sizeLabel: string;
}

interface GalleryViewProps {
  items: GalleryItem[];
  onDeleteItem: (id: string) => void;
  onOpenCaptureInStudio: (item: GalleryItem) => void;
  onOpenDeviceFile: (file: File) => void;
  onDownloadItem: (item: GalleryItem) => void;
  onSwitchToCamera: () => void;
}

function formatDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec)) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function GalleryView({
  items,
  onDeleteItem,
  onOpenCaptureInStudio,
  onOpenDeviceFile,
  onDownloadItem,
  onSwitchToCamera,
}: GalleryViewProps) {
  const [tab, setTab] = useState<'captures' | 'device'>('captures');
  const [filterKind, setFilterKind] = useState<'all' | 'photo' | 'video'>('all');
  const [deviceMedia, setDeviceMedia] = useState<DeviceMediaEntry[]>([]);
  const [lightboxItem, setLightboxItem] = useState<GalleryItem | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!lightboxItem) {
      setLightboxUrl(null);
      return;
    }
    const url = URL.createObjectURL(lightboxItem.blob);
    setLightboxUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [lightboxItem]);

  useEffect(() => {
    return () => {
      deviceMedia.forEach((m) => URL.revokeObjectURL(m.url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredItems = useMemo(() => {
    if (filterKind === 'all') return items;
    return items.filter((i) => i.kind === filterKind);
  }, [items, filterKind]);

  const addFiles = (files: File[]) => {
    const valid = files.filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'));
    if (valid.length === 0) return;
    const entries: DeviceMediaEntry[] = valid.map((file) => ({
      id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 6)}`,
      file,
      url: URL.createObjectURL(file),
      kind: file.type.startsWith('video/') ? 'video' : 'photo',
      name: file.name,
      sizeLabel: formatBytes(file.size),
    }));
    setDeviceMedia((prev) => [...entries, ...prev]);
    setTab('device');
    setDeviceError(null);
  };

  const handleOpenDeviceFolder = async () => {
    setDeviceError(null);
    const win = window as Window & {
      showDirectoryPicker?: () => Promise<{
        values: () => AsyncIterable<{ kind: string; getFile?: () => Promise<File> }>;
      }>;
      showOpenFilePicker?: (opts: {
        multiple?: boolean;
        types?: Array<{ description: string; accept: Record<string, string[]> }>;
      }) => Promise<Array<{ getFile: () => Promise<File> }>>;
    };

    try {
      if (win.showDirectoryPicker) {
        const dir = await win.showDirectoryPicker();
        const collected: File[] = [];
        for await (const handle of dir.values()) {
          if (handle.kind === 'file' && handle.getFile) {
            const f = await handle.getFile();
            if (f.type.startsWith('image/') || f.type.startsWith('video/')) {
              collected.push(f);
            }
          }
          if (collected.length >= 60) break;
        }
        addFiles(collected);
        if (collected.length === 0) {
          setDeviceError('No images or videos were found inside that folder.');
        }
        return;
      }

      if (win.showOpenFilePicker) {
        const handles = await win.showOpenFilePicker({
          multiple: true,
          types: [
            {
              description: 'Photos and videos',
              accept: {
                'image/*': ['.png', '.jpg', '.jpeg', '.webp'],
                'video/*': ['.mp4', '.webm', '.mov'],
              },
            },
          ],
        });
        const files = await Promise.all(handles.map((h) => h.getFile()));
        addFiles(files);
        return;
      }

      fileInputRef.current?.click();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      // Embedded frames may block directory picker; smoothly fall back to file picker
      fileInputRef.current?.click();
    }
  };

  return (
    <div className="flex-1 overflow-y-auto studio-scroll bg-[#0B0C0E] px-4 sm:px-8 py-6 sm:py-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
              Media Gallery
            </h1>
            <p className="text-sm text-[#98A0AD] mt-1">
              {items.length} saved studio {items.length === 1 ? 'capture' : 'captures'} · Browse photos and videos directly from your device
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#131519] border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setTab('captures')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer min-h-[34px] ${
                  tab === 'captures' ? 'bg-white/10 text-white' : 'text-[#98A0AD] hover:text-white'
                }`}
              >
                Captures ({items.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('device')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer min-h-[34px] ${
                  tab === 'device' ? 'bg-white/10 text-white' : 'text-[#98A0AD] hover:text-white'
                }`}
              >
                Device Library ({deviceMedia.length})
              </button>
            </div>

            <button
              type="button"
              onClick={handleOpenDeviceFolder}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#1B1E24] hover:bg-[#252932] border border-white/[0.08] text-sm font-medium text-white transition-colors whitespace-nowrap cursor-pointer min-h-[42px]"
            >
              <FolderOpen className="w-4 h-4" />
              Grant Device Access
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              multiple
              className="hidden"
              onChange={(e) => {
                const list = e.target.files ? Array.from(e.target.files) : [];
                addFiles(list);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {deviceError && (
          <div className="text-sm text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-xl px-4 py-3">
            {deviceError}
          </div>
        )}

        {tab === 'captures' && (
          <div className="space-y-5">
            {items.length > 0 && (
              <div className="flex items-center gap-2">
                {(['all', 'photo', 'video'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setFilterKind(k)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap min-h-[36px] ${
                      filterKind === k
                        ? 'bg-[#F43F5E] text-white'
                        : 'bg-[#131519] text-[#98A0AD] hover:text-white border border-white/[0.06]'
                    }`}
                  >
                    {k === 'all' ? 'All Media' : k === 'photo' ? 'Photos' : 'Videos'}
                  </button>
                ))}
              </div>
            )}

            {filteredItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/[0.12] bg-[#131519]/60 py-16 px-6 text-center space-y-4">
                <div className="mx-auto w-12 h-12 rounded-xl bg-white/[0.05] flex items-center justify-center text-[#98A0AD]">
                  <Camera className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-medium text-white">No captures saved yet</h2>
                  <p className="text-sm text-[#98A0AD] max-w-md mx-auto">
                    Snap a photo or record a filtered video in the studio. Your finished creations save right here for quick re-editing and download.
                  </p>
                </div>
                <div className="flex items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={onSwitchToCamera}
                    className="px-4 py-2 rounded-lg bg-[#F43F5E] hover:bg-[#E11D48] text-white text-sm font-medium transition-colors cursor-pointer min-h-[42px]"
                  >
                    Open Studio
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 rounded-lg bg-[#1B1E24] hover:bg-[#252932] text-white text-sm font-medium border border-white/[0.08] transition-colors cursor-pointer min-h-[42px]"
                  >
                    Upload Media
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {filteredItems.map((item) => (
                  <div
                    key={item.id}
                    className="group rounded-xl overflow-hidden bg-[#131519] border border-white/[0.08] flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxItem(item)}
                      className="relative aspect-[3/4] w-full overflow-hidden bg-black cursor-pointer text-left"
                    >
                      <img
                        src={item.thumbnailDataUrl}
                        alt={item.name}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                      {item.kind === 'video' && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                          <div className="w-10 h-10 rounded-full bg-black/70 text-white flex items-center justify-center">
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          </div>
                        </div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-3">
                        <div className="text-xs font-medium text-white truncate">{item.filterName}</div>
                        <div className="text-[11px] text-white/75 font-mono tabular-nums mt-0.5">
                          {item.kind === 'video' ? `Video · ${formatDuration(item.durationSec)}` : `${item.width}×${item.height}`}
                        </div>
                      </div>
                    </button>
                    <div className="p-2.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#98A0AD] truncate">{formatDate(item.createdAt)}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenCaptureInStudio(item)}
                          className="p-1.5 rounded-md text-[#CBD2DC] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                          title="Edit in Studio"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDownloadItem(item)}
                          className="p-1.5 rounded-md text-[#CBD2DC] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                          title="Download"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteItem(item.id)}
                          className="p-1.5 rounded-md text-[#98A0AD] hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'device' && (
          <div className="space-y-5">
            {deviceMedia.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/[0.12] bg-[#131519]/60 py-16 px-6 text-center space-y-4">
                <div className="mx-auto w-12 h-12 rounded-xl bg-white/[0.05] flex items-center justify-center text-[#98A0AD]">
                  <Upload className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-medium text-white">Access your device photos & videos</h2>
                  <p className="text-sm text-[#98A0AD] max-w-md mx-auto">
                    Select a folder or choose multiple photos and videos from your device. Files stay private in your browser and open directly inside Lumina Studio.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleOpenDeviceFolder}
                    className="px-4 py-2 rounded-lg bg-[#F43F5E] hover:bg-[#E11D48] text-white text-sm font-medium transition-colors cursor-pointer min-h-[42px]"
                  >
                    Allow Folder Access
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 rounded-lg bg-[#1B1E24] hover:bg-[#252932] text-white text-sm font-medium border border-white/[0.08] transition-colors cursor-pointer min-h-[42px]"
                  >
                    Select Files
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {deviceMedia.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => onOpenDeviceFile(entry.file)}
                    className="group rounded-xl overflow-hidden bg-[#131519] border border-white/[0.08] text-left cursor-pointer hover:border-white/20 transition-colors"
                  >
                    <div className="relative aspect-[3/4] w-full bg-black overflow-hidden">
                      {entry.kind === 'video' ? (
                        <>
                          <video src={entry.url} muted playsInline className="w-full h-full object-cover" />
                          <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                            <Film className="w-7 h-7 text-white" />
                          </div>
                        </>
                      ) : (
                        <img
                          src={entry.url}
                          alt={entry.name}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      )}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-3">
                        <div className="text-xs font-medium text-white truncate">{entry.name}</div>
                        <div className="text-[11px] text-white/70 font-mono tabular-nums mt-0.5">
                          {entry.kind === 'video' ? 'Video' : 'Photo'} · {entry.sizeLabel}
                        </div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {lightboxItem && lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxItem(null)}
        >
          <div
            className="max-w-4xl w-full bg-[#131519] border border-white/[0.1] rounded-2xl overflow-hidden flex flex-col max-h-[92vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08]">
              <div className="min-w-0">
                <div className="text-sm font-medium text-white truncate">{lightboxItem.filterName}</div>
                <div className="text-xs text-[#98A0AD]">
                  {formatDate(lightboxItem.createdAt)} · {lightboxItem.width}×{lightboxItem.height}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                className="p-2 rounded-lg text-[#98A0AD] hover:text-white hover:bg-white/10 transition-colors cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
                aria-label="Close preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0 bg-black flex items-center justify-center overflow-hidden">
              {lightboxItem.kind === 'video' ? (
                <video src={lightboxUrl} controls autoPlay className="max-h-[68vh] w-auto object-contain" />
              ) : (
                <img src={lightboxUrl} alt={lightboxItem.name} className="max-h-[68vh] w-auto object-contain" />
              )}
            </div>
            <div className="px-5 py-3.5 border-t border-white/[0.08] flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onOpenCaptureInStudio(lightboxItem);
                  setLightboxItem(null);
                }}
                className="px-4 py-2 rounded-lg bg-[#1B1E24] hover:bg-[#252932] text-white text-sm font-medium border border-white/[0.08] cursor-pointer min-h-[40px]"
              >
                Edit in Studio
              </button>
              <button
                type="button"
                onClick={() => onDownloadItem(lightboxItem)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F43F5E] hover:bg-[#E11D48] text-white text-sm font-medium cursor-pointer min-h-[40px]"
              >
                <Download className="w-4 h-4" />
                Download
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
