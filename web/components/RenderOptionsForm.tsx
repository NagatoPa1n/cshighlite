import type { RenderOptions } from "@/lib/types";

export const DEFAULT_CLIP_OPTIONS: RenderOptions = {
  format: "16:9",
  camera: "pov",
  killfeed: true,
  slowMotionLastKill: true,
  hideHud: false,
  voice: "team",
};

export const DEFAULT_FRAGMOVIE_OPTIONS: RenderOptions = {
  ...DEFAULT_CLIP_OPTIONS,
  music: "track-1",
  style: "hype",
  transition: "flash",
};

interface Props {
  value: RenderOptions;
  onChange: (value: RenderOptions) => void;
  fragmovie?: boolean;
}

export default function RenderOptionsForm({ value, onChange, fragmovie }: Props) {
  const set = (changes: Partial<RenderOptions>) => onChange({ ...value, ...changes });

  return (
    <div className="options">
      <div className="field">
        <span className="field-label">Format</span>
        <div className="segmented">
          <button type="button" className={value.format === "16:9" ? "on" : ""} onClick={() => set({ format: "16:9" })}>
            16:9 · YouTube
          </button>
          <button type="button" className={value.format === "9:16" ? "on" : ""} onClick={() => set({ format: "9:16" })}>
            9:16 · TikTok / Shorts
          </button>
        </div>
      </div>

      <div className="field">
        <span className="field-label">Voice chat</span>
        <div className="segmented">
          {([
            ["team", "My team"],
            ["all", "All players"],
            ["off", "Off"],
          ] as const).map(([v, label]) => (
            <button key={v} type="button" className={value.voice === v ? "on" : ""} onClick={() => set({ voice: v })}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {fragmovie && (
        <div className="field-row">
          <label className="field">
            <span className="field-label">Music</span>
            <select value={value.music} onChange={(e) => set({ music: e.target.value })}>
              <option value="track-1">Track 1 · Hard</option>
              <option value="track-2">Track 2 · Phonk</option>
              <option value="track-3">Track 3 · Chill</option>
              <option value="none">No music</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Style</span>
            <select value={value.style} onChange={(e) => set({ style: e.target.value })}>
              <option value="hype">Hype</option>
              <option value="clean">Clean</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Transition</span>
            <select value={value.transition} onChange={(e) => set({ transition: e.target.value })}>
              <option value="flash">Flash</option>
              <option value="cut">Hard cut</option>
              <option value="fade">Fade</option>
            </select>
          </label>
        </div>
      )}

      <div className="toggles">
        <label className="toggle">
          <input type="checkbox" checked={value.killfeed} onChange={(e) => set({ killfeed: e.target.checked })} />
          <span>Show killfeed</span>
        </label>
        <label className="toggle">
          <input
            type="checkbox"
            checked={value.slowMotionLastKill}
            onChange={(e) => set({ slowMotionLastKill: e.target.checked })}
          />
          <span>Slow-motion last kill</span>
        </label>
        <label className="toggle">
          <input type="checkbox" checked={value.hideHud} onChange={(e) => set({ hideHud: e.target.checked })} />
          <span>Hide HUD</span>
        </label>
      </div>
    </div>
  );
}
