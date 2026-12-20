import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { __, sprintf } from '@wordpress/i18n';
import { Info } from 'lucide-react';
import { ConfirmDialog } from '@/shell/ConfirmDialog';
import { PageError, Region, RegionErrorState } from '@/shell/Region';
import { LicenseSkeleton } from './LicenseSkeleton';
import { LOADING, failed, messageOf, ready, type Loadable } from '@/shell/loadable';
import { tierProductName } from '@/goals/availability';
import { setPlanBadge } from '@/shell/planBadge';
import { markSubmenuCurrent } from '@/shell/menuHighlight';
import {
  activateKey, asLicenseError, checkUpdates, goSignIn, moveLicense, reactivate, readLicense, removeLicense, removeSite, replaceKey,
  type Changed, type LicenseError,
} from './api';
import { type LicensePayload, type LicenseSite } from './describeLicense';
import { errorCopy } from './errorCopy';
import { ResultAlert, type ResultTone } from './parts';
import { ActivateCard, Ways } from './ActivateCard';
import { StatusCard } from './StatusCard';
import { KeyCard, SitesCard } from './SitesCard';
import { formatCount } from '@/lib/format';
import './license.css';

/** The focus refresh asks at most this often; the server holds the same line. */
const FOCUS_CHECK_MS = 60_000;

const activatedHere = () => sprintf(/* translators: %s: the paid product's name, e.g. “WConvert Pro”. */ __('%s is activated on this site', 'wconvert-pro'), tierProductName('pro'));

type KeyField = 'activate' | 'replace' | 'rekey';

interface Result { tone: ResultTone; title: string; body?: ReactNode; id: number }

interface Confirmation { title: string; description: ReactNode; confirm: string; destructive?: boolean; run: () => void }

/**
 * WConvert → License (ADR 0143): the status card, then Sites and the License
 * key — or, with nothing activated, the way to activate.
 *
 * Every action answers with the whole licence, so the page and the header
 * badge redraw from that one answer. Results are inline, focused on arrival
 * and announced, never toasts. Coming back to the tab asks the store again,
 * at most once a minute, so a renewal made in another tab shows here at once
 * — and a check that fails keeps what the page already shows, under an error
 * that never takes focus, since nobody asked for that check on the tab's return.
 */
