"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { Render } from "@/lib/types";

/**
 * Deletes a finished or failed video after asking in a CSHighlite-style confirmation window.
 * Videos still rendering can't be deleted (the button isn't shown for them; the backend refuses too).
 * icon: a small trash button for cards and lists; otherwise a full-width "Delete video" button.
 */
export default function DeleteClipButton({
  render,
  onDeleted,
  icon = false,
}: {
  render: Render;
  onDeleted: () => void;
  icon?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy]);

  if (render.status !== "DONE" && render.status !== "FAILED") return null;
  const name = render.title || t.common.untitled;

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api.deleteRender(render.id);
      setOpen(false);
      onDeleted();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <>
      {icon ? (
        <button type="button" className="btn btn-ghost btn-sm btn-delete" onClick={() => setOpen(true)}
                title={t.del.button} aria-label={t.del.aria(name)}>
          <TrashIcon />
        </button>
      ) : (
        <button type="button" className="btn btn-ghost btn-block btn-delete" onClick={() => setOpen(true)}>
          <TrashIcon /> {t.del.button}
        </button>
      )}

      {open && createPortal(
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && setOpen(false)}>
          <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby={`del-${render.id}`}
               aria-describedby={`del-d-${render.id}`}>
            <span className="modal-icon" aria-hidden="true"><TrashIcon size={22} /></span>
            <h2 id={`del-${render.id}`}>{render.kind === "FRAGMOVIE" ? t.del.confirmReel : t.del.confirmClip}</h2>
            <p id={`del-d-${render.id}`} className="muted">
              <b className="modal-name">“{name}”</b> {t.del.text}
            </p>
            {error && <div className="alert alert-bad">{error}</div>}
            <div className="modal-actions">
              <button ref={cancelRef} type="button" className="btn btn-ghost" onClick={() => setOpen(false)} disabled={busy}>
                {t.del.cancel}
              </button>
              <button type="button" className="btn btn-danger" onClick={remove} disabled={busy}>
                {busy ? t.del.deleting : t.del.delete}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

function TrashIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
         strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />
    </svg>
  );
}
