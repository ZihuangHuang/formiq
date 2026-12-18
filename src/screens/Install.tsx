import { isIOS } from '../app/config';
import { useI18n } from '../i18n';
import { Sheet } from '../components/ui';

export function InstallSteps() {
  const { t } = useI18n();
  const ios = isIOS();
  const iphone = (
    <div className="install-block" key="i">
      <h3>{t('installIphone')}</h3>
      <ol className="steps">
        <li>{t('installIphone1')}</li>
        <li>{t('installIphone2')}</li>
        <li>{t('installIphone3')}</li>
      </ol>
    </div>
  );
  const android = (
    <div className="install-block" key="a">
      <h3>{t('installAndroid')}</h3>
      <ol className="steps">
        <li>{t('installAndroid1')}</li>
        <li>{t('installAndroid2')}</li>
        <li>{t('installAndroid3')}</li>
      </ol>
    </div>
  );
  return (
    <div className="install">
      <p className="muted">{t('installOptional')}</p>
      {ios ? [iphone, android] : [android, iphone]}
      <p className="muted small">{t('installWechat')}</p>
    </div>
  );
}

export function InstallSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Sheet open={open} onClose={onClose} title={t('installTitle')}>
      <InstallSteps />
    </Sheet>
  );
}
