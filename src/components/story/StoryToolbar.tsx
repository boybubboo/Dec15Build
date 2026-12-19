import React, { useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  ChevronDown,
  Globe,
  Grid3X3,
  Hand,
  Lock,
  Maximize2,
  MousePointer2,
  Move,
  Pencil,
  Play,
  Plus,
  Redo2,
  RotateCw,
  Search,
  Sparkles,
  Undo2,
  Unlock,
  Video,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  StoryCameraItem,
  StoryFps,
  StoryTransformTool,
  StoryViewAngle,
  StoryViewportStats,
} from '../../types/story';

interface StoryToolbarProps {
  transformTool: StoryTransformTool;
  onSelectTransformTool: (tool: StoryTransformTool) => void;
  activeViewAngle?: StoryViewAngle | null;
  onSnapViewAngle: (angle: StoryViewAngle) => void;
  viewLocked: boolean;
  onToggleViewLocked: () => void;
  onFocusSelected: () => void;
  hasSelection: boolean;
  onAddCamera: () => void;
  cameras: StoryCameraItem[];
  activeCameraId: string;
  onSelectCamera: (id: string) => void;
  worldImported: boolean;
  onToggleWorldImport: () => void;
  onEditWorldFromStory?: () => void;
  showGrid: boolean;
  onToggleGrid: () => void;
  showCameraIcons?: boolean;
  onToggleCameraIcons?: () => void;
  panMode: boolean;
  onTogglePanMode: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  selectedCharacterName: string;
  viewportStats: StoryViewportStats;
  playhead: number;
  duration: number;
  fps: StoryFps;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
  onUndo: () => void;
  onRedo: () => void;
  onOpenAiDirector?: () => void;
  isPreviewMode: boolean;
  onTogglePreviewMode: () => void;
}

function formatTriCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 100_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString();
}

