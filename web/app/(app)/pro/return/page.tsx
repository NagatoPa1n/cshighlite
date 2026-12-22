"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { api } from "@/lib/api";
import { longDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { PaymentOrder } from "@/lib/types";

/** Payme or Click sends the user back here. We ask the server until the payment shows up (about 2 minutes at most). */
export default function ProReturnPage() {
  return (
    <Suspense fallback={<div className="spinner" />}>
      <ProReturn />
    </Suspense>
  );
}

function ProReturn() {
  const { t } = useI18n();
  const { setMe } = useMe();
  const orderId = useSearchParams().get("order");
  const [order, setOrder] = useState<PaymentOrder | null>(null);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!orderId) return;
    let tries = 0;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const o = await api.paymentOrder(orderId);
        if (stop) return;
        setOrder(o);
        if (o.status === "PAID") {
          api.me().then(setMe).catch(() => {});
          return;
        }
        if (o.status === "CANCELLED") return;
      } catch (e) {
        if (!stop) setError((e as Error).message);
        return;
      }
      tries += 1;
      if (tries === 20) setSlow(true);
      if (tries < 60) timer = setTimeout(poll, tries < 20 ? 2000 : 5000);
    };
    poll();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [orderId, setMe]);

  const status = !orderId ? "missing" : error ? "error" : order?.status === "PAID" ? "paid"
    : order?.status === "CANCELLED" ? "cancelled" : slow ? "slow" : "checking";

  return (
    <div className="pro-page">
      <section className={`pro-card pro-result ${status}`} aria-live="polite">
        {status === "checking" && (
          <>
            <div className="spinner" />
            <h1>{t.pro.checking}</h1>
            <p className="muted">{t.pro.checkingNote}</p>
          </>
        )}
        {status === "slow" && (
          <>
            <div className="spinner" />
            <h1>{order?.provider === "CLICK" ? t.pro.slow.replace("Payme", "Click") : t.pro.slow}</h1>
            <p className="muted">{t.pro.slowNote}</p>
          </>
        )}
        {status === "paid" && (
          <>
            <span className="pro-result-icon" aria-hidden="true">
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#0b0b0c" strokeWidth="3"><path d="M5 12l5 5 9-10" /></svg>
            </span>
            <h1>{t.pro.paid}</h1>
            <p className="muted">{order?.proUntil ? t.pro.paidNote(longDate(order.proUntil, t)) : t.pro.activeForever}</p>
            <Link href="/fragmovie" className="btn btn-lg">{t.pro.makeReel}</Link>
          </>
        )}
        {status === "cancelled" && (
          <>
            <h1>{t.pro.cancelled}</h1>
            <p className="muted">{t.pro.cancelledNote}</p>
            <Link href="/pro" className="btn btn-lg">{t.pro.tryAgain}</Link>
          </>
        )}
        {(status === "error" || status === "missing") && (
          <>
            {error && <div className="alert alert-bad">{error}</div>}
            <Link href="/pro" className="btn btn-ghost">{t.pro.backToPro}</Link>
          </>
        )}
      </section>
    </div>
  );
}
