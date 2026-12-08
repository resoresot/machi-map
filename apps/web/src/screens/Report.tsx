import { useState } from 'react';
import type { Release } from '@machi/domain';
import { Page } from './Screens';

type Status = 'idle' | 'sending' | 'done' | 'error' | 'limited';

/** 訂正依頼 (F13): no personal data required, honeypot, 10–500 chars, server re-validates. */
export function ReportScreen({ release, spotId, nav }: { release: Release; spotId: string | null; nav: (to: string) => void }) {
  const spot = spotId ? release.spots.find((s) => s.id === spotId) : null;
  const [kind, setKind] = useState('info');
  const [msg, setMsg] = useState('');
  const [hp, setHp] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const len = [...msg.trim()].length;
  const valid = len >= 10 && len <= 500;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || status === 'sending') return;
    setStatus('sending');
    try {
      const r = await fetch('/api/v1/reports', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ spotId: spot?.id ?? null, kind, message: msg.trim(), website: hp }) });
      setStatus(r.status === 201 ? 'done' : r.status === 429 ? 'limited' : 'error');
    } catch { setStatus('error'); }
  };
  if (status === 'done') return (
    <Page title="送信しました" onBack={() => nav(spot ? `/s/${spot.id}` : '/')} className="page-report">
      <div className="empty"><p className="empty-title">ありがとうございます</p><p>内容を確認し、根拠が確かめられたら地図に反映します。お返事はしていません。</p>
        <button type="button" className="btn-primary" onClick={() => nav(spot ? `/s/${spot.id}` : '/')}>もどる</button></div>
    </Page>
  );
  return (
    <Page title="訂正・掲載のご連絡" onBack={() => nav(spot ? `/s/${spot.id}` : '/about')} className="page-report">
      <form className="report-form" onSubmit={submit} noValidate>
        <p className="lead">{spot ? <>「<strong>{spot.name}</strong>」についてお知らせください。</> : 'まちマップの情報についてお知らせください。'}お名前や連絡先は必要ありません。</p>
        <fieldset>
          <legend>内容</legend>
          {[['info', '情報が違う（営業時間・場所など）'], ['amenity', '子連れ設備を知っている'], ['closed', '閉店・移転している'], ['owner', 'お店の方からの掲載・削除の依頼'], ['other', 'そのほか']].map(([v, l]) => (
            <label key={v} className="radio"><input type="radio" name="kind" value={v} checked={kind === v} onChange={() => setKind(v)} /><span>{l}</span></label>
          ))}
        </fieldset>
        <label className="field">
          <span>くわしく（10〜500文字）</span>
          <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={6} maxLength={600} required aria-describedby="msg-help" placeholder="例：ベビーカーのまま入れました（2026年11月）" />
          <small id="msg-help" className={len > 500 ? 'err' : ''}>{len}/500　個人を特定できる情報（お子さんの名前など）は書かないでください。</small>
        </label>
        <label className="hp" aria-hidden="true">ウェブサイト<input tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} name="website" /></label>
        {status === 'error' && <p className="notice err" role="alert">送信できませんでした。時間をおいてもう一度お試しください。</p>}
        {status === 'limited' && <p className="notice err" role="alert">短い時間に送信が続いたため受け付けを止めています。しばらくしてからお試しください。</p>}
        <button type="submit" className="btn-primary wide" disabled={!valid || status === 'sending'}>{status === 'sending' ? '送信中…' : '送信する'}</button>
        <p className="fine">送られた内容は公開されません。運営者が確認し、根拠が確かめられた情報だけを反映します。</p>
      </form>
    </Page>
  );
}