const SymbolButton: React.FC<{
  label: string;
  active?: boolean;
  disabled?: boolean;
  accent?: 'yellow' | 'green';
  onClick: () => void;
  children: React.ReactNode;
}> = ({ label, active = false, disabled = false, accent = 'yellow', onClick, children }) => {
  const activeStyle =
    accent === 'green'
      ? 'bg-[#22C55E] text-[#052010] border-[#86EFAC] shadow-[0_0_10px_rgba(34,197,94,0.45),inset_0_1px_0_rgba(255,255,255,0.4)]'
      : 'bg-[#F3C454] text-[#171C18] border-[#2F503B] shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]';

  return (
    <div className="relative group shrink-0">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        title={label}
        aria-label={label}
        aria-pressed={active}
        className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
          active
            ? activeStyle
            : 'bg-[#122218] border-[#2E503B] text-[#DCE8DC] hover:bg-[#1E3628] hover:border-[#F3C454]/70 hover:text-[#F3C454]'
        }`}
      >
        {children}
      </button>
      <span
        role="tooltip"
        className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-100 absolute left-1/2 -translate-x-1/2 top-full mt-1.5 z-50 px-2 py-0.5 rounded-md bg-[#0B1710] border border-[#F3C454]/70 text-[#F4EFE4] text-[10px] font-extrabold whitespace-nowrap shadow-lg"
      >
        {label}
      </span>
    </div>
  );
};

const ThickDivider: React.FC = () => (
  <div aria-hidden="true" className="w-[3px] h-5 rounded-full bg-[#365B43] mx-1 shrink-0" />
);

const ViewLetterGlyph: React.FC<{ letter: StoryViewAngle }> = ({ letter }) => (
  <svg
    width="15"
    height="15"
    viewBox="0 0 16 16"
    fill="none"
    aria-hidden="true"
    className="shrink-0"
  >
    <rect
      x="1.5"
      y="1.5"
      width="13"
      height="13"
      rx="3"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeOpacity="0.55"
    />
    <text
      x="8"
      y="11.2"
      textAnchor="middle"
      fill="currentColor"
      fontSize="9.2"
      fontWeight="900"
      fontFamily="ui-sans-serif, system-ui, sans-serif"
    >
      {letter}
    </text>
  </svg>
);

export const StoryToolbar: React.FC<StoryToolbarProps> = ({
  transformTool,
  onSelectTransformTool,
  activeViewAngle = null,
  onSnapViewAngle,
  viewLocked,
  onToggleViewLocked,
  onFocusSelected,
  hasSelection,
  onAddCamera,
  cameras,
  activeCameraId,
  onSelectCamera,
  worldImported,
  onToggleWorldImport,
  onEditWorldFromStory,
  showGrid,
  onToggleGrid,
  showCameraIcons = true,
  onToggleCameraIcons,
  panMode,
  onTogglePanMode,
  onZoomIn,
  onZoomOut,
  selectedCharacterName,
  viewportStats,
  playhead,
  duration,
  fps,
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  onUndo,
  onRedo,
  onOpenAiDirector,
  isPreviewMode,
  onTogglePreviewMode,
}) => {
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const switcherBtnRef = useRef<HTMLButtonElement | null>(null);
  const [switcherPos, setSwitcherPos] = useState<{ top: number; left: number }>({
    top: 120,
    left: 240,
  });

  const activeCameraLabel =
    activeCameraId === 'studio'
      ? 'Studio Orbit'
      : cameras.find((c) => c.id === activeCameraId)?.name ?? 'Camera';

  const currentSec = playhead * duration;

  return (
    <div
      role="toolbar"
      aria-label="Story Studio Tools"
      className="shrink-0 h-9 px-3 bg-[#9AB695] dark:bg-[#0D1A12] border-b-[3px] border-[#365B43] flex items-center justify-between gap-2 select-none z-20"
    >
      <div className="min-w-0 flex-1 flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
        {/* Global Story Undo / Redo */}
        <SymbolButton
          label={undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)'}
          disabled={!canUndo}
          onClick={onUndo}
        >
          <Undo2 size={14} strokeWidth={2.4} />
        </SymbolButton>
        <SymbolButton
          label={redoLabel ? `Redo: ${redoLabel} (Ctrl+Y)` : 'Redo (Ctrl+Y)'}
          disabled={!canRedo}
          onClick={onRedo}
        >
          <Redo2 size={14} strokeWidth={2.4} />
        </SymbolButton>

        <ThickDivider />

        {/* Transform Tools */}
        <SymbolButton
          label="Select (Pointer)"
          active={transformTool === 'select'}
          onClick={() => onSelectTransformTool('select')}
        >
          <MousePointer2 size={14} strokeWidth={2.4} />
        </SymbolButton>
        <SymbolButton
          label="Move"
          active={transformTool === 'move'}
          onClick={() => onSelectTransformTool('move')}
        >
          <Move size={14} strokeWidth={2.4} />
        </SymbolButton>
        <SymbolButton
          label="Rotate"
          active={transformTool === 'rotate'}
          onClick={() => onSelectTransformTool('rotate')}
        >
          <RotateCw size={14} strokeWidth={2.4} />
        </SymbolButton>
        <SymbolButton
          label="Scale"
          active={transformTool === 'scale'}
          onClick={() => onSelectTransformTool('scale')}
        >
          <Maximize2 size={13} strokeWidth={2.4} />
        </SymbolButton>

        <ThickDivider />

        {/* Orthogonal View Angles: F, B, T, L, R, H (Head Close-Up) + View Lock */}
        {(
          [
            { key: 'F', label: 'Front View (F)' },
            { key: 'B', label: 'Back View (B)' },
            { key: 'T', label: 'Top View (T)' },
            { key: 'L', label: 'Left Side View (L)' },
            { key: 'R', label: 'Right Side View (R)' },
            { key: 'H', label: 'Head Close-Up View (H)' },
          ] as const
        ).map((v) => (
          <SymbolButton
            key={v.key}
            label={v.label}
            active={activeViewAngle === v.key}
            onClick={() => onSnapViewAngle(v.key)}
          >
            <ViewLetterGlyph letter={v.key} />
          </SymbolButton>
        ))}

        <SymbolButton
          label={
            viewLocked
              ? 'View Locked (Click to Unlock Orbit, Zoom & Pan)'
              : 'Lock View (Prevent Accidental Camera Movement While Posing)'
          }
          active={viewLocked}
          accent="yellow"
          onClick={onToggleViewLocked}
        >
          {viewLocked ? <Lock size={13} strokeWidth={2.5} /> : <Unlock size={13} strokeWidth={2.4} />}
        </SymbolButton>

        <ThickDivider />

        {/* Focus Selected + Add Camera + Camera Switcher */}
        <SymbolButton
          label={hasSelection ? 'Focus Selected' : 'Focus Center (0,0,0)'}
          disabled={viewLocked}
          onClick={onFocusSelected}
        >
          <Search size={14} strokeWidth={2.4} />
        </SymbolButton>

        <SymbolButton label="Add Camera to Scene" onClick={onAddCamera}>
          <span className="relative inline-flex items-center justify-center">
            <Camera size={14} strokeWidth={2.3} />
            <Plus
              size={8}
              strokeWidth={3.2}
              className="absolute -top-1 -right-1.5 text-[#F3C454]"
            />
          </span>
        </SymbolButton>

        <div className="relative group shrink-0">
          <button
            ref={switcherBtnRef}
            type="button"
            onClick={() => {
              const next = !switcherOpen;
              if (next && switcherBtnRef.current) {
                const r = switcherBtnRef.current.getBoundingClientRect();
                setSwitcherPos({
                  top: Math.round(r.bottom + 6),
                  left: Math.min(Math.round(r.left), Math.max(8, window.innerWidth - 220)),
                });
              }
              setSwitcherOpen(next);
            }}
            title={`Camera Switcher (${activeCameraLabel})`}
            aria-label={`Camera Switcher (${activeCameraLabel})`}
            aria-expanded={switcherOpen}
            className={`h-7 px-1.5 rounded-lg border-2 flex items-center gap-0.5 transition-colors ${
              activeCameraId !== 'studio' || switcherOpen
                ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                : 'bg-[#122218] border-[#2E503B] text-[#DCE8DC] hover:bg-[#1E3628] hover:border-[#F3C454]/70 hover:text-[#F3C454]'
            }`}
          >
            <Video size={14} strokeWidth={2.3} />
            <ChevronDown size={11} strokeWidth={2.6} />
          </button>
          <span
            role="tooltip"
            className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-100 absolute left-1/2 -translate-x-1/2 top-full mt-1.5 z-50 px-2 py-0.5 rounded-md bg-[#0B1710] border border-[#F3C454]/70 text-[#F4EFE4] text-[10px] font-extrabold whitespace-nowrap shadow-lg"
          >
            Camera Switcher: {activeCameraLabel}
          </span>
        </div>

        <ThickDivider />

        {/* World Globe Import + Live Edit World Bridge + Grid Toggle + Zoom / Pan */}
        <SymbolButton
          label={worldImported ? 'Hide World in Viewfinder' : 'Bring World into Viewfinder'}
          active={worldImported}
          accent="green"
          onClick={onToggleWorldImport}
        >
          <Globe size={14} strokeWidth={2.3} />
        </SymbolButton>

        {worldImported && onEditWorldFromStory && (
          <div className="relative group shrink-0">
            <button
              type="button"
              onClick={onEditWorldFromStory}
              title="Open World Mode with your Story cast & exact camera framing to sculpt terrain, flora & weather"
              aria-label="Edit World with Story Cast"
              className="h-7 px-2 rounded-lg border-2 border-[#86EFAC] bg-[#22C55E] hover:bg-[#16A34A] text-[#052010] font-extrabold text-[11px] tracking-tight flex items-center gap-1 transition-all shadow-[0_0_12px_rgba(34,197,94,0.45),inset_0_1px_0_rgba(255,255,255,0.4)] cursor-pointer whitespace-nowrap"
            >
              <Pencil size={12} strokeWidth={2.6} />
              <span>Edit World</span>
            </button>
            <span
              role="tooltip"
              className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-100 absolute left-1/2 -translate-x-1/2 top-full mt-1.5 z-50 px-2 py-0.5 rounded-md bg-[#0B1710] border border-[#22C55E]/80 text-[#F4EFE4] text-[10px] font-extrabold whitespace-nowrap shadow-lg"
            >
              Edit World with Story Cast &amp; Camera
            </span>
          </div>
        )}

        <SymbolButton
          label={showGrid ? 'Hide Yellow Grid' : 'Show Yellow Grid'}
          active={showGrid}
          onClick={onToggleGrid}
        >
          <Grid3X3 size={14} strokeWidth={2.3} />
        </SymbolButton>

        {onToggleCameraIcons && (
          <SymbolButton
            label={
              showCameraIcons === false
                ? 'Show Camera Icons in Viewport'
                : 'Hide Camera Icons in Viewport'
            }
            active={showCameraIcons !== false}
            onClick={onToggleCameraIcons}
          >
            {showCameraIcons === false ? (
              <CameraOff size={14} strokeWidth={2.3} className="text-[#F3C454]" />
            ) : (
              <Camera size={14} strokeWidth={2.3} />
            )}
          </SymbolButton>
        )}

        <ThickDivider />

        <SymbolButton label="Zoom In" disabled={viewLocked} onClick={onZoomIn}>
          <ZoomIn size={14} strokeWidth={2.3} />
        </SymbolButton>
        <SymbolButton label="Zoom Out" disabled={viewLocked} onClick={onZoomOut}>
          <ZoomOut size={14} strokeWidth={2.3} />
        </SymbolButton>
        <SymbolButton
          label={viewLocked ? 'View Locked (Pan Disabled)' : 'Pan View (or hold Ctrl + drag)'}
          active={panMode && !viewLocked}
          disabled={viewLocked}
          onClick={onTogglePanMode}
        >
          <Hand size={14} strokeWidth={2.3} />
        </SymbolButton>

        {onOpenAiDirector && (
          <>
            <ThickDivider />
            <button
              type="button"
              onClick={onOpenAiDirector}
              title="Open Story Director AI — Direct characters, dialogue, layered clips & cameras from a script"
              className="shrink-0 h-7 px-2 rounded-lg border-2 border-[#2E503B] bg-[#122218] hover:bg-[#1E3628] hover:border-[#F3C454] text-[#F3C454] flex items-center gap-1 text-[11px] font-black transition-colors"
            >
              <Sparkles size={13} strokeWidth={2.4} />
              <span className="hidden xl:inline">AI Direct</span>
            </button>
          </>
        )}
      </div>

      {/* Right-aligned Bold Telemetry HUD + One-Click Fullscreen Play Show Preview Button */}
      <div className="shrink-0 flex items-center gap-2">
        <div
          aria-label="Viewport Telemetry HUD"
          className="hidden md:flex items-center gap-2 h-7 px-2.5 rounded-lg bg-[#0B1710] border-2 border-[#365B43] text-[11px] font-extrabold text-[#F4EFE4] whitespace-nowrap tabular-nums shadow-inner"
        >
          <span title={`Selected Character: ${selectedCharacterName}`}>
            <span className="text-[#9CB0A3] font-bold mr-1">Char:</span>
            <span className="text-[#F3C454] font-black max-w-[88px] inline-block align-bottom truncate">
              {selectedCharacterName}
            </span>
          </span>
          <span className="text-[#365B43]" aria-hidden="true">|</span>
          <span title={`Current Camera: ${activeCameraLabel}`}>
            <span className="text-[#9CB0A3] font-bold mr-1">Cam:</span>
            <span className="text-[#38BDF8] font-black max-w-[92px] inline-block align-bottom truncate">
              {activeCameraLabel}
            </span>
          </span>
          <span className="text-[#365B43]" aria-hidden="true">|</span>
          <span title={`Overall Scene Triangles: ${viewportStats.totalTriangles.toLocaleString()}`}>
            <span className="text-[#9CB0A3] font-bold mr-1">Tris:</span>
            <span className="text-white font-black">{formatTriCount(viewportStats.totalTriangles)}</span>
          </span>
          <span className="text-[#365B43]" aria-hidden="true">|</span>
          <span title={`Selected Object Triangles: ${viewportStats.selectedTriangles.toLocaleString()}`}>
            <span className="text-[#9CB0A3] font-bold mr-1">Sel:</span>
            <span className="text-[#2BB673] font-black">{formatTriCount(viewportStats.selectedTriangles)}</span>
          </span>
          <span className="text-[#365B43]" aria-hidden="true">|</span>
          <span title="Estimated GPU / VRAM Usage">
            <span className="text-[#9CB0A3] font-bold mr-1">VRAM:</span>
            <span className="text-[#F3C454] font-black">{viewportStats.vramMb.toFixed(1)} MB</span>
          </span>
          <span className="text-[#365B43]" aria-hidden="true">|</span>
          <span title="Render Loop Main-Thread CPU Utilization">
            <span className="text-[#9CB0A3] font-bold mr-1">CPU:</span>
            <span className="text-white font-black">{viewportStats.cpuPct}%</span>
          </span>
          <span className="text-[#365B43]" aria-hidden="true">|</span>
          <span title={`Playhead Time: ${currentSec.toFixed(2)}s / ${duration.toFixed(1)}s @ ${fps}fps`}>
            <span className="text-[#9CB0A3] font-bold mr-1">Time:</span>
            <span className="text-[#2BB673] font-black">{currentSec.toFixed(2)}s</span>
          </span>
        </div>

        <button
          type="button"
          onClick={onTogglePreviewMode}
          title="Play Show — Fullscreen stage playback (Esc to return)"
          className={`shrink-0 h-7 px-3 rounded-lg border-2 flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide transition-colors ${
            isPreviewMode
              ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
              : 'bg-[#2BB673] text-[#09150E] border-[#171C18] hover:bg-[#34D085]'
          }`}
        >
          <Play size={12} fill="currentColor" />
          <span>Play Show</span>
        </button>
      </div>

      {/* Fixed Camera Switcher Menu */}
      {switcherOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setSwitcherOpen(false)} />
          <div
            role="menu"
            aria-label="Camera Switcher"
            style={{ top: switcherPos.top, left: switcherPos.left }}
            className="fixed z-50 w-52 rounded-xl bg-[#15251B] border-2 border-[#365B43] shadow-xl py-1.5"
          >
            <div className="px-3 py-1 text-[10px] font-black uppercase tracking-wider text-[#F3C454]">
              Active Camera View
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSelectCamera('studio');
                setSwitcherOpen(false);
              }}
              className={`w-full px-3 py-1.5 flex items-center justify-between text-xs font-bold text-left ${
                activeCameraId === 'studio'
                  ? 'bg-[#F3C454]/20 text-[#F3C454]'
                  : 'text-[#DCE8DC] hover:bg-[#1E3628]'
              }`}
            >
              <span>Studio Orbit (Free)</span>
              {activeCameraId === 'studio' && <span className="w-2 h-2 rounded-full bg-[#F3C454]" />}
            </button>
            {cameras.map((cam) => {
              const active = activeCameraId === cam.id;
              return (
                <button
                  key={cam.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onSelectCamera(cam.id);
                    setSwitcherOpen(false);
                  }}
                  className={`w-full px-3 py-1.5 flex items-center justify-between text-xs font-bold text-left ${
                    active
                      ? 'bg-[#F3C454]/20 text-[#F3C454]'
                      : 'text-[#DCE8DC] hover:bg-[#1E3628]'
                  }`}
                >
                  <span className="truncate">{cam.name}</span>
                  {active && <span className="w-2 h-2 rounded-full bg-[#F3C454] shrink-0" />}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
