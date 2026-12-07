import type { RenderOptions } from "@/lib/types";

export const DEFAULT_CLIP_OPTIONS: RenderOptions = {
  format: "16:9",
  camera: "pov",
  killfeed: true,
  quality: "fhd",
  fps: 120,
  slowMotion: "last",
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
            16:9
          </button>
          <button type="button" className={value.format === "9:16" ? "on" : ""} onClick={() => set({ format: "9:16" })}>
            9:16 · TikTok
          </button>
        </div>
      </div>

      <div className="field">
        <span className="field-label">Camera</span>
        <div className="segmented">
          {([
            ["pov", "My POV"],
            ["enemy", "Enemy POV"],
            ["killcam", "My POV + killcam"],
          ] as const).map(([v, label]) => (
            <button key={v} type="button" className={value.camera === v ? "on" : ""} onClick={() => set({ camera: v })}>
              {label}
            </button>
          ))}
        </div>
        {value.camera === "enemy" && (
          <span className="field-hint">Each kill through the eyes of the player who dies.</span>
        )}
        {value.camera === "killcam" && (
          <span className="field-hint">Your POV, and after each kill a replay from the enemy&apos;s eyes.</span>
        )}
        {value.camera !== "pov" && (
          <span className="field-hint">Matches imported before today use your POV until you press Re-scan on the Matches page.</span>
        )}
      </div>

      <div className="field">
        <span className="field-label">Quality</span>
        <div className="segmented">
          {([
            ["hd", "HD · 720p"],
            ["fhd", "Full HD · 1080p"],
            ["2k", "2K · 1440p"],
          ] as const).map(([v, label]) => (
            <button key={v} type="button" className={value.quality === v ? "on" : ""} onClick={() => set({ quality: v })}>
              {label}
            </button>
          ))}
        </div>
        {value.quality === "2k" && <span className="field-hint">Bigger file and a longer render.</span>}
      </div>

      <div className="field">
        <span className="field-label">Frame rate</span>
        <div className="segmented">
          {([60, 90, 120] as const).map((v) => (
            <button key={v} type="button" className={value.fps === v ? "on" : ""} onClick={() => set({ fps: v })}>
              {v} fps
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="field-label">Slow motion</span>
        <div className="segmented">
          {([
            ["last", "Last kill"],
            ["all", "Every kill"],
            ["off", "Off"],
          ] as const).map(([v, label]) => (
            <button key={v} type="button" className={value.slowMotion === v ? "on" : ""} onClick={() => set({ slowMotion: v })}>
              {label}
            </button>
          ))}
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
          <input type="checkbox" checked={value.hideHud} onChange={(e) => set({ hideHud: e.target.checked })} />
          <span>Hide HUD</span>
        </label>
      </div>
    </div>
  );
}
