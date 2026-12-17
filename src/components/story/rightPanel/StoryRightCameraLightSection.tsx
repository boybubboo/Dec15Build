import React from 'react';
import {
  Camera,
  Eye,
  EyeOff,
  Lightbulb,
  Lock,
  Unlock,
  Video,
} from 'lucide-react';
import type {
  StoryCameraItem,
  StoryLightItem,
  StorySceneItem,
  StorySceneState,
} from '../../../types/maker';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import { SliderNumericPair, Vec3Inputs } from './StoryRightShared';

interface StoryRightLightSectionProps {
  sceneLight: StoryLightItem;
  onUpdateLight: (id: string, patch: Partial<StoryLightItem>) => void;
}

export const StoryRightLightSection: React.FC<StoryRightLightSectionProps> = ({
  sceneLight,
  onUpdateLight,
}) => (
  <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
    <div className="flex items-center gap-1.5">
      <Lightbulb size={13} className="text-[#F3C454] shrink-0" />
      <input
        type="text"
        value={sceneLight.name}
        onChange={(e) => onUpdateLight(sceneLight.id, { name: e.target.value })}
        className="min-w-0 flex-1 bg-transparent text-xs font-extrabold border-b border-[#365B43]/60 focus:border-[#F3C454] focus:outline-none"
      />
      <button
        type="button"
        onClick={() => onUpdateLight(sceneLight.id, { visible: !sceneLight.visible })}
        className="p-1.5 rounded-lg bg-[#15251B] border border-[#365B43] text-[#F3C454]"
      >
        {sceneLight.visible ? <Eye size={12} /> : <EyeOff size={12} />}
      </button>
      <button
        type="button"
        onClick={() => onUpdateLight(sceneLight.id, { locked: !sceneLight.locked })}
        className={`p-1.5 rounded-lg border border-[#365B43] ${
          sceneLight.locked
            ? 'bg-[#3C2C0E] text-[#F3C454]'
            : 'bg-[#15251B] text-[#9CB0A3]'
        }`}
      >
        {sceneLight.locked ? <Lock size={12} /> : <Unlock size={12} />}
      </button>
    </div>

    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
        Light Color
      </span>
      <div className="flex items-center gap-1.5">
        <input
          type="color"
          value={sceneLight.color}
          onChange={(e) => onUpdateLight(sceneLight.id, { color: e.target.value })}
          className="w-7 h-7 rounded cursor-pointer border border-[#365B43] bg-transparent p-0"
        />
        <span className="text-[11px] font-mono tabular-nums font-bold text-[#8B5E00] dark:text-[#F3C454]">
          {sceneLight.color.toUpperCase()}
        </span>
      </div>
    </div>

    <SliderNumericPair
      label="Intensity"
      value={sceneLight.intensity}
      min={0}
      max={5}
      step={0.05}
      onChange={(intensity) => onUpdateLight(sceneLight.id, { intensity })}
    />

    <SliderNumericPair
      label="Softness"
      value={sceneLight.softness}
      min={0}
      max={1}
      step={0.05}
      onChange={(softness) => onUpdateLight(sceneLight.id, { softness })}
    />

    <button
      type="button"
      onClick={() => onUpdateLight(sceneLight.id, { castShadow: !sceneLight.castShadow })}
      className={`w-full py-1.5 rounded-lg text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${
        sceneLight.castShadow ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
      }`}
    >
      Cast Shadow: {sceneLight.castShadow ? 'On' : 'Off'}
    </button>

    <Vec3Inputs
      label="Position"
      value={sceneLight.position}
      step={0.25}
      onSnapToGround={() =>
        onUpdateLight(sceneLight.id, {
          position: [sceneLight.position[0], 0.5, sceneLight.position[2]],
        })
      }
      onChange={(position) => onUpdateLight(sceneLight.id, { position })}
    />
  </div>
);

interface StoryRightCameraSectionProps {
  sceneState: StorySceneState;
  sceneCamera: StoryCameraItem;
  nonAudioTargets: StorySceneItem[];
  onUpdateCamera: (id: string, patch: Partial<StoryCameraItem>) => void;
  onSwitchToCamera: (id: string) => void;
  onMatchCameraToCurrentView: (camId: string) => void;
}

