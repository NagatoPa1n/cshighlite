"use client";

import { useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { api } from "@/lib/api";
import { longDate, som } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { PaymentConfig } from "@/lib/types";

/** Pro: what you get, the price, and "Pay with Payme". */
export default function ProPage() {
  const { t, locale } = useI18n();
  const { me } = useMe();
  const [config, setConfig] = useState<PaymentConfig | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.paymentConfig().then(setConfig).catch((e) => setError(e.message));
  }, []);

  const isPro = me.plan === "PRO";
  const forever = isPro && !me.proUntil;
  const price = config ? som(config.proMonthSom) : "25 000";

  async function pay() {
    setOpening(true);
    setError(null);
    try {
      const { url } = await api.checkout(1, locale);
      window.location.href = url;
    } catch (e) {
      setError((e as Error).message);
      setOpening(false);
    }
  }

  return (
    <div className="pro-page">
      <div className="page-head">
        <div>
          <h1>{t.pro.title}</h1>
          <p className="muted">{t.pro.sub}</p>
        </div>
      </div>

      {error && <div className="alert alert-bad">{error}</div>}

      <section className="pro-card">
        <div className="pro-card-top">
          <span className="plan">PRO</span>
          {isPro && (
            <span className="pro-status">
              <span className="sync-dot" aria-hidden="true" />
              {forever ? t.pro.activeForever : t.pro.activeUntil(longDate(me.proUntil!, t))}
            </span>
          )}
        </div>

        <p className="plan-price"><b>{price}</b> {t.pro.perMonth}</p>

        <ul className="pro-list">
          {t.landing.proList.map((x) => (
            <li key={x}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ff5a00" strokeWidth="2.6" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
              {x}
            </li>
          ))}
        </ul>

        {!forever && (
          config?.payme ? (
            <button type="button" className="btn btn-lg btn-block pro-pay" onClick={pay} disabled={opening}>
              {opening ? t.pro.opening : isPro ? t.pro.extend : t.pro.payPayme}
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-lg btn-block" disabled>{config ? t.pro.soon : t.pro.opening}</button>
              {config && <p className="muted small">{t.pro.soonNote}</p>}
            </>
          )
        )}

        <div className="pro-methods" aria-label={t.pro.methods}>
          <span className="pro-method payme">Payme</span>
          <span className="pro-method">Uzcard</span>
          <span className="pro-method">Humo</span>
        </div>
        <p className="muted small">{t.pro.payNote}</p>
        <p className="muted small">{t.pro.noAutoRenew}</p>
      </section>
    </div>
  );
}
