"use client";

import { useI18n } from "@/lib/i18n";
import type { RenderOptions } from "@/lib/types";

export const DEFAULT_CLIP_OPTIONS: RenderOptions = {
  format: "16:9",
  camera: "pov",
  killfeed: true,
  quality: "fhd",
  fps: 120,
  slowMotion: "off",
  hideHud: false,
  voice: "team",
  subtitles: "off",
};

/** Highlite Reel look presets: picking one sets all the cinematic options below it. */
export const REEL_STYLES = {
  cinematic: { grade: "teal-orange", letterbox: true, speedRamp: false, motionBlur: true, beatSync: true, intro: true, nameTags: true, transition: "whip", slowMotion: "off", hitFx: false, killCounter: false },
  hype: { grade: "punchy", letterbox: false, speedRamp: false, motionBlur: false, beatSync: true, intro: true, nameTags: true, transition: "flash", slowMotion: "off", hitFx: true, killCounter: true },
  clean: { grade: "natural", letterbox: false, speedRamp: false, motionBlur: false, beatSync: false, intro: false, nameTags: false, transition: "cut", slowMotion: "off", hitFx: false, killCounter: false },
  // Moody black & white for clutches: slow, smooth, no badges.
  noir: { grade: "bw", letterbox: true, speedRamp: false, motionBlur: true, beatSync: true, intro: true, nameTags: false, transition: "fade", slowMotion: "off", hitFx: false, killCounter: false },
  // Cold and sharp, made for AWP shots.
  frost: { grade: "cold", letterbox: true, speedRamp: false, motionBlur: true, beatSync: true, intro: true, nameTags: true, transition: "zoom", slowMotion: "off", hitFx: false, killCounter: false },
  // Warm and relaxed, with the chill track.
  sunset: { grade: "warm", letterbox: false, speedRamp: false, motionBlur: false, beatSync: true, intro: true, nameTags: true, transition: "slide", slowMotion: "off", hitFx: false, killCounter: false, music: "track-3" },
  // Short and loud for TikTok: straight in, hard cuts, every kill hits.
  rush: { grade: "punchy", letterbox: false, speedRamp: false, motionBlur: false, beatSync: true, intro: false, nameTags: false, transition: "cut", slowMotion: "off", hitFx: true, killCounter: true },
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
  noir: clipLook(REEL_STYLES.noir),
  frost: clipLook(REEL_STYLES.frost),
  sunset: clipLook(REEL_STYLES.sunset),
  rush: clipLook(REEL_STYLES.rush),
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

/** Colour strip shown on each look button. */
const LOOK_SWATCH: Record<string, string> = {
  cinematic: "linear-gradient(90deg, #12343b, #e07b39)",
  hype: "linear-gradient(90deg, #ff5a00, #ffd000)",
  clean: "linear-gradient(90deg, #3a3a3a, #8a8a8a)",
  noir: "linear-gradient(90deg, #050505, #d8d8d8)",
  frost: "linear-gradient(90deg, #13294b, #a8d4ff)",
  sunset: "linear-gradient(90deg, #7a2e14, #f6b55e)",
  rush: "linear-gradient(90deg, #d10000, #ff5a00 60%, #fff200)",
};

const GRADE_SWATCH: Record<string, string> = {
  natural: "#6b6b6b",
  punchy: "linear-gradient(135deg, #ff3d00, #ffb000)",
  "teal-orange": "linear-gradient(135deg, #1b4d57, #e07b39)",
  warm: "linear-gradient(135deg, #a0522d, #f4c06a)",
  cold: "linear-gradient(135deg, #1e3a5f, #9cc7ef)",
  bw: "linear-gradient(135deg, #111, #eee)",
};

interface Props {
  value: RenderOptions;
  onChange: (value: RenderOptions) => void;
  fragmovie?: boolean;
  /** "settings": everything but the on/off effects, "effects": only those, "all" (default): both. */
  section?: "all" | "settings" | "effects";
}

export default function RenderOptionsForm({ value, onChange, fragmovie, section = "all" }: Props) {
  const { t } = useI18n();
  const o = t.opts;
  const set = (changes: Partial<RenderOptions>) => onChange({ ...value, ...changes });
  // Changing one cinematic setting by hand turns the style into "Custom".
  const setLook = (changes: Partial<RenderOptions>) => set({ ...changes, style: "custom" });
  const styles = fragmovie ? REEL_STYLES : CLIP_STYLES;
  const pickStyle = (style: string) =>
    set(style in styles ? { style, ...styles[style as keyof typeof styles] } : { style });

  const effects = (
    <>
      <label className="toggle switch">
        <input type="checkbox" role="switch" checked={!!value.speedRamp} onChange={(e) => setLook({ speedRamp: e.target.checked })} />
        <span>{o.speedRamp} <small>{o.speedRampHint}</small></span>
      </label>
      {fragmovie && (
        <label className="toggle switch">
          <input type="checkbox" role="switch" checked={!!value.beatSync} onChange={(e) => setLook({ beatSync: e.target.checked })} />
          <span>{o.beatSync} <small>{o.beatSyncHint}</small></span>
        </label>
      )}
      <label className="toggle switch">
        <input type="checkbox" role="switch" checked={!!value.motionBlur} onChange={(e) => setLook({ motionBlur: e.target.checked })} />
        <span>{o.motionBlur} <small>{o.motionBlurHint}</small></span>
      </label>
      <label className="toggle switch">
        <input type="checkbox" role="switch" checked={!!value.letterbox} disabled={value.format === "9:16"}
               onChange={(e) => setLook({ letterbox: e.target.checked })} />
        <span>{o.letterbox} <small>{value.format === "9:16" ? o.letterbox916 : o.letterboxHint}</small></span>
      </label>
      {fragmovie && (
        <label className="toggle switch">
          <input type="checkbox" role="switch" checked={!!value.intro} onChange={(e) => setLook({ intro: e.target.checked })} />
          <span>{o.intro} <small>{o.introHint}</small></span>
        </label>
      )}
      <label className="toggle switch">
        <input type="checkbox" role="switch" checked={!!value.hitFx} onChange={(e) => setLook({ hitFx: e.target.checked })} />
        <span>{o.hitFx} <small>{o.hitFxHint}</small></span>
      </label>
      <label className="toggle switch">
        <input type="checkbox" role="switch" checked={!!value.killCounter} onChange={(e) => setLook({ killCounter: e.target.checked })} />
        <span>{o.killCounter} <small>{o.killCounterHint}</small></span>
      </label>
      <label className="toggle switch">
        <input type="checkbox" role="switch" checked={!!value.nameTags} onChange={(e) => setLook({ nameTags: e.target.checked })} />
        <span>
          {fragmovie ? o.nameTags : o.nameTag} <small>{fragmovie ? o.nameTagsHint : o.nameTagHint}</small>
        </span>
      </label>
      <label className="toggle switch">
        <input type="checkbox" role="switch" checked={value.killfeed} onChange={(e) => set({ killfeed: e.target.checked })} />
        <span>{o.killfeed}</span>
      </label>
      <label className="toggle switch">
        <input type="checkbox" role="switch" checked={value.hideHud} onChange={(e) => set({ hideHud: e.target.checked })} />
        <span>{o.hideHud}</span>
      </label>
    </>
  );

  if (section === "effects") {
    return <div className="toggles switches effects-grid">{effects}</div>;
  }

  const currentStyle = value.style ?? (fragmovie ? "hype" : "clean");

  return (
    <div className="options">
      <div className="field">
        <span className="field-label">{o.format}</span>
        <div className="segmented">
          <button type="button" className={value.format === "16:9" ? "on" : ""} onClick={() => set({ format: "16:9" })}>
            16:9
          </button>
          <button type="button" className={value.format === "9:16" ? "on" : ""} onClick={() => set({ format: "9:16" })}>
            {o.tiktok}
          </button>
        </div>
      </div>

      <div className="field">
        <span className="field-label">{o.camera}</span>
        <div className="segmented grid-2">
          {(["pov", "enemy", "killcam", "replays"] as const).map((v) => (
            <button key={v} type="button" className={value.camera === v ? "on" : ""} onClick={() => set({ camera: v })}>
              {o.cameras[v]}
            </button>
          ))}
        </div>
        {value.camera === "enemy" && <span className="field-hint">{o.enemyHint}</span>}
        {value.camera === "killcam" && <span className="field-hint">{o.killcamHint}</span>}
        {value.camera === "replays" && <span className="field-hint">{o.replaysHint}</span>}
        {value.camera !== "pov" && <span className="field-hint">{o.oldMatchHint}</span>}
      </div>

      <div className="field">
        <span className="field-label">{o.quality}</span>
        <div className="segmented">
          {(["hd", "fhd", "2k"] as const).map((v) => (
            <button key={v} type="button" className={value.quality === v ? "on" : ""} onClick={() => set({ quality: v })}>
              {o.qualities[v]}
            </button>
          ))}
        </div>
        {value.quality === "2k" && <span className="field-hint">{o.bigger}</span>}
      </div>

      <div className="field">
        <span className="field-label">{o.frameRate}</span>
        <div className="segmented">
          {([60, 90, 120] as const).map((v) => (
            <button key={v} type="button" className={value.fps === v ? "on" : ""} onClick={() => set({ fps: v })}>
              {v} fps
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="field-label">
          {o.style}
          {currentStyle === "custom" && <span className="field-label-note"> · {o.styles.custom}</span>}
        </span>
        <div className="looks" role="radiogroup" aria-label={o.style}>
          {Object.keys(REEL_STYLES).map((v) => (
            <button key={v} type="button" role="radio" aria-checked={currentStyle === v}
                    className={currentStyle === v ? "look on" : "look"} onClick={() => pickStyle(v)}>
              <span className="look-swatch" style={{ background: LOOK_SWATCH[v] }} aria-hidden="true" />
              {o.styles[v]}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="field-label">{o.grade}</span>
        <div className="grades" role="radiogroup" aria-label={o.grade}>
          {(["natural", "punchy", "teal-orange", "warm", "cold", "bw"] as const).map((v) => (
            <button key={v} type="button" role="radio" aria-checked={(value.grade ?? "natural") === v} title={o.grades[v]}
                    aria-label={o.grades[v]} className={(value.grade ?? "natural") === v ? "grade on" : "grade"}
                    style={{ background: GRADE_SWATCH[v] }} onClick={() => setLook({ grade: v })} />
          ))}
        </div>
      </div>

      {fragmovie && (
        <label className="field">
          <span className="field-label">{o.music}</span>
          <select value={value.music} onChange={(e) => set({ music: e.target.value })}>
            {["track-1", "track-2", "track-3", "none"].map((v) => <option key={v} value={v}>{o.tracks[v]}</option>)}
          </select>
        </label>
      )}

      {fragmovie && (
        <div className="field">
          <span className="field-label">{o.transition}</span>
          <div className="segmented grid-3">
            {(["whip", "flash", "fade", "zoom", "slide", "cut"] as const).map((v) => (
              <button key={v} type="button" className={value.transition === v ? "on" : ""} onClick={() => setLook({ transition: v })}>
                {o.transitions[v]}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="field">
        <span className="field-label">{o.slowMotion}</span>
        <div className="segmented">
          {(["off", "last", "all"] as const).map((v) => (
            <button key={v} type="button" className={value.slowMotion === v ? "on" : ""} onClick={() => set({ slowMotion: v })}>
              {o.slow[v]}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="field-label">{o.voice}</span>
        <div className="segmented">
          {(["team", "all", "off"] as const).map((v) => (
            <button key={v} type="button" className={value.voice === v ? "on" : ""} onClick={() => set(v === "off" ? { voice: v, subtitles: "off" } : { voice: v })}>
              {o.voices[v]}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="field-label">{o.subtitles}</span>
        <div className="segmented">
          {(["off", "original", "en", "ru", "uz"] as const).map((v) => (
            <button key={v} type="button" className={(value.subtitles ?? "off") === v ? "on" : ""} title={o.subs[v]}
                    disabled={value.voice === "off" && v !== "off"} onClick={() => set({ subtitles: v })}>
              {v === "off" || v === "original" ? o.subs[v] : v.toUpperCase()}
            </button>
          ))}
        </div>
        <span className="field-hint">{value.voice === "off" ? o.subsOff : o.subsHint}</span>
      </div>

      {section === "all" && (
        <fieldset className="toggles switches">
          <legend className="field-label">{o.effects}</legend>
          {effects}
        </fieldset>
      )}
    </div>
  );
}
