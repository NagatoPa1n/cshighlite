"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { api } from "@/lib/api";
import { som, timeAgo } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { AdminPaymentOrder } from "@/lib/types";

/** The owner's page: match each Click payment with Click Business, then confirm or reject it. */
export default function AdminPaymentsPage() {
  const { t } = useI18n();
  const { me } = useMe();
  const [orders, setOrders] = useState<AdminPaymentOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [sure, setSure] = useState<string | null>(null);

  const load = useCallback(() => {
    api.adminPayments().then(setOrders).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!me.admin) return;
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [me.admin, load]);

  async function act(o: AdminPaymentOrder, what: "confirm" | "reject") {
    const key = `${what}-${o.id}`;
    if (sure !== key) {
      setSure(key);
      return;
    }
    setSure(null);
    setBusy(o.id);
    setError(null);
    try {
      const done = what === "confirm" ? await api.adminConfirm(o.id) : await api.adminReject(o.id);
      setOrders((list) => (list ?? []).map((x) => (x.id === done.id ? done : x)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  if (!me.admin) {
    return (
      <div className="pro-page">
        <section className="pro-card pro-result">
          <h1>403</h1>
          <Link href="/" className="btn btn-ghost">{t.pro.backToPro}</Link>
        </section>
      </div>
    );
  }

  const open = (orders ?? []).filter((o) => o.status === "WAITING" || o.status === "NEW");
  const done = (orders ?? []).filter((o) => o.status === "PAID" || o.status === "CANCELLED");

  const row = (o: AdminPaymentOrder) => {
    const pending = o.status === "WAITING" || o.status === "NEW";
    return (
      <li key={o.id} className={`admin-pay ${o.status.toLowerCase()}`}>
        {o.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="admin-pay-avatar" src={o.avatarUrl} alt="" width={40} height={40} />
        ) : (
          <span className="admin-pay-avatar" aria-hidden="true">{o.nickname.slice(0, 1).toUpperCase()}</span>
        )}
        <div className="admin-pay-main">
          <div className="admin-pay-top">
            <b>{o.nickname}</b>
            <span className="admin-pay-code">{o.code}</span>
            <span className="admin-pay-sum">{som(o.amountSom)} {t.pro.perMonth.split(" / ")[0]}</span>
          </div>
          <div className="muted small">
            {o.status === "WAITING" && o.claimedAt && t.pro.adminSaidPaid(timeAgo(o.claimedAt, t))}
            {o.status === "NEW" && t.pro.adminStarted(timeAgo(o.createdAt, t))}
            {o.status === "PAID" && t.pro.adminConfirmed(o.reviewedBy ?? "?")}
            {o.status === "CANCELLED" && t.pro.adminRejected(o.reviewedBy ?? "?")}
            {!pending && ` · ${timeAgo(o.paidAt ?? o.cancelledAt ?? o.createdAt, t)}`}
          </div>
        </div>
        {pending && (
          <div className="admin-pay-actions">
            <button type="button" className="btn btn-sm admin-ok" disabled={busy === o.id} onClick={() => act(o, "confirm")}>
              {sure === `confirm-${o.id}` ? t.pro.adminSure : t.pro.adminConfirm}
            </button>
            <button type="button" className="btn btn-sm btn-ghost admin-no" disabled={busy === o.id} onClick={() => act(o, "reject")}>
              {sure === `reject-${o.id}` ? t.pro.adminSure : t.pro.adminReject}
            </button>
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="pro-page admin-page">
      <div className="page-head">
        <div>
          <h1>{t.pro.adminTitle}</h1>
          <p className="muted">{t.pro.adminSub}</p>
        </div>
      </div>
      {error && <div className="alert alert-bad">{error}</div>}
      {!orders ? (
        <div className="spinner" />
      ) : (
        <>
          <h2 className="admin-h">{t.pro.adminWaiting} <span className="admin-count">{open.length}</span></h2>
          {open.length ? <ul className="admin-list">{open.map(row)}</ul> : <p className="muted">{t.pro.adminNone}</p>}
          {done.length > 0 && (
            <>
              <h2 className="admin-h">{t.pro.adminDone}</h2>
              <ul className="admin-list">{done.map(row)}</ul>
            </>
          )}
        </>
      )}
    </div>
  );
}
