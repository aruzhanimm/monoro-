import { useEffect, useState } from 'react'
import { Bell, BellRing, Smartphone, CheckCircle2, XCircle, MinusCircle, Download } from 'lucide-react'
import { useT } from '../i18n'
import { api } from '../lib/api'
import { enablePush, currentSubscription, pushSupported, isStandalone, isIOS } from '../lib/push'
import { Button, useToast, cx } from './ui'

let deferredInstall: any = null
if (typeof window !== 'undefined')
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferredInstall = e
  })

/** Honest notification status: support, permission, install state, active subscription, test send. */
export function PushSetup() {
  const { t } = useT()
  const toast = useToast()
  const [perm, setPerm] = useState<string>(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported')
  const [sub, setSub] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const supported = pushSupported()
  const standalone = isStandalone()
  const ios = isIOS()
  const refresh = async () => setSub(!!(await currentSubscription()))
  useEffect(() => {
    refresh()
  }, [])

  async function enable() {
    setBusy(true)
    try {
      const r = await enablePush()
      setPerm(r === 'unsupported' ? perm : r)
      await refresh()
    } catch (e: any) {
      toast({ title: t('common.errorTitle'), body: String(e?.message || ''), tone: 'rose' })
    } finally {
      setBusy(false)
    }
  }
  async function test() {
    setBusy(true)
    try {
      const r = await api('/push/test', { body: {} })
      toast({ title: r.push > 0 ? t('push.testSent', { n: r.push }) : t('push.testNone'), tone: r.push > 0 ? 'mint' : 'sun' })
    } finally {
      setBusy(false)
    }
  }
  const Row = ({ ok, label, value }: { ok: boolean | null; label: string; value: string }) => (
    <div className="flex items-center gap-3 py-2.5 border-b border-line last:border-0">
      {ok === null ? <MinusCircle className="text-muted" size={22} /> : ok ? <CheckCircle2 className="text-[#2f8a62]" size={22} /> : <XCircle className="text-rose" size={22} />}
      <div className="flex-1 font-bold">{label}</div>
      <div className={cx('text-sm font-extrabold', ok ? 'text-[#2f8a62]' : 'text-muted')}>{value}</div>
    </div>
  )
  return (
    <div className="flex flex-col gap-3">
      <p className="text-ink-2">{t('push.why')}</p>
      <div className="card px-4 py-1">
        <Row ok={supported} label={t('push.supported')} value={supported ? '✓' : '—'} />
        <Row ok={perm === 'granted' ? true : perm === 'denied' ? false : null} label={t('push.permission')} value={t(`push.${perm === 'unsupported' ? 'default' : perm}`)} />
        <Row ok={standalone ? true : ios ? false : null} label={t('push.installed')} value={standalone ? '✓' : t('push.notInstalled')} />
        <Row ok={sub} label={t('push.subscription')} value={sub ? t('push.active') : t('push.inactive')} />
      </div>
      {ios && !standalone && (
        <div className="rounded-2xl bg-sun-soft p-3 text-[#6b4c05] font-bold flex gap-2">
          <Smartphone className="shrink-0" /> {t('push.iosHint')}
        </div>
      )}
      {perm === 'denied' && <div className="rounded-2xl bg-rose-soft p-3 text-[#b23a45] font-bold">{t('push.deniedHint')}</div>}
      {!supported && <div className="rounded-2xl bg-bg-2 p-3 font-bold">{t('push.unsupported')}</div>}
      {deferredInstall && !standalone && (
        <Button variant="soft" icon={Download} onClick={async () => { deferredInstall.prompt(); deferredInstall = null }}>
          {t('push.install')}
        </Button>
      )}
      {supported && (!sub || perm !== 'granted') && perm !== 'denied' && (
        <Button size="lg" icon={BellRing} loading={busy} onClick={enable}>
          {t('push.enable')}
        </Button>
      )}
      <Button variant="surface" icon={Bell} loading={busy} onClick={test}>
        {t('push.test')}
      </Button>
      <p className="text-sm text-muted">{t('push.fallback')}</p>
    </div>
  )
}