export function LicensePage() {
  const [license, setLicense] = useState<Loadable<LicensePayload>>(LOADING);
  const [busy, setBusy] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [updatesFailed, setUpdatesFailed] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [errors, setErrors] = useState<Partial<Record<KeyField, LicenseError>>>({});
  const [confirm, setConfirm] = useState<Confirmation | null>(null);
  const [sitesResult, setSitesResult] = useState<ReactNode>(null);
  const sitesHeading = useRef<HTMLDivElement>(null);
  const lastCheck = useRef(0);
  const results = useRef(0);
  const lastKey = useRef<Partial<Record<KeyField, string>>>({});

  useEffect(() => markSubmenuCurrent('license'), []);

  const say = useCallback((tone: ResultTone, title: string, body?: ReactNode) => setResult({ tone, title, body, id: ++results.current }), []);

  const loadGeneration = useRef(0);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const settle = useCallback((next: LicensePayload) => {
    loadGeneration.current += 1;
    setLicense(ready(next));
    setPlanBadge(next.badge);
    setRefreshError(null);
  }, []);

  const load = useCallback((check = false) => {
    const request = ++loadGeneration.current;
    if (check) { lastCheck.current = Date.now(); setRefreshError(null); }
    return readLicense(check).then((next) => {
      if (!mounted.current || request !== loadGeneration.current) return;
      setLicense(ready(next));
      setPlanBadge(next.badge);
      setRefreshError(null);
    }, (cause) => {
      if (!mounted.current || request !== loadGeneration.current) return;
      // A page already showing the licence keeps showing it — with the key
      // somebody was halfway through typing — and says the check failed.
      setLicense((current) => (current.status === 'ready' ? current : failed(cause)));
      if (check) setRefreshError(messageOf(cause));
    });
  }, []);

  useEffect(() => { void load(); }, [load]);

  // Back to the tab: a renewal or an upgrade made in the store shows here at once.
  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastCheck.current < FOCUS_CHECK_MS) return;
      void load(true);
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => { window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onFocus); };
  }, [load]);

  // A rate-limited key field opens again once the wait is over.
  const activateError = errors.activate;
  useEffect(() => {
    if (activateError?.code !== 'rate_limited') return undefined;
    const timer = window.setTimeout(() => setErrors((current) => ({ ...current, activate: undefined })), Math.max(5, activateError.data?.retry_after ?? 60) * 1000);
    return () => window.clearTimeout(timer);
  }, [activateError]);

  // What failed comes with its way forward, and Try again repeats that action (§13).
  const refuse = (error: LicenseError, retry: () => void) => {
    const copy = errorCopy(error);
    const ways = license.status === 'ready' && copy.ways.length > 0
      ? <Ways ways={copy.ways} license={license.data} retry={retry} signIn={startSignIn} />
      : undefined;
    say('danger', copy.text, ways);
  };

  const run = async (name: string, action: () => Promise<Changed>, done?: (answer: Changed) => void, field?: KeyField) => {
    setBusy(name);
    setResult(null);
    if (field) setErrors((current) => ({ ...current, [field]: undefined }));
    try {
      const answer = await action();
      settle(answer);
      done?.(answer);
    } catch (cause) {
      const error = asLicenseError(cause);
      if (field) setErrors((current) => ({ ...current, [field]: error }));
      else refuse(error, () => void run(name, action, done, field));
    } finally {
      setBusy(null);
    }
  };

  const checkNow = async () => {
    setChecking(true);
    setUpdatesFailed(false);
    lastCheck.current = Date.now();
    setRefreshError(null);
    const request = ++loadGeneration.current;
    try {
      const [licenseResult, updatesResult] = await Promise.allSettled([readLicense(true), checkUpdates()]);
      if (!mounted.current || request !== loadGeneration.current) return;
      if (licenseResult.status === 'fulfilled') {
        const merged = updatesResult.status === 'fulfilled'
          ? { ...licenseResult.value, updates: updatesResult.value.updates }
          : licenseResult.value;
        setLicense(ready(merged));
        setPlanBadge(merged.badge);
        setRefreshError(null);
      } else {
        setLicense((current) => (current.status === 'ready' ? current : failed(licenseResult.reason)));
        setRefreshError(messageOf(licenseResult.reason));
        if (updatesResult.status === 'fulfilled') {
          setLicense((current) => (current.status === 'ready' ? ready({ ...current.data, updates: updatesResult.value.updates }) : current));
        }
      }
      if (updatesResult.status === 'rejected') setUpdatesFailed(true);
    } finally {
      if (mounted.current) setChecking(false);
    }
  };

  function startSignIn() { goSignIn((error) => refuse(error, startSignIn)); }

  if (license.status === 'loading') return <LicenseSkeleton />;

  if (license.status === 'failed') {
    return <Region label={__('License', 'wconvert-pro')}><RegionErrorState message={license.message} onRetry={() => { setLicense(LOADING); void load(); }} /></Region>;
  }

  const data = license.data;
  const notice = result && <ResultAlert key={result.id} tone={result.tone} title={result.title} focus>{result.body}</ResultAlert>;
  const refreshFailure = refreshError !== null && <PageError onRetry={() => void load(true)}
    message={sprintf(/* translators: %s: the reason the check failed, as the server gave it. */ __('Could not check the license just now. %s', 'wconvert-pro'), refreshError)} />;

  const activate = (key: string) => {
    lastKey.current.activate = key;
    void run('activate', () => activateKey(key), () => say('success', activatedHere()), 'activate');
  };

  const replace = (key: string, field: 'replace' | 'rekey') => {
    lastKey.current[field] = key;
    void run(field, () => replaceKey(key), (answer) => say(
      answer.released?.removed_remotely === false ? 'warning' : 'success',
      __('The new key is active', 'wconvert-pro'),
      answer.released?.removed_remotely === false ? __('Could not free the old key’s site. Free it from your account.', 'wconvert-pro') : undefined,
    ), field);
  };

  const errorFor = (field: 'replace' | 'rekey') => {
    const error = errors[field];
    if (!error) return undefined;
    const copy = errorCopy(error);
    return <><span role="alert">{copy.text}</span><Ways ways={copy.ways} license={data} retry={() => replace(lastKey.current[field] ?? '', field)} signIn={startSignIn} /></>;
  };

  const dialog = confirm && (
    <ConfirmDialog open onOpenChange={(open) => { if (!open) setConfirm(null); }}
      title={confirm.title} description={confirm.description} confirmLabel={confirm.confirm}
      variant={confirm.destructive ? 'destructive' : 'default'} cancelLabel={__('Cancel', 'wconvert-pro')}
      onConfirm={() => { const go = confirm.run; setConfirm(null); go(); }} />
  );

  if (data.state === 'none') {
    return (
      <div className="wconvert-license wconvert-license--narrow">
        {refreshFailure}
        {notice}
        <ActivateCard license={data} busy={busy} keyError={errors.activate ?? null}
          onActivateKey={activate}
          onKeyEdit={() => setErrors((current) => (current.activate ? { ...current, activate: undefined } : current))}
          onChanged={(answer) => { settle(answer); say('success', activatedHere()); }} />
      </div>
    );
  }

  const here = data.domain_change?.now ?? '';
  const was = data.domain_change?.was ?? '';
  const used = data.plan?.used ?? data.sites.filter((site) => !site.dev).length;
  const max = data.plan?.max ?? null;
  const ofPlan = max === null ? sprintf(/* translators: %s: how many sites would use the license, counting this one. */ __('%s in use', 'wconvert-pro'), formatCount(used + 1)) : sprintf(/* translators: 1: how many sites would use the license, counting this one, 2: how many sites the plan allows. */ __('%1$s of %2$s in use', 'wconvert-pro'), formatCount(used + 1), formatCount(max));

  const move = (keepOld?: boolean) => {
    // A staging copy (no "keep" either way): the SDK decides, and a copy uses no site.
    if (keepOld === undefined) {
      void run('move', () => moveLicense(), () => say('success', __('Updates are on for this copy', 'wconvert-pro')));
      return;
    }

    setConfirm(keepOld
      ? { title: __('Keep the license on both sites?', 'wconvert-pro'), description: sprintf(/* translators: 1: this site's new domain, e.g. “example.com”, 2: sites in use, e.g. “3 of 5 in use”. */ __('%1$s uses one more site: %2$s.', 'wconvert-pro'), here, ofPlan), confirm: __('Keep it on both', 'wconvert-pro'),
        run: () => void run('move', () => moveLicense(true), () => say('success', sprintf(/* translators: %s: this site's new domain, e.g. “example.com”. */ __('The license is on %s too', 'wconvert-pro'), here))) }
      : { title: sprintf(/* translators: %s: this site's new domain, e.g. “example.com”. */ __('Move the license to %s?', 'wconvert-pro'), here),
        description: data.domain_change?.was_dev
          ? <>{sprintf(/* translators: 1: this site's new domain, e.g. “example.com”, 2: sites in use, e.g. “3 of 5 in use”. */ __('%1$s will use one site on your license: %2$s.', 'wconvert-pro'), here, ofPlan)} {sprintf(/* translators: %s: the site's previous domain, e.g. “staging.example.com”. */ __('%s stays as a dev site, which is free.', 'wconvert-pro'), was)}</>
          : sprintf(/* translators: 1: the site's previous domain, e.g. “old-example.com”. 2: the paid product's name, e.g. “WConvert Pro”. */ __('Frees %1$s. It stops getting updates; its %2$s features keep working.', 'wconvert-pro'), was, tierProductName('pro')),
        confirm: __('Move license here', 'wconvert-pro'),
        run: () => void run('move', () => moveLicense(false), (answer) => say(answer.released?.removed_remotely === false ? 'warning' : 'success',
          sprintf(/* translators: %s: this site's new domain, e.g. “example.com”. */ __('The license is on %s now', 'wconvert-pro'), here),
          answer.released?.removed_remotely === false ? sprintf(/* translators: %s: the site's previous domain, e.g. “old-example.com”. */ __('%s could not be freed right now. Free it from your account.', 'wconvert-pro'), was) : undefined)) });
  };

  const removeOne = (site: LicenseSite) => setConfirm({
    title: sprintf(/* translators: %s: a site's domain on the license, e.g. “example.com”. */ __('Remove %s?', 'wconvert-pro'), site.domain),
    description: sprintf(/* translators: 1: a site's domain on the license, e.g. “example.com”. 2: the paid product's name, e.g. “WConvert Pro”. */ __('Frees one site. %1$s stops getting updates; its %2$s features keep working.', 'wconvert-pro'), site.domain, tierProductName('pro')),
    confirm: __('Remove', 'wconvert-pro'),
    destructive: true,
    run: () => {
      setSitesResult(null);
      void run(`site:${site.domain}`, () => removeSite(site.domain), () => setSitesResult(
        <ResultAlert key={site.domain} tone="success" title={sprintf(/* translators: %s: a site's domain on the license, e.g. “example.com”. */ __('%s was removed. One more site is free.', 'wconvert-pro'), site.domain)} focus />,
      ));
    },
  });

  const removeHere = () => setConfirm({
    title: __('Remove the license from this site?', 'wconvert-pro'),
    description: sprintf(/* translators: %s: the paid product's name, e.g. “WConvert Pro”. */ __('Frees one site on your license. %s features keep working; updates stop.', 'wconvert-pro'), tierProductName('pro')),
    confirm: __('Remove from this site', 'wconvert-pro'),
    destructive: true,
    run: () => void run('remove', removeLicense, (answer) => answer.released?.removed_remotely === false
      ? say('warning', __('Removed from this site', 'wconvert-pro'), __('License server unreachable: site may still count. Free it from your account.', 'wconvert-pro'))
      : say('success', __('Removed from this site', 'wconvert-pro'), __('One site on your license is free.', 'wconvert-pro'))),
  });

  return (
    <div className="wconvert-license">
      {refreshFailure}
      {notice}
      <StatusCard license={data} actions={{
        busy, checking, updatesFailed, onCheck: () => void checkNow(), onMove: move,
        onSites: () => { sitesHeading.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); sitesHeading.current?.focus({ preventScroll: true }); },
        onRekey: (key) => replace(key, 'rekey'), rekeyError: errorFor('rekey'),
        onReactivate: () => void run('reactivate', reactivate, () => say('success', activatedHere())),
      }} />
      {data.managed ? (
        <p className="wconvert-license-managed"><Info aria-hidden="true" />{__('To change or remove the license, edit WCONVERT_LICENSE_KEY in wp-config.php.', 'wconvert-pro')}</p>
      ) : (
        <div className="wconvert-license-grid">
          <SitesCard license={data} busy={busy} onRemove={removeOne} result={sitesResult} headingRef={sitesHeading} />
          {/* A new key starts the card over: the swap box closes, empty. */}
          <KeyCard key={data.key.masked ?? ''} license={data} busy={busy} onReplace={(key) => replace(key, 'replace')} replaceError={errorFor('replace')} onRemove={removeHere} />
        </div>
      )}
      {dialog}
    </div>
  );
}
