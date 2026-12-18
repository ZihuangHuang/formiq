import { useEffect, useState } from 'react';
import { useApp } from '../app/context';
import { useSettings } from '../app/settings';
import { clearAll } from '../app/storage';
import { canSpeak, loadVoices, speak } from '../app/voice';
import { useI18n } from '../i18n';
import { Icon } from '../components/Icon';
import { LogoMark } from '../components/Logo';
import { Button, Confirm, Notice, Segmented, Switch, TopBar } from '../components/ui';
import { MEDIAPIPE_VERSION } from '../pose/assets';

export function Settings() {
  const app = useApp();
  const { settings, update } = useSettings();
  const { t, lang } = useI18n();
  const [voiceOk, setVoiceOk] = useState<boolean | null>(null);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => { void loadVoices().then(() => setVoiceOk(canSpeak(lang))); }, [lang]);

  return (
    <div className="screen settings">
      <TopBar title={t('settingsTitle')} />
      <div className="pad stack">
        <section className="card stack-s">
          <Segmented label={t('settingsLanguage')} value={settings.lang} onChange={(v) => update({ lang: v })}
            options={[{ value: 'zh', label: '中文' }, { value: 'en', label: 'English' }]} />
          <Segmented label={t('settingsText')} value={settings.largeText ? 'l' : 'n'} onChange={(v) => update({ largeText: v === 'l' })}
            options={[{ value: 'n', label: t('settingsTextNormal') }, { value: 'l', label: t('settingsTextLarge') }]} />
        </section>

        <section className="card stack-s">
          <Switch label={t('settingsVoice')} hint={voiceOk === false ? t('settingsVoiceUnavailable') : t('settingsVoiceNote')} checked={settings.voice} onChange={(v) => update({ voice: v })} />
          {settings.voice && voiceOk && (
            <Button variant="secondary" size="s" icon="speaker" onClick={() => speak(lang === 'zh' ? '五，四，三，二，一，开始' : 'Five, four, three, two, one, go', lang)}>{t('settingsVoiceTest')}</Button>
          )}
          <Segmented label={t('settingsCountdown')} value={settings.countdown} onChange={(v) => update({ countdown: v })}
            options={[{ value: 0, label: t('countdownOff') }, { value: 5, label: t('countdownSeconds', { s: 5 }) }, { value: 10, label: t('countdownSeconds', { s: 10 }) }]} />
          <Segmented label={t('settingsClipLimit')} value={settings.clipLimit} onChange={(v) => update({ clipLimit: v })}
            options={[30, 60, 90].map((s) => ({ value: s as 30 | 60 | 90, label: t('countdownSeconds', { s }) }))} />
        </section>

        <section className="card stack-s" aria-labelledby="privacy-title">
          <h2 id="privacy-title" className="card-title"><Icon name="lock" size={22} /> {t('settingsData')}</h2>
          <p>{t('settingsPrivacy1')}</p>
          <p className="muted">{t('settingsPrivacy2')}</p>
          <p className="muted">{t('settingsPrivacy3')}</p>
          <p className="muted">{t('saveLocalNote')}</p>
          <Button variant="danger" block icon="trash" onClick={() => setConfirm(true)}>{t('settingsClear')}</Button>
        </section>

        <section className="card stack-s">
          <button type="button" className="row-link" onClick={app.openShare}><Icon name="qr" size={24} /><span>{t('settingsShare')}</span><Icon name="chevronRight" size={22} /></button>
          <button type="button" className="row-link" onClick={app.openInstall}><Icon name="phone" size={24} /><span>{t('settingsInstall')}</span><Icon name="chevronRight" size={22} /></button>
          <a className="row-link" href="./LICENSES.txt" target="_blank" rel="noopener"><Icon name="doc" size={24} /><span>{t('settingsLicenses')}</span><Icon name="external" size={20} /></a>
        </section>

        <section className="about">
          <LogoMark size={44} />
          <div>
            <p className="about-name">FormIQ · 动作回看</p>
            <p className="muted small num">{t('settingsVersion', { v: `${__APP_VERSION__} · MediaPipe ${MEDIAPIPE_VERSION}` })}</p>
          </div>
        </section>
        <Notice tone="info">{t('disclaimer')}</Notice>
      </div>
      <Confirm open={confirm} danger title={t('historyClearAll')} body={t('historyClearConfirm')} confirmLabel={t('delete')} onCancel={() => setConfirm(false)}
        onConfirm={() => { setConfirm(false); void clearAll().then(() => { app.bumpHistory(); app.toast(t('historyCleared')); }).catch(() => app.toast(t('saveUnavailable'))); }} />
    </div>
  );
}
