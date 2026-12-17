import { ConfirmDialog } from './ConfirmDialog';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { __ } from '@wordpress/i18n';
import { Button } from '../components/ui/button';
import {
  Region,
  RegionBody,
  RegionErrorState,
  RegionFooter,
  RegionHeader,
} from './Region';
import { SwitchSettingSkeleton } from './SwitchSettingSkeleton';
import { CheckRow } from './CheckRow';
import { SaveStatus, useSaveStatus } from './SaveStatus';
import { messageOf } from './loadable';
import {
  useSettingsEditing,
  type SettingsEditing,
} from '../settings-page/useSettingsEditing';

/**
 * One site-wide switch in its own region: read, toggle as a draft, Save.
 * Privacy guidance and "Let AI agents publish" are both this.
 */
export function SwitchSetting({
  title,
  label,
  hint,
  tip,
  setting,
  saveLabel,
  read,
  save: write,
  children,
  enableConfirmation,
  onEditingStateChange,
}: {
  title: string;
  label: string;
  hint: string;
  /** What the merchant can act without: an InfoTip beside the title. */
  tip?: ReactNode;
  /** The `data-setting` that Search settings jumps to. */
  setting: string;
  saveLabel: string;
  read: () => Promise<{ enabled: boolean }>;
  save: (enabled: boolean) => Promise<{ enabled: boolean }>;
  /** Under the switch: a guide link, a note. */
  children?: ReactNode;
  enableConfirmation?: { title: string; description: string; confirm: string; cancel: string };
  onEditingStateChange?: SettingsEditing;
}) {
  const [confirm, setConfirm] = useState(false);
  const confirming = useRef(false);
  const saveButton = useRef<HTMLButtonElement>(null);
  const [saved, setSaved] = useState<boolean | null>(null);
  const [draft, setDraft] = useState<boolean | null>(null);
  const [loadingError, setLoadingError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const status = useSaveStatus();
  const [retry, setRetry] = useState(0);
  // Read once per mount or retry, never per render: a caller passing an
  // inline function would otherwise refetch on every toggle and put the
  // switch back to the saved answer before Save could be pressed (#359).
  const reader = useRef(read);
  reader.current = read;

  useEffect(() => {
    let active = true;
    setSaved(null);
    setDraft(null);
    setLoadingError(null);
    void reader.current()
      .then(({ enabled }) => {
        if (!active) return;
        setSaved(enabled);
        setDraft(enabled);
      })
      .catch((cause: unknown) => {
        if (active) setLoadingError(messageOf(cause));
      });
    return () => { active = false; };
  }, [retry]);

  const dirty = saved !== null && draft !== null && saved !== draft;
  useSettingsEditing(dirty, saving, onEditingStateChange);

  const save = async () => {
    if (draft === null || !dirty || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const current = await write(draft);
      setSaved(current.enabled);
      setDraft(current.enabled);
      status.markSaved();
    } catch (cause) {
      setSaveError(messageOf(cause));
    } finally {
      setSaving(false);
    }
  };

  if (saved === null || draft === null) {
    if (loadingError !== null) {
      return (
        <Region>
          <RegionHeader title={title} />
          <RegionErrorState message={loadingError} onRetry={() => setRetry((value) => value + 1)} />
        </Region>
      );
    }

    return <SwitchSettingSkeleton title={title} />;
  }

  return (
    <Region>
      {enableConfirmation && <ConfirmDialog open={confirm} onOpenChange={open => { setConfirm(open); if (!open) { if (confirming.current) confirming.current = false; else setDraft(saved); } }} title={enableConfirmation.title} description={enableConfirmation.description}
        confirmLabel={enableConfirmation.confirm} cancelLabel={enableConfirmation.cancel} returnFocusTo={saveButton}
        onConfirm={() => { confirming.current = true; setConfirm(false); void save(); }} />}
      <RegionHeader title={title} tip={tip} />
      <RegionBody>
        <CheckRow
          label={label}
          hint={hint}
          checked={draft}
          disabled={saving}
          data-setting={setting}
          onChange={(event) => {
            setDraft(event.target.checked);
            setSaveError(null);
            status.clear();
          }}
        />
        {children}
      </RegionBody>
      <RegionFooter className="flex flex-wrap items-center justify-end gap-3">
        {saveError !== null && <p role="alert" className="m-0 text-note text-destructive">{saveError}</p>}
        <SaveStatus saved={status.saved} />
        {dirty && (
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => {
              setDraft(saved);
              setSaveError(null);
            }}
          >
            {__('Cancel changes', 'wconvert')}
          </Button>
        )}
        <Button ref={saveButton} type="button" disabled={!dirty || saving} onClick={() => { if (enableConfirmation && draft && !saved) setConfirm(true); else void save(); }}>
          {saving ? __('Saving…', 'wconvert') : saveLabel}
        </Button>
      </RegionFooter>
    </Region>
  );
}
