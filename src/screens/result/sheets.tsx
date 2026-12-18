import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../app/context';
import type { Session } from '../../app/session';
import { listSessions, saveSession, StorageError, formatBytes, type StoredSession } from '../../app/storage';
import { canvasBlob, copyText, downloadBlob, drawSummary, summaryText } from '../../app/summaryImage';
import { useI18n } from '../../i18n';
import { Icon } from '../../components/Icon';
import { Button, Notice, Sheet, Switch } from '../../components/ui';
import { EX_NAME } from '../Home';

export function SaveSheet({ open, session, onClose, onSaved }: { open: boolean; session: Session; onClose: () => void; onSaved: () => void }) {
  const app = useApp();
  const { t, lang } = useI18n();
  const [withVideo, setWithVideo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasVideo = !!session.video;
  const mb = session.video ? formatBytes(session.video.blob.size, lang) : '';
  const audio = withVideo && session.source === 'import' && session.video?.hasAudio !== false;

  useEffect(() => { if (open) { setWithVideo(false); setError(null); } }, [open]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await saveSession(session, withVideo);
      session.savedId = res.id;
      session.savedWithVideo = withVideo && !res.videoSkipped;
      app.bumpHistory();
      app.toast(res.videoSkipped ? t('saveQuota') : t('saveDone'));
      onSaved();
      onClose();
    } catch (e) {
      const code = e instanceof StorageError ? e.code : 'failed';
      setError(code === 'unavailable' ? t('saveUnavailable') : t('saveQuotaAll'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('saveTitle')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('saveCancel')}</Button>
          <Button variant="primary" icon="save" onClick={() => void save()} disabled={busy} aria-busy={busy}>{t('saveConfirm')}</Button>
        </>
      }
    >
      <fieldset className="choice-list">
        <legend className="visually-hidden">{t('saveTitle')}</legend>
        <label className={`choice ${!withVideo ? 'is-selected' : ''}`}>
          <input type="radio" name="save-mode" checked={!withVideo} onChange={() => setWithVideo(false)} />
          <span className="choice-text">
            <span className="choice-title">{t('saveDataOnly')}</span>
            <span className="choice-note">{t('saveDataOnlyNote')}</span>
          </span>
        </label>
        <label className={`choice ${withVideo ? 'is-selected' : ''} ${!hasVideo ? 'is-disabled' : ''}`}>
          <input type="radio" name="save-mode" checked={withVideo} disabled={!hasVideo} onChange={() => setWithVideo(true)} />
          <span className="choice-text">
            <span className="choice-title">{t('saveWithVideo')}</span>
            <span className="choice-note">{hasVideo ? t('saveWithVideoNote', { mb }) : t('videoUnavailable')}</span>
          </span>
        </label>
      </fieldset>
      {audio && <Notice tone="warn">{t('saveAudioWarn')}</Notice>}
      <Notice tone="info" icon="lock">{t('saveLocalNote')}</Notice>
      {error && <div role="alert"><Notice tone="warn">{error}</Notice></div>}
    </Sheet>
  );
}

export function ComparePicker({ open, session, onClose }: { open: boolean; session: Session; onClose: () => void }) {
  const app = useApp();
  const i18n = useI18n();
  const { t } = i18n;
  const [items, setItems] = useState<StoredSession[] | null>(null);
  useEffect(() => {
    if (!open) return;
    setItems(null);
    listSessions()
      .then((all) => setItems(all.filter((s) => s.exercise === session.exercise && s.view === session.view && s.id !== session.savedId && s.result.status === 'ok')))
      .catch(() => setItems([]));
  }, [open, session, app.historyVersion]);
  return (
    <Sheet open={open} onClose={onClose} title={t('comparePickTitle')}>
      <p className="muted">{t('comparePickHint')}</p>
      {items === null ? <p>{t('loading')}</p> : items.length === 0 ? (
        <Notice tone="info">{t('compareNeedAnother')}</Notice>
      ) : (
        <ul className="pick-list">
          {items.map((s) => (
            <li key={s.id}>
              <button type="button" className="pick-row" onClick={() => { onClose(); app.navigate({ name: 'compare', a: session.id, b: s.id }); }}>
                <span className="pick-main">
                  <span className="pick-title">{i18n.date(s.createdAt)}</span>
                  <span className="pick-sub num">{t('historyCount', { n: s.result.counts.total })} · {s.hasVideo ? t('historyVideo') : t('historyDataOnly')}</span>
                </span>
                <Icon name="chevronRight" size={22} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

export function SummarySheet({ open, session, onClose }: { open: boolean; session: Session; onClose: () => void }) {
  const app = useApp();
  const i18n = useI18n();
  const { t } = i18n;
  const [withDate, setWithDate] = useState(true);
  const [url, setUrl] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!open || session.source === 'demo') return;
    const c = canvasRef.current ?? document.createElement('canvas');
    canvasRef.current = c;
    drawSummary(c, session, i18n, withDate);
    let u: string | null = null;
    void canvasBlob(c).then((b) => { u = URL.createObjectURL(b); setUrl(u); });
    return () => { if (u) URL.revokeObjectURL(u); setUrl(null); };
  }, [open, withDate, session, i18n]);

  const fileName = `FormIQ-${t(EX_NAME[session.exercise])}-${new Date(session.createdAt).toISOString().slice(0, 10)}.png`;
  const share = async () => {
    const c = canvasRef.current;
    if (!c) return;
    const blob = await canvasBlob(c);
    const file = new File([blob], fileName, { type: 'image/png' });
    const text = summaryText(session, i18n);
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], text }); return; } catch (e) { if ((e as DOMException).name === 'AbortError') return; }
    }
    downloadBlob(blob, fileName);
  };
  const save = async () => { const c = canvasRef.current; if (c) downloadBlob(await canvasBlob(c), fileName); };
  const copy = async () => app.toast((await copyText(summaryText(session, i18n))) ? t('shareCopied') : t('shareCopyFailed'));

  return (
    <Sheet open={open} onClose={onClose} title={t('summaryTitle')} wide>
      {session.source === 'demo' ? <Notice tone="info">{t('summaryDemoBlocked')}</Notice> : (
        <>
          <p className="muted">{t('summaryLead')}</p>
          <div className="summary-preview">{url && <img src={url} alt={t('summaryImageAlt')} />}</div>
          <Switch label={t('summaryIncludeDate')} checked={withDate} onChange={setWithDate} />
          <div className="btn-row">
            <Button variant="primary" icon="share" onClick={() => void share()}>{t('summaryShare')}</Button>
            <Button variant="secondary" icon="download" onClick={() => void save()}>{t('summarySave')}</Button>
            <Button variant="secondary" icon="copy" onClick={() => void copy()}>{t('summaryCopyText')}</Button>
          </div>
        </>
      )}
    </Sheet>
  );
}
