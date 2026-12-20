"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { api } from "@/lib/api";
import { longDate, som } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { PaymentConfig, PaymentOrder } from "@/lib/types";

/**
 * Click Business (self-employed) has no payment API: the user pays by QR, taps "I've paid",
 * and the owner confirms it by hand on /admin/payments. This page waits for that.
 */
export default function ProClickPage() {
  return (
    <Suspense fallback={<div className="spinner" />}>
      <ProClick />
    </Suspense>
  );
}

function ProClick() {
  const { t } = useI18n();
  const { setMe } = useMe();
  const orderId = useSearchParams().get("order");
  const [order, setOrder] = useState<PaymentOrder | null>(null);
  const [config, setConfig] = useState<PaymentConfig | null>(null);
  const [sending, setSending] = useState(false);
  const [qrOk, setQrOk] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.paymentConfig().then(setConfig).catch(() => {});
    if (!orderId) return;
    api.paymentOrder(orderId).then(setOrder).catch((e) => setError(e.message));
  }, [orderId]);

  // While the owner checks it, look again every 20 seconds.
  const status = order?.status;
  useEffect(() => {
    if (!orderId || status !== "WAITING") return;
    const timer = setInterval(async () => {
      try {
        const o = await api.paymentOrder(orderId);
        setOrder(o);
        if (o.status === "PAID") api.me().then(setMe).catch(() => {});
      } catch {
        /* try again next time */
      }
    }, 20000);
    return () => clearInterval(timer);
  }, [orderId, status, setMe]);

  async function claim() {
    if (!orderId) return;
    setSending(true);
    setError(null);
    try {
      setOrder(await api.claimPaid(orderId));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  if (!orderId || (error && !order)) {
    return (
      <div className="pro-page">
        <section className="pro-card pro-result">
          {error && <div className="alert alert-bad">{error}</div>}
          <Link href="/pro" className="btn btn-ghost">{t.pro.backToPro}</Link>
        </section>
      </div>
    );
  }
  if (!order) return <div className="spinner" />;

  if (order.status === "PAID") {
    return (
      <div className="pro-page">
        <section className="pro-card pro-result paid" aria-live="polite">
          <span className="pro-result-icon" aria-hidden="true">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#0b0b0c" strokeWidth="3"><path d="M5 12l5 5 9-10" /></svg>
          </span>
          <h1>{t.pro.paid}</h1>
          <p className="muted">{order.proUntil ? t.pro.paidNote(longDate(order.proUntil, t)) : t.pro.activeForever}</p>
          <Link href="/fragmovie" className="btn btn-lg">{t.pro.makeReel}</Link>
        </section>
      </div>
    );
  }

  if (order.status === "CANCELLED") {
    return (
      <div className="pro-page">
        <section className="pro-card pro-result cancelled" aria-live="polite">
          <h1>{order.claimedAt ? t.pro.rejected : t.pro.cancelled}</h1>
          <p className="muted">{order.claimedAt ? t.pro.rejectedNote : t.pro.cancelledNote}</p>
          <Link href="/pro" className="btn btn-lg">{t.pro.tryAgain}</Link>
        </section>
      </div>
    );
  }

  if (order.status === "WAITING") {
    return (
      <div className="pro-page">
        <section className="pro-card pro-result" aria-live="polite">
          <div className="spinner" />
          <h1>{t.pro.waiting}</h1>
          <p className="muted">{t.pro.waitingNote}</p>
          <p className="click-code-line">{t.pro.orderCode}: <b>{order.code}</b></p>
          <Link href="/pro" className="btn btn-ghost">{t.pro.backToPro}</Link>
        </section>
      </div>
    );
  }

  const amount = som(order.amountSom);
  return (
    <div className="pro-page">
      <div className="page-head">
        <div>
          <h1>{t.pro.clickTitle}</h1>
          <p className="muted">{t.pro.clickSub}</p>
        </div>
      </div>

      {error && <div className="alert alert-bad">{error}</div>}

      <section className="pro-card click-card">
        <div className="click-facts">
          <div>
            <span className="muted small">{t.pro.amount}</span>
            <b className="click-amount">{amount} <span>{t.pro.perMonth.split(" / ")[0]}</span></b>
          </div>
          <div>
            <span className="muted small">{t.pro.orderCode}</span>
            <b className="click-code">{order.code}</b>
          </div>
        </div>

        <div className="click-qr">
          {qrOk ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src="/click-qr.png" alt="Click QR" width={240} height={240} onError={() => setQrOk(false)} />
          ) : (
            <p className="muted small">{t.pro.qrMissing}</p>
          )}
        </div>
        {config?.clickPayUrl && (
          <a href={config.clickPayUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-block">{t.pro.openClick}</a>
        )}

        <ol className="click-steps">
          <li>{t.pro.clickStep1}</li>
          <li>{t.pro.clickStep2(amount)}</li>
          <li>{t.pro.clickStep3(order.code)}</li>
          <li>{t.pro.clickStep4}</li>
        </ol>

        <button type="button" className="btn btn-lg btn-block pro-pay pro-pay-click" onClick={claim} disabled={sending}>
          {sending ? t.pro.sending : t.pro.iPaid}
        </button>
        <p className="muted small">{t.pro.noAutoRenew}</p>
      </section>
    </div>
  );
}
