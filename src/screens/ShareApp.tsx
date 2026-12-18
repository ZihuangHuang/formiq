import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { useApp } from '../app/context';
import { isWeChat } from '../app/config';
import { canvasBlob, copyText, downloadBlob } from '../app/summaryImage';
import { useI18n } from '../i18n';
import { Icon } from '../components/Icon';
import { Button, Notice, Sheet } from '../components/ui';
import { InstallSteps } from './Install';

/** QR is generated on the device from the verified canonical URL only. */
export function ShareAppSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const app = useApp();
  const { t } = useI18n();
  const url = app.config.canonicalUrl;
  const [svg, setSvg] = useState<string>('');
  const message = `${t('shareMessage')}\n${url ?? ''}`.trim();

  useEffect(() => {
    if (!open || !url) return;
    QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, color: { dark: '#10241F', light: '#FFFFFF' } })
      .then(setSvg)
      .catch(() => setSvg(''));
  }, [open, url]);

  const copy = async (text: string) => app.toast((await copyText(text)) ? t('shareCopied') : t('shareCopyFailed'));
  const saveQr = async () => {
    if (!url) return;
    const c = document.createElement('canvas');
    await QRCode.toCanvas(c, url, { errorCorrectionLevel: 'M', margin: 4, width: 720, color: { dark: '#10241F', light: '#FFFFFF' } });
    downloadBlob(await canvasBlob(c), 'FormIQ-QR.png');
  };
  const systemShare = async () => {
    if (!url) return;
    try { await navigator.share({ title: 'FormIQ · 动作回看', text: t('shareMessage'), url }); } catch { /* cancelled */ }
  };

  return (
    <Sheet open={open} onClose={onClose} title={t('shareTitle')} wide>
      {!url ? (
        <div className="share-pending">
          <Notice tone="info" title={t('sharePending')}>{t('sharePendingNote')}</Notice>
          <div className="btn-row">
            <Button variant="secondary" icon="copy" disabled>{t('shareCopyLink')}</Button>
            <Button variant="secondary" icon="download" disabled>{t('shareSaveQr')}</Button>
          </div>
        </div>
      ) : (
        <div className="share-ready">
          <p>{t('shareLead')}</p>
          <div className="qr" role="img" aria-label={`${t('shareQrAlt')}: ${url}`} dangerouslySetInnerHTML={{ __html: svg }} />
          <p className="share-url num" translate="no">{url}</p>
          <div className="btn-row">
            <Button variant="primary" icon="copy" onClick={() => void copy(url)}>{t('shareCopyLink')}</Button>
            <Button variant="secondary" icon="download" onClick={() => void saveQr()}>{t('shareSaveQr')}</Button>
            {'share' in navigator && <Button variant="secondary" icon="share" onClick={() => void systemShare()}>{t('shareSystem')}</Button>}
          </div>
          <h3 className="sub-title">{t('shareMessageTitle')}</h3>
          <blockquote className="share-message">{message}</blockquote>
          <Button variant="secondary" block icon="copy" onClick={() => void copy(message)}>{t('shareCopyMessage')}</Button>
          <p className="muted small"><Icon name="lock" size={16} /> {t('shareSafeNote')}</p>
          {!isWeChat() && <Notice tone="info">{t('installWechat')}</Notice>}
          <details className="install-details">
            <summary>{t('installTitle')}</summary>
            <InstallSteps />
          </details>
        </div>
      )}
    </Sheet>
  );
}
