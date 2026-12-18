import { useRef, useState } from 'react';
import { useApp } from '../app/context';
import { useSettings } from '../app/settings';
import { createDemoSession } from '../demo/demo';
import type { ExerciseId, ViewMode } from '../engine/types';
import { useI18n, type MessageKey } from '../i18n';
import { ExerciseArt } from '../components/ExerciseArt';
import { Icon } from '../components/Icon';
import { Wordmark } from '../components/Logo';
import { Button, Notice } from '../components/ui';
import { isWeChat } from '../app/config';

export const EXERCISES: ExerciseId[] = ['squat', 'pushup', 'curl'];
export const EX_NAME: Record<ExerciseId, MessageKey> = { squat: 'exSquat', pushup: 'exPushup', curl: 'exCurl' };
const TIP: Record<ViewMode, Record<ExerciseId, MessageKey>> = {
  side: { squat: 'exSquatTip', pushup: 'exPushupTip', curl: 'exCurlTip' },
  front: { squat: 'exSquatFrontTip', pushup: 'exPushupFrontTip', curl: 'exCurlFrontTip' },
};
export const tipKey = (e: ExerciseId, v: ViewMode) => TIP[v][e];

/** Longest imported clip that is analysed (seconds). Longer clips analyse the first part. */
export const IMPORT_LIMIT = 120;

export function LangToggle() {
  const { settings, update } = useSettings();
  const { t } = useI18n();
  return (
    <button type="button" className="chip-btn" aria-label={t('langSwitchLabel')} onClick={() => update({ lang: settings.lang === 'zh' ? 'en' : 'zh' })}>
      <Icon name="lang" size={20} />
      <span lang="zh-CN" className={settings.lang === 'zh' ? 'is-on' : ''}>中文</span>
      <span aria-hidden="true" className="chip-sep">/</span>
      <span lang="en" className={settings.lang === 'en' ? 'is-on' : ''}>EN</span>
    </button>
  );
}

export function LargeTextToggle() {
  const { settings, update } = useSettings();
  const { t } = useI18n();
  return (
    <button type="button" className={`chip-btn ${settings.largeText ? 'is-pressed' : ''}`} aria-pressed={settings.largeText} onClick={() => update({ largeText: !settings.largeText })}>
      <Icon name="text" size={20} />
      <span>{t('largeText')}</span>
    </button>
  );
}

export function Home() {
  const app = useApp();
  const { settings, update } = useSettings();
  const { t } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const [demoBusy, setDemoBusy] = useState(false);
  const ex = settings.exercise;
  const view = settings.view;

  const onFile = (f: File | undefined) => {
    if (!f) return;
    app.navigate({ name: 'analyze', job: { blob: f, source: 'import', exercise: ex, view, limit: IMPORT_LIMIT } });
  };

  const openDemo = () => {
    setDemoBusy(true);
    // Generation and analysis of the demo trace take a few ms; yield so the button reacts first.
    setTimeout(() => {
      const s = createDemoSession(ex, view);
      app.putSession(s);
      setDemoBusy(false);
      app.navigate({ name: 'result', id: s.id });
    }, 30);
  };

  return (
    <div className="screen home">
      <header className="home-head">
        <Wordmark />
        <div className="home-head-tools">
          <LangToggle />
          <LargeTextToggle />
        </div>
      </header>

      {isWeChat() && <Notice tone="info">{t('wechatBanner')}</Notice>}

      <section className="home-hero" aria-labelledby="home-title">
        <h1 id="home-title" tabIndex={-1} data-autofocus>{t('homeTitle')}</h1>
        <p className="lead">{t('homeLead')}</p>
      </section>

      <fieldset className="exercise-picker">
        <legend className="visually-hidden">{t('chooseExercise')}</legend>
        {EXERCISES.map((id) => (
          <label key={id} className={`exercise-card ${ex === id ? 'is-selected' : ''}`}>
            <input type="radio" name="exercise" value={id} checked={ex === id} onChange={() => update({ exercise: id })} className="visually-hidden" />
            <span className="exercise-check" aria-hidden="true"><Icon name="check" size={18} /></span>
            <ExerciseArt exercise={id} view={view} active={ex === id} size={112} />
            <span className="exercise-name">{t(EX_NAME[id])}</span>
          </label>
        ))}
      </fieldset>

      <p className="tip" aria-live="polite">
        <Icon name="info" size={20} />
        <span>{t(tipKey(ex, view))}</span>
      </p>

      <fieldset className="goal-picker">
        <legend className="goal-legend">{t('goalLabel')}</legend>
        <div className="goal-options">
          {(['side', 'front'] as ViewMode[]).map((v) => {
            const [title, sub] = t(v === 'side' ? 'goalSide' : 'goalFront').split(' · ');
            return (
              <label key={v} className={`goal-option ${view === v ? 'is-selected' : ''}`}>
                <input type="radio" name="goal" value={v} checked={view === v} onChange={() => update({ view: v })} className="visually-hidden" />
                <span className="goal-radio" aria-hidden="true" />
                <span className="goal-text">
                  <span className="goal-title">{title}</span>
                  {sub && <span className="goal-sub">{sub}</span>}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="home-actions">
        <Button variant="primary" size="l" block icon="camera" onClick={() => app.navigate({ name: 'capture' })}>
          {t('record')}
        </Button>
        <Button variant="secondary" size="l" block icon="album" onClick={() => fileRef.current?.click()}>
          {t('pickFromAlbum')}
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="video/*,.mp4,.mov,.m4v,.webm"
          className="visually-hidden"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }}
        />
        <Button variant="ghost" block icon="play" onClick={openDemo} disabled={demoBusy} aria-busy={demoBusy}>
          {t('tryDemo')}
        </Button>
        <p className="privacy-note">
          <Icon name="lock" size={20} />
          <span>{t('privacyNote')}</span>
        </p>
      </div>

      <button type="button" className="share-family" onClick={app.openShare}>
        <span className="share-family-icon"><Icon name="qr" size={24} /></span>
        <span className="share-family-text">{t('shareWithFamily')}</span>
        <Icon name="chevronRight" size={22} />
      </button>
    </div>
  );
}
