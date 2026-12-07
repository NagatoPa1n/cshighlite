"use client";

import { useEffect, useRef, useState } from "react";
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
  const [busy, setBusy] = useState<Target | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCanNativeShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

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
  const title = render.title || "My CS2 highlight";
  const text = `${title} - made with CSHighlite`;

  async function shareFile(): Promise<boolean> {
    if (typeof navigator === "undefined" || !navigator.canShare) return false;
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
        setHint("Instagram can't take posts from a website. The video is downloading: post it from the Instagram app or instagram.com.");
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
      setHint("Link copied. It works for a few hours; download the video to keep it.");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setHint("Couldn't copy the link. Download the video instead.");
    }
  }

  function download() {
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
      <ShareOption icon={copied ? <CheckIcon /> : <LinkIcon />} label={copied ? "Link copied" : "Copy link"}
                   disabled={busy !== null} onClick={copyLink} />
      {canNativeShare && (
        <ShareOption icon={<ShareIcon />} label="More…" busy={busy === "native"} disabled={busy !== null}
                     onClick={() => share("native")} />
      )}
    </>
  );

  if (compact) {
    return (
      <div className="clip-actions compact">
        <div className="clip-actions-row">
          <button type="button" className="btn btn-sm" onClick={download}>
            <DownloadIcon /> Download
          </button>
          <div className="share-wrap" ref={menuRef}>
            <button type="button" className={menuOpen ? "btn btn-ghost btn-sm share-btn open" : "btn btn-ghost btn-sm share-btn"}
                    onClick={() => setMenuOpen((o) => !o)} aria-haspopup="menu" aria-expanded={menuOpen}
                    title="Share" aria-label="Share" disabled={busy !== null}>
              {busy ? <span className="spinner-sm" aria-hidden="true" /> : <ShareIcon />}
            </button>
            {menuOpen && (
              <div className="share-menu" role="menu" aria-label="Share">
                <span className="share-menu-title">Share video</span>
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
        <DownloadIcon /> Download MP4
      </button>
      <span className="share-label">Share</span>
      <div className="share-grid">{options}</div>
      {hint && <p className="muted small clip-actions-hint">{hint}</p>}
    </div>
  );
}

function ShareOption({ icon, label, onClick, busy, disabled, className = "" }: {
  icon: React.ReactNode; label: string; onClick: () => void; busy?: boolean; disabled?: boolean; className?: string;
}) {
  return (
    <button type="button" role="menuitem" className={`share-option ${className}`} onClick={onClick} disabled={disabled}>
      <span className="share-option-icon">{icon}</span>
      <span>{busy ? "Preparing…" : label}</span>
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

function InstagramIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}
