"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import type { Render } from "@/lib/types";

type Target = "telegram" | "instagram" | "native";

/**
 * Download and Share for a finished video.
 *
 * Full (video page): Download, then Share options as buttons: Telegram, Instagram, Copy link and,
 * where the device has one, its own share sheet. Compact (clip cards): Download + a Share button
 * that opens a small menu with the same options.
 *
 * Sharing sends the video file itself through the device's share sheet where possible (phones and
 * browsers that support it), because our video links expire. Otherwise Telegram gets a link,
 * Instagram gets the video downloaded with a hint (Instagram can't receive posts from a website).
 */
export default function ClipActions({ render, compact = false }: { render: Render; compact?: boolean }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState<Target | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  // iPhone/iPad: Safari saves downloads to Files, not Photos, and the share sheet only opens straight
  // from a tap (not after a long download). So there the video is fetched ahead of time and the button
  // opens the share sheet with the file, where "Save Video" puts it in Photos.
  const [isIos, setIsIos] = useState(false);
  const [ready, setReady] = useState<File | null>(null);

  useEffect(() => {
    setCanNativeShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
    setIsIos(/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
  }, []);

  const readyUrl = render.status === "DONE" ? render.videoUrl : null;
  const readyTitle = render.title || t.share.defaultTitle;
  useEffect(() => {
    if (!isIos || compact || !readyUrl || typeof navigator.canShare !== "function") return;
    let gone = false;
    fetch(readyUrl)
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => {
        if (gone || !b) return;
        const f = new File([b], fileName(readyTitle), { type: "video/mp4" });
        if (navigator.canShare({ files: [f] })) setReady(f);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [isIos, compact, readyUrl, readyTitle]);

  // Close the share menu on outside click or Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  if (render.status !== "DONE" || !render.videoUrl) return null;
  const videoUrl = render.videoUrl;
  const title = render.title || t.share.defaultTitle;
  const text = t.share.madeWith(title);

  async function shareFile(): Promise<boolean> {
    if (typeof navigator === "undefined" || !navigator.canShare) return false;
    if (ready) {
      try {
        await navigator.share({ files: [ready], title, text });
      } catch (e) {
        if ((e as Error).name !== "AbortError") throw e;
      }
      return true;
    }
    // Ask with an empty file first so we don't download a big video for nothing.
    const probe = new File([], "clip.mp4", { type: "video/mp4" });
    if (!navigator.canShare({ files: [probe] })) return false;
    const res = await fetch(videoUrl);
    if (!res.ok) return false;
    const file = new File([await res.blob()], fileName(title), { type: "video/mp4" });
    if (!navigator.canShare({ files: [file] })) return false;
    try {
      await navigator.share({ files: [file], title, text });
    } catch (e) {
      // Closing the share sheet isn't an error.
      if ((e as Error).name !== "AbortError") throw e;
    }
    return true;
  }

  async function share(target: Target) {
    setMenuOpen(false);
    setBusy(target);
    setHint(null);
    try {
      let shared = false;
      try {
        shared = await shareFile();
      } catch {
        shared = false;
      }
      if (shared) return;

      if (target === "telegram") {
        const url = `https://t.me/share/url?url=${encodeURIComponent(videoUrl)}&text=${encodeURIComponent(text)}`;
        window.open(url, "_blank", "noopener,noreferrer");
      } else if (target === "instagram") {
        download();
        setHint(t.share.instagramHint);
        window.open("https://www.instagram.com/", "_blank", "noopener,noreferrer");
      } else {
        try {
          await navigator.share({ title, text, url: videoUrl });
        } catch (e) {
          if ((e as Error).name !== "AbortError") await copyLink();
        }
      }
    } finally {
      setBusy(null);
    }
  }

  async function copyLink() {
    setMenuOpen(false);
    try {
      await navigator.clipboard.writeText(videoUrl);
      setCopied(true);
      setHint(t.share.copiedHint);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setHint(t.share.copyFailed);
    }
  }

  function download() {
    if (isIos) {
      if (ready) {
        setHint(t.share.iosSaveHint);
        navigator.share({ files: [ready], title }).catch(() => {});
        return;
      }
      if (compact) {
        // Cards don't load the video ahead: the video page does, with Save to Photos.
        window.location.href = `/renders/${render.id}`;
        return;
      }
      if (typeof navigator.canShare === "function") {
        setHint(t.share.iosPreparing);
        return;
      }
    }
    const a = document.createElement("a");
    a.href = render.downloadUrl ?? videoUrl;
    a.download = fileName(title);
    a.rel = "noreferrer";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  const options = (
    <>
      <ShareOption icon={<TelegramIcon />} label="Telegram" busy={busy === "telegram"} disabled={busy !== null}
                   className="share-telegram" onClick={() => share("telegram")} />
      <ShareOption icon={<InstagramIcon />} label="Instagram" busy={busy === "instagram"} disabled={busy !== null}
                   className="share-instagram" onClick={() => share("instagram")} />
      <ShareOption icon={<TikTokIcon />} label={`TikTok · ${t.common.soon}`} disabled className="share-soon" onClick={() => {}} />
      <ShareOption icon={copied ? <CheckIcon /> : <LinkIcon />} label={copied ? t.share.copied : t.share.copy}
                   disabled={busy !== null} onClick={copyLink} />
      {canNativeShare && (
        <ShareOption icon={<ShareIcon />} label={t.share.more} busy={busy === "native"} disabled={busy !== null}
                     onClick={() => share("native")} />
      )}
    </>
  );

  if (compact) {
    return (
      <div className="clip-actions compact">
        <div className="clip-actions-row">
          <button type="button" className="btn btn-sm" onClick={download}>
            <DownloadIcon /> {t.share.download}
          </button>
          <div className="share-wrap" ref={menuRef}>
            <button type="button" className={menuOpen ? "btn btn-ghost btn-sm share-btn open" : "btn btn-ghost btn-sm share-btn"}
                    onClick={() => setMenuOpen((o) => !o)} aria-haspopup="menu" aria-expanded={menuOpen}
                    title={t.share.share} aria-label={t.share.share} disabled={busy !== null}>
              {busy ? <span className="spinner-sm" aria-hidden="true" /> : <ShareIcon />}
            </button>
            {menuOpen && (
              <div className="share-menu" role="menu" aria-label={t.share.share}>
                <span className="share-menu-title">{t.share.shareVideo}</span>
                {options}
              </div>
            )}
          </div>
        </div>
        {hint && <p className="muted small clip-actions-hint">{hint}</p>}
      </div>
    );
  }

  return (
    <div className="clip-actions">
      <button type="button" className="btn btn-lg btn-block" onClick={download}>
        <DownloadIcon /> {t.share.downloadMp4}
      </button>
      <span className="share-label">{t.share.share}</span>
      <div className="share-grid">{options}</div>
      {hint && <p className="muted small clip-actions-hint">{hint}</p>}
    </div>
  );
}

function ShareOption({ icon, label, onClick, busy, disabled, className = "" }: {
  icon: React.ReactNode; label: string; onClick: () => void; busy?: boolean; disabled?: boolean; className?: string;
}) {
  const { t } = useI18n();
  return (
    <button type="button" role="menuitem" className={`share-option ${className}`} onClick={onClick} disabled={disabled}>
      <span className="share-option-icon">{icon}</span>
      <span>{busy ? t.share.preparing : label}</span>
    </button>
  );
}

function fileName(title: string) {
  return `${title.replace(/[^\w .-]+/g, "_").trim() || "cshighlite-clip"}.mp4`;
}

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

function DownloadIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" {...stroke} strokeWidth={2.2} aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>;
}

function ShareIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" />
      <path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4" />
    </svg>
  );
}

function LinkIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </svg>
  );
}

function CheckIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" {...stroke} strokeWidth={2.5} aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>;
}

function TelegramIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M21.4 4.2 2.9 11.3c-1.3.5-1.2 1.2-.2 1.5l4.7 1.5 1.8 5.6c.2.6.4.8.9.8.4 0 .6-.2.9-.4l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l3.1-14.7c.3-1.3-.5-1.9-1.4-1.5ZM9.1 14l9.2-5.8c.4-.3.8-.1.5.2l-7.8 7.1-.3 3.3L9.1 14Z" />
    </svg>
  );
}

function TikTokIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M16.6 3c.4 2.2 1.7 3.6 3.9 3.8v3.1c-1.4.1-2.7-.3-3.9-1.1v6.4c0 3.6-3 5.8-6 5.8-3.3 0-5.6-2.6-5.6-5.6 0-3.4 3-6 6.6-5.5v3.2c-1.7-.4-3.4.7-3.4 2.4 0 1.4 1.1 2.4 2.4 2.4 1.5 0 2.6-1 2.6-2.9V3h3.4Z" />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}
