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
  subtitles: "off",
};

/** Highlite Reel look presets: picking one sets all the cinematic options below it. */
export const REEL_STYLES = {
  cinematic: { grade: "teal-orange", letterbox: true, speedRamp: true, motionBlur: true, beatSync: true, intro: true, nameTags: true, transition: "whip", slowMotion: "all" },
  hype: { grade: "punchy", letterbox: false, speedRamp: true, motionBlur: false, beatSync: true, intro: true, nameTags: true, transition: "flash", slowMotion: "all" },
  clean: { grade: "natural", letterbox: false, speedRamp: false, motionBlur: false, beatSync: false, intro: false, nameTags: false, transition: "cut", slowMotion: "last" },
} satisfies Record<string, Partial<RenderOptions>>;

/** Drops the options that only make sense for a reel of several plays: a single clip never sends them. */
function clipLook(look: Partial<RenderOptions>): Partial<RenderOptions> {
  const { transition, beatSync, intro, music, ...rest } = look;
  void transition, void beatSync, void intro, void music;
  return rest;
}

/** The same looks for single clips, without the reel-only parts (no intro card, transitions or beat cuts). */
export const CLIP_STYLES: Record<keyof typeof REEL_STYLES, Partial<RenderOptions>> = {
  cinematic: clipLook(REEL_STYLES.cinematic),
  hype: clipLook(REEL_STYLES.hype),
  clean: clipLook(REEL_STYLES.clean),
};

/** Clips start with the Clean look, which is how clips looked before they had styles. */
export const DEFAULT_CLIP_STYLE_OPTIONS: RenderOptions = {
  ...DEFAULT_CLIP_OPTIONS,
  style: "clean",
  ...CLIP_STYLES.clean,
};

export const DEFAULT_FRAGMOVIE_OPTIONS: RenderOptions = {
  ...DEFAULT_CLIP_OPTIONS,
  music: "track-1",
  style: "hype",
  ...REEL_STYLES.hype,
};

interface Props {
  value: RenderOptions;
  onChange: (value: RenderOptions) => void;
  fragmovie?: boolean;
}

export default function RenderOptionsForm({ value, onChange, fragmovie }: Props) {
  const set = (changes: Partial<RenderOptions>) => onChange({ ...value, ...changes });
  // Changing one cinematic setting by hand turns the style into "Custom".
  const setLook = (changes: Partial<RenderOptions>) => set({ ...changes, style: "custom" });
  const styles = fragmovie ? REEL_STYLES : CLIP_STYLES;
  const pickStyle = (style: string) =>
    set(style in styles ? { style, ...styles[style as keyof typeof styles] } : { style });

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
            <button key={v} type="button" className={value.voice === v ? "on" : ""} onClick={() => set(v === "off" ? { voice: v, subtitles: "off" } : { voice: v })}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="field-label">Voice chat subtitles</span>
        <div className="segmented">
          {([
            ["off", "Off"],
            ["original", "Original"],
            ["en", "English"],
            ["ru", "Русский"],
          ] as const).map(([v, label]) => (
            <button key={v} type="button" className={(value.subtitles ?? "off") === v ? "on" : ""}
                    disabled={value.voice === "off" && v !== "off"} onClick={() => set({ subtitles: v })}>
              {label}
            </button>
          ))}
        </div>
        <span className="field-hint">
          {value.voice === "off"
            ? "Turn voice chat on to get subtitles."
            : "What players say, with their names. Original keeps the language they spoke."}
        </span>
      </div>

      <div className="field-row">
        {fragmovie && (
          <label className="field">
            <span className="field-label">Music</span>
            <select value={value.music} onChange={(e) => set({ music: e.target.value })}>
              <option value="track-1">Track 1 · Hard</option>
              <option value="track-2">Track 2 · Phonk</option>
              <option value="track-3">Track 3 · Chill</option>
              <option value="none">No music</option>
            </select>
          </label>
        )}
        <label className="field">
          <span className="field-label">Style</span>
          <select value={value.style ?? (fragmovie ? "hype" : "clean")} onChange={(e) => pickStyle(e.target.value)}>
            <option value="cinematic">Cinematic</option>
            <option value="hype">Hype</option>
            <option value="clean">Clean</option>
            <option value="custom" disabled={value.style !== "custom"}>Custom</option>
          </select>
        </label>
        {fragmovie && (
          <label className="field">
            <span className="field-label">Transition</span>
            <select value={value.transition} onChange={(e) => setLook({ transition: e.target.value })}>
              <option value="whip">Whip blur</option>
              <option value="flash">Flash</option>
              <option value="zoom">Zoom</option>
              <option value="slide">Slide</option>
              <option value="fade">Fade</option>
              <option value="cut">Hard cut</option>
            </select>
          </label>
        )}
        <label className="field">
          <span className="field-label">Color grade</span>
          <select value={value.grade ?? "natural"} onChange={(e) => setLook({ grade: e.target.value })}>
            <option value="natural">Natural</option>
            <option value="punchy">Punchy</option>
            <option value="teal-orange">Teal &amp; orange</option>
            <option value="warm">Warm</option>
            <option value="cold">Cold</option>
            <option value="bw">Black &amp; white</option>
          </select>
        </label>
      </div>

      <fieldset className="toggles cine-toggles">
        <legend className="field-label">Cinematic</legend>
        <label className="toggle">
          <input type="checkbox" checked={!!value.speedRamp} onChange={(e) => setLook({ speedRamp: e.target.checked })} />
          <span>Speed ramps <small>fast into the kill, slow-mo on the shot</small></span>
        </label>
        {fragmovie && (
          <label className="toggle">
            <input type="checkbox" checked={!!value.beatSync} onChange={(e) => setLook({ beatSync: e.target.checked })} />
            <span>Cuts on the beat <small>needs music</small></span>
          </label>
        )}
        <label className="toggle">
          <input type="checkbox" checked={!!value.motionBlur} onChange={(e) => setLook({ motionBlur: e.target.checked })} />
          <span>Motion blur <small>smoother, takes longer to record</small></span>
        </label>
        <label className="toggle">
          <input type="checkbox" checked={!!value.letterbox} disabled={value.format === "9:16"}
                 onChange={(e) => setLook({ letterbox: e.target.checked })} />
          <span>Black bars <small>{value.format === "9:16" ? "16:9 only" : "widescreen movie look"}</small></span>
        </label>
        {fragmovie && (
          <label className="toggle">
            <input type="checkbox" checked={!!value.intro} onChange={(e) => setLook({ intro: e.target.checked })} />
            <span>Intro title card <small>your title, name and level</small></span>
          </label>
        )}
        <label className="toggle">
          <input type="checkbox" checked={!!value.nameTags} onChange={(e) => setLook({ nameTags: e.target.checked })} />
          <span>
            {fragmovie ? "Name tags" : "Name tag"}{" "}
            <small>{fragmovie ? "player, play and map on each clip" : "player, play and map at the start"}</small>
          </span>
        </label>
      </fieldset>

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
