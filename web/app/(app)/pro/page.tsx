"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { api } from "@/lib/api";
import { longDate, som } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { PaymentConfig, PaymentOrder } from "@/lib/types";

/** Pro: what you get, the price, and Pay with Payme / Click. */
export default function ProPage() {
  const { t, locale } = useI18n();
  const { me } = useMe();
  const [config, setConfig] = useState<PaymentConfig | null>(null);
  const router = useRouter();
  const [opening, setOpening] = useState<"payme" | "click" | null>(null);
  const [waiting, setWaiting] = useState<PaymentOrder | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.paymentConfig().then(setConfig).catch((e) => setError(e.message));
    api.waitingOrder().then((o) => setWaiting(o ?? null)).catch(() => {});
  }, []);

  const isPro = me.plan === "PRO";
  const forever = isPro && !me.proUntil;
  const price = config ? som(config.proMonthSom) : "25 000";

  async function pay(provider: "payme" | "click") {
    setOpening(provider);
    setError(null);
    try {
      const res = await api.checkout(1, locale, provider);
      if (!res.url) router.push(`/pro/click?order=${res.orderId}`);
      else window.location.href = res.url;
    } catch (e) {
      setError((e as Error).message);
      setOpening(null);
    }
  }

  const anyPay = !!config && (config.payme || config.click);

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

        {waiting && (
          <Link href={`/pro/click?order=${waiting.id}`} className="alert pro-waiting">
            <span className="sync-dot" aria-hidden="true" />
            {t.pro.waitingBanner(waiting.code)}
          </Link>
        )}

        {!forever && (
          anyPay ? (
            <div className="pro-pay-row">
              {config!.click && (
                <button type="button" className="btn btn-lg btn-block pro-pay pro-pay-click" onClick={() => pay("click")} disabled={!!opening}>
                  {opening === "click" ? t.pro.opening.replace("Payme", "Click") : isPro ? `${t.pro.extend} · Click` : t.pro.payClick}
                </button>
              )}
              {config!.payme && (
                <button type="button" className={config!.click ? "btn btn-lg btn-block btn-ghost" : "btn btn-lg btn-block pro-pay"} onClick={() => pay("payme")} disabled={!!opening}>
                  {opening === "payme" ? t.pro.opening : isPro ? (config!.click ? `${t.pro.extend} · Payme` : t.pro.extend) : t.pro.payPayme}
                </button>
              )}
            </div>
          ) : (
            <>
              <button type="button" className="btn btn-lg btn-block" disabled>{config ? t.pro.soon : t.pro.opening}</button>
              {config && <p className="muted small">{t.pro.soonNote}</p>}
            </>
          )
        )}

        <div className="pro-methods" aria-label={t.pro.methods}>
          {(!config || config.click) && <span className="pro-method click">Click</span>}
          {(!config || config.payme || !config.click) && <span className="pro-method payme">Payme</span>}
          <span className="pro-method">Uzcard</span>
          <span className="pro-method">Humo</span>
        </div>
        <p className="muted small">{!config?.click ? t.pro.payNote : !config.clickAuto ? (config.payme ? t.pro.payNote : t.pro.clickSub) : config.payme ? t.pro.payNoteBoth : t.pro.payNoteClick}</p>
        <p className="muted small">{t.pro.noAutoRenew}</p>
      </section>
    </div>
  );
}
