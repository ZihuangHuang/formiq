import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { I18nProvider, useI18n } from '../i18n';
import { Icon, type IconName } from '../components/Icon';
import { Analyze } from '../screens/Analyze';
import { Capture } from '../screens/Capture';
import { Compare } from '../screens/Compare';
import { History } from '../screens/History';
import { Home } from '../screens/Home';
import { InstallSheet } from '../screens/Install';
import { Result } from '../screens/result/Result';
import { Settings } from '../screens/Settings';
import { ShareAppSheet } from '../screens/ShareApp';
import { loadConfig, type AppConfig } from './config';
import { AppCtx, type AppApi, type Route, type Tab } from './context';
import { releaseSession, type Session } from './session';
import { SettingsProvider, useSettings } from './settings';
import { applyUpdate, onUpdateReady } from './sw';

export function App() {
  return (
    <SettingsProvider>
      <LangBridge />
    </SettingsProvider>
  );
}

function LangBridge() {
  const { settings } = useSettings();
  return (
    <I18nProvider lang={settings.lang}>
      <Shell />
    </I18nProvider>
  );
}

const TAB_OF: Record<Route['name'], Tab | null> = {
  home: 'home', capture: null, analyze: 'home', result: 'home', compare: 'history', history: 'history', settings: 'settings',
};

function Shell() {
  const { t } = useI18n();
  const [stack, setStack] = useState<Route[]>([{ name: 'home' }]);
  const stackRef = useRef(stack);
  stackRef.current = stack;
  const pendingReset = useRef<Route | null>(null);
  const sessions = useRef(new Map<string, Session>());
  const [, force] = useState(0);
  const [toasts, setToasts] = useState<Array<{ id: number; msg: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [config, setConfig] = useState<AppConfig>({ canonicalUrl: null });
  const [shareOpen, setShareOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [updateReady, setUpdateReady] = useState(false);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const route = useMemo<Route>(() => stack[stack.length - 1] ?? { name: 'home' }, [stack]);

  useEffect(() => { void loadConfig().then(setConfig); }, []);
  useEffect(() => onUpdateReady(setUpdateReady), []);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  // Browser history integration: each pushed screen adds an entry so the phone's back
  // gesture returns to the previous screen.
  useEffect(() => {
    history.replaceState({ formiq: 1 }, '');
    const onPop = (e: PopStateEvent) => {
      const depth = (e.state as { formiq?: number } | null)?.formiq ?? 1;
      if (pendingReset.current && depth <= 1) {
        const r = pendingReset.current;
        pendingReset.current = null;
        setStack([r]);
        return;
      }
      setStack((s) => s.slice(0, Math.max(1, Math.min(depth, s.length))));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((r: Route, opts?: { replace?: boolean }) => {
    setStack((s) => {
      if (opts?.replace) return [...s.slice(0, -1), r];
      history.pushState({ formiq: s.length + 1 }, '');
      return [...s, r];
    });
  }, []);
  const back = useCallback(() => {
    if (stackRef.current.length > 1) history.back();
    else setStack([{ name: 'home' }]);
  }, []);
  const resetTo = useCallback((r: Route) => {
    const depth = stackRef.current.length;
    if (depth > 1) { pendingReset.current = r; history.go(-(depth - 1)); }
    else setStack([r]);
  }, []);

  // Release in-memory sessions that are no longer reachable (unsaved video blobs).
  useEffect(() => {
    const live = new Set(stack.flatMap((r) => (r.name === 'result' ? [r.id] : r.name === 'compare' ? [r.a, r.b] : [])));
    for (const [id, s] of sessions.current) {
      if (!live.has(id)) { releaseSession(s); sessions.current.delete(id); }
    }
  }, [stack]);

  // Move focus to the new screen's heading for screen-reader and keyboard users.
  useEffect(() => {
    const h = document.querySelector<HTMLElement>('main [data-autofocus]');
    if (h && document.activeElement !== h) h.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [route]);

  const toastSeq = useRef(0);
  const toast = useCallback((msg: string) => {
    const id = ++toastSeq.current;
    setToasts((ts) => [...ts.slice(-2), { id, msg }]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 4200);
  }, []);

  const api: AppApi = useMemo(() => ({
    route,
    navigate,
    back,
    resetTo,
    getSession: (id) => sessions.current.get(id),
    putSession: (s) => { sessions.current.set(s.id, s); force((v) => v + 1); },
    dropSession: (id) => { const s = sessions.current.get(id); if (s) { s.savedId = undefined; s.savedWithVideo = undefined; } },
    toast,
    setBusy,
    config,
    openShare: () => setShareOpen(true),
    openInstall: () => setInstallOpen(true),
    historyVersion,
    bumpHistory: () => setHistoryVersion((v) => v + 1),
  }), [route, navigate, back, resetTo, toast, config, historyVersion]);

  const tab = TAB_OF[route.name];
  const showTabs = route.name !== 'capture' && route.name !== 'analyze' && !busy;
  const working = busy || route.name === 'capture' || route.name === 'analyze';

  let screen: React.ReactNode;
  switch (route.name) {
    case 'home': screen = <Home />; break;
    case 'capture': screen = <Capture />; break;
    case 'analyze': screen = <Analyze key={stack.length} job={route.job} />; break;
    case 'result': screen = <Result key={route.id} id={route.id} />; break;
    case 'history': screen = <History />; break;
    case 'settings': screen = <Settings />; break;
    case 'compare': screen = <Compare key={route.a + route.b} a={route.a} b={route.b} />; break;
  }

  const tabs: Array<{ id: Tab; icon: IconName; label: string }> = [
    { id: 'home', icon: 'camera', label: t('tabAnalyze') },
    { id: 'history', icon: 'history', label: t('tabHistory') },
    { id: 'settings', icon: 'settings', label: t('tabSettings') },
  ];

  return (
    <AppCtx.Provider value={api}>
      <div className={`app route-${route.name} ${showTabs ? 'has-tabs' : ''}`}>
        <a className="skip-link" href="#main">{t('skipToContent')}</a>
        {!online && (
          <div className="banner banner-offline" role="status"><Icon name="wifiOff" size={20} /><span>{t('offlineBanner')}</span></div>
        )}
        {updateReady && !working && !updateDismissed && (
          <div className="banner banner-update" role="status">
            <button type="button" className="banner-action" onClick={applyUpdate}>{t('updateReady')}</button>
            <button type="button" className="banner-dismiss" onClick={() => setUpdateDismissed(true)}>{t('updateLater')}</button>
          </div>
        )}
        <main id="main" tabIndex={-1}>{screen}</main>
        {showTabs && (
          <nav className="tabbar" aria-label={t('mainNav')}>
            {tabs.map((x) => (
              <button
                key={x.id}
                type="button"
                className={`tab ${tab === x.id ? 'is-active' : ''}`}
                aria-current={tab === x.id ? 'page' : undefined}
                onClick={() => (tab === x.id && stack.length === 1 ? undefined : resetTo({ name: x.id }))}
              >
                <Icon name={x.icon} size={26} />
                <span>{x.label}</span>
              </button>
            ))}
          </nav>
        )}
        <div className="toasts" role="status" aria-live="polite">
          {toasts.map((x) => <div key={x.id} className="toast">{x.msg}</div>)}
        </div>
        <ShareAppSheet open={shareOpen} onClose={() => setShareOpen(false)} />
        <InstallSheet open={installOpen} onClose={() => setInstallOpen(false)} />
      </div>
    </AppCtx.Provider>
  );
}