export const StoryRightCameraSection: React.FC<StoryRightCameraSectionProps> = ({
  sceneState,
  sceneCamera,
  nonAudioTargets,
  onUpdateCamera,
  onSwitchToCamera,
  onMatchCameraToCurrentView,
}) => (
  <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
    <div className="flex items-center justify-between gap-1.5">
      <div className="flex items-center gap-1.5 min-w-0 flex-1">
        <Camera size={13} className="text-[#F3C454] shrink-0" />
        <input
          type="text"
          value={sceneCamera.name}
          onChange={(e) => onUpdateCamera(sceneCamera.id, { name: e.target.value })}
          className="min-w-0 flex-1 bg-transparent text-xs font-extrabold border-b border-[#365B43]/60 focus:border-[#F3C454] focus:outline-none"
        />
      </div>
      <button
        type="button"
        onClick={() =>
          onUpdateCamera(sceneCamera.id, { locked: !sceneCamera.locked })
        }
        title={sceneCamera.locked ? 'Unlock' : 'Lock'}
        className={`p-1.5 rounded-lg border border-[#365B43] ${
          sceneCamera.locked
            ? 'bg-[#3C2C0E] text-[#F3C454]'
            : 'bg-[#15251B] text-[#9CB0A3]'
        }`}
      >
        {sceneCamera.locked ? <Lock size={12} /> : <Unlock size={12} />}
      </button>
      <button
        type="button"
        onClick={() => onSwitchToCamera(sceneCamera.id)}
        className={`px-2 py-1 rounded-lg text-[10px] font-black inline-flex items-center gap-1 shrink-0 ${EMBOSSED_TAB_BASE} ${
          sceneState.activeCameraId === sceneCamera.id
            ? EMBOSSED_TAB_YELLOW
            : EMBOSSED_TAB_DARK
        }`}
      >
        <Video size={11} />
        <span>
          {sceneState.activeCameraId === sceneCamera.id ? 'Viewing' : 'Look Through'}
        </span>
      </button>
    </div>

    <SliderNumericPair
      label="Field of View (FOV)"
      value={sceneCamera.fov}
      min={20}
      max={95}
      step={1}
      unit="°"
      onChange={(fov) => onUpdateCamera(sceneCamera.id, { fov })}
    />

    <button
      type="button"
      onClick={() =>
        onUpdateCamera(sceneCamera.id, { dofEnabled: !sceneCamera.dofEnabled })
      }
      className={`w-full py-1.5 rounded-lg text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${
        sceneCamera.dofEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
      }`}
    >
      Depth of Field (DOF): {sceneCamera.dofEnabled ? 'On' : 'Off'}
    </button>

    {sceneCamera.dofEnabled && (
      <div className="p-2 rounded-lg bg-[#C4D9C1]/70 dark:bg-[#132319] border border-[#365B43] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            Lens Focus &amp; Bokeh
          </span>
          <button
            type="button"
            onClick={() =>
              onUpdateCamera(sceneCamera.id, {
                dofFocusDistance:
                  sceneCamera.dofFocusDistance !== undefined ? undefined : 4.5,
              })
            }
            className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
              sceneCamera.dofFocusDistance === undefined
                ? EMBOSSED_TAB_YELLOW
                : EMBOSSED_TAB_DARK
            }`}
          >
            {sceneCamera.dofFocusDistance === undefined ? 'Auto Focus' : 'Manual Focus'}
          </button>
        </div>

        <SliderNumericPair
          label={
            sceneCamera.dofFocusDistance === undefined
              ? 'Focus Dist (Auto)'
              : 'Focus Distance'
          }
          value={sceneCamera.dofFocusDistance ?? 4.5}
          min={1}
          max={30}
          step={0.25}
          unit="m"
          onChange={(dofFocusDistance) =>
            onUpdateCamera(sceneCamera.id, { dofFocusDistance })
          }
        />

        <SliderNumericPair
          label="Bokeh Blur Scale"
          value={sceneCamera.dofBokehScale ?? 3.0}
          min={0.5}
          max={6.0}
          step={0.1}
          onChange={(dofBokehScale) =>
            onUpdateCamera(sceneCamera.id, { dofBokehScale })
          }
        />

        <SliderNumericPair
          label="Lens Focal Length"
          value={sceneCamera.dofFocalLength ?? 28}
          min={12}
          max={85}
          step={1}
          unit="mm"
          onChange={(dofFocalLength) =>
            onUpdateCamera(sceneCamera.id, { dofFocalLength })
          }
        />
      </div>
    )}

    <label className="block space-y-1 text-[10px] font-bold">
      <span className="text-slate-600 dark:text-[#9CB0A3]">Look-At Target</span>
      <select
        value={sceneCamera.lookAtItemId ?? ''}
        onChange={(e) =>
          onUpdateCamera(sceneCamera.id, {
            lookAtItemId: e.target.value || null,
          })
        }
        className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
      >
        <option value="">Manual Coordinates</option>
        {nonAudioTargets.map((item) => (
          <option key={item.id} value={item.id}>
            Track: {item.name}
          </option>
        ))}
      </select>
    </label>

    <Vec3Inputs
      label="Camera Position"
      value={sceneCamera.position}
      step={0.2}
      onChange={(position) => onUpdateCamera(sceneCamera.id, { position })}
    />

    {!sceneCamera.lookAtItemId && (
      <Vec3Inputs
        label="Look Target"
        value={sceneCamera.target}
        step={0.2}
        onChange={(target) => onUpdateCamera(sceneCamera.id, { target })}
      />
    )}

    <button
      type="button"
      onClick={() => onMatchCameraToCurrentView(sceneCamera.id)}
      className={`w-full py-1.5 rounded-xl text-xs font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
    >
      Snap Camera to Current View
    </button>
  </div>
);
