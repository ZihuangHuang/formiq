import { useEffect, useState } from 'react';
import { useApp } from '../app/context';
import { clearAll, deleteSession, formatBytes, listSessions, loadSession, storageEstimate, type StoredSession } from '../app/storage';
import { useI18n } from '../i18n';
import { ExerciseArt } from '../components/ExerciseArt';
import { Icon } from '../components/Icon';
import { Button, Confirm, IconButton, Notice, TopBar } from '../components/ui';
import { EX_NAME } from './Home';

export function History() {
  const app = useApp();
  const i18n = useI18n();
  const { t, lang } = i18n;
  const [items, setItems] = useState<StoredSession[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [est, setEst] = useState<{ usage: number; quota: number } | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<{ kind: 'one'; id: string } | { kind: 'all' } | null>(null);

  useEffect(() => {
    let alive = true;
    listSessions()
      .then((v) => { if (alive) { setItems(v); setUnavailable(false); } })
      .catch(() => { if (alive) { setItems([]); setUnavailable(true); } });
    void storageEstimate().then((e) => alive && setEst(e));
    return () => { alive = false; };
  }, [app.historyVersion]);

  const open = async (id: string) => {
    if (selecting) { togglePick(id); return; }
    const existing = app.getSession(id);
    if (existing) { app.navigate({ name: 'result', id }); return; }
    const s = await loadSession(id).catch(() => null);
    if (!s) return;
    app.putSession(s);
    app.navigate({ name: 'result', id: s.id });
  };

  const togglePick = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p.slice(-1), id]));
  const pickedItems = (items ?? []).filter((s) => picked.includes(s.id));
  const compatible = pickedItems.length === 2 && pickedItems[0]!.exercise === pickedItems[1]!.exercise && pickedItems[0]!.view === pickedItems[1]!.view;

  const doDelete = async () => {
    const c = confirm;
    setConfirm(null);
    if (!c) return;
    if (c.kind === 'one') {
      await deleteSession(c.id).catch(() => undefined);
      app.dropSession(c.id);
      app.toast(t('historyDeleted'));
    } else {
      await clearAll().catch(() => undefined);
      for (const s of items ?? []) app.dropSession(s.id);
      app.toast(t('historyCleared'));
    }
    setPicked([]);
    app.bumpHistory();
  };

  const startCompare = () => {
    if (!compatible) return;
    const [a, b] = [...pickedItems].sort((x, y) => x.createdAt - y.createdAt);
    setSelecting(false);
    setPicked([]);
    app.navigate({ name: 'compare', a: a!.id, b: b!.id });
  };

  return (
    <div className="screen history">
      <TopBar
        title={t('historyTitle')}
        right={items && items.length > 1 ? (
          <Button variant={selecting ? 'primary' : 'ghost'} size="s" icon="compare" aria-pressed={selecting} onClick={() => { setSelecting(!selecting); setPicked([]); }}>
            {selecting ? t('done') : t('compareTitle')}
          </Button>
        ) : undefined}
      />
      <div className="pad stack">
        {unavailable && <Notice tone="warn">{t('saveUnavailable')}</Notice>}
        {items && items.length === 0 && !unavailable && (
          <div className="empty">
            <ExerciseArt exercise="squat" size={150} />
            <h2>{t('historyEmpty')}</h2>
            <p className="muted">{t('historyEmptyHint')}</p>
            <Button variant="primary" icon="camera" onClick={() => app.resetTo({ name: 'home' })}>{t('historyGoAnalyze')}</Button>
          </div>
        )}
        {selecting && <Notice tone="info">{t('historySelectTwo')}</Notice>}
        {items && items.length > 0 && (
          <ul className="history-list">
            {items.map((s) => {
              const isPicked = picked.includes(s.id);
              return (
                <li key={s.id} className={`history-item ${isPicked ? 'is-picked' : ''}`}>
                  <button
                    type="button"
                    className="history-open"
                    onClick={() => void open(s.id)}
                    aria-pressed={selecting ? isPicked : undefined}
                  >
                    {selecting && <span className={`pick-box ${isPicked ? 'is-on' : ''}`} aria-hidden="true"><Icon name="check" size={18} /></span>}
                    <span className="history-art"><ExerciseArt exercise={s.exercise} view={s.view} size={72} /></span>
                    <span className="history-main">
                      <span className="history-title">{t(EX_NAME[s.exercise])} <span className="muted">· {t(s.view === 'side' ? 'sideLabel' : 'frontLabel')}</span></span>
                      <span className="history-date">{i18n.date(s.createdAt)}</span>
                      <span className="history-badges">
                        <span className={`badge ${s.hasVideo ? 'badge-jade' : ''}`}>{s.hasVideo ? t('historyVideo') : t('historyDataOnly')}</span>
                        <span className="badge">{t(s.source === 'camera' ? 'sourceCamera' : 'sourceImport')}</span>
                      </span>
                    </span>
                    <span className="history-count num">
                      {s.result.status === 'ok' ? s.result.counts.total : '–'}
                      <span className="history-count-unit">{lang === 'zh' ? '次' : t('historyCount', { n: '' }).trim()}</span>
                    </span>
                  </button>
                  {!selecting && <IconButton icon="trash" label={`${t('historyDelete')} · ${i18n.date(s.createdAt)}`} variant="light" onClick={() => setConfirm({ kind: 'one', id: s.id })} />}
                </li>
              );
            })}
          </ul>
        )}
        {selecting && (
          <div className="sticky-action">
            <Button variant="primary" size="l" block icon="compare" disabled={!compatible} onClick={startCompare}>{t('historyCompareSelected')}</Button>
            {pickedItems.length === 2 && !compatible && <p className="muted small center">{t('comparePickHint')}</p>}
          </div>
        )}
        {items && items.length > 0 && !selecting && (
          <>
            <Notice tone="info" icon="lock">{t('saveLocalNote')}</Notice>
            {est && <p className="muted small num">{t('historyStorage', { used: formatBytes(est.usage, lang), free: formatBytes(Math.max(0, est.quota - est.usage), lang) })}</p>}
            <Button variant="danger" block icon="trash" onClick={() => setConfirm({ kind: 'all' })}>{t('historyClearAll')}</Button>
          </>
        )}
      </div>
      <Confirm
        open={!!confirm}
        danger
        title={confirm?.kind === 'all' ? t('historyClearAll') : t('historyDelete')}
        body={confirm?.kind === 'all' ? t('historyClearConfirm') : t('historyDeleteConfirm')}
        confirmLabel={t('delete')}
        onConfirm={() => void doDelete()}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
