import { useId, useRef, useState, type RefObject } from 'react';
import { PickerSearch } from '../discovery/PickerSearch';
import { __ } from '@wordpress/i18n';
import { AdminDialog, AdminDialogBody, AdminDialogContent, AdminDialogFooter, AdminDialogHeader } from '../components/ui/admin-dialog';
import { Button } from '../components/ui/button';
import { ProviderMark } from '../destinations/ProviderMark';
import { ProviderTiles, channelRefusal, channels, type ChannelRule } from '../destinations/ProviderTiles';
import { destinationStatus, setupProblems } from '../destinations/status';
import { targetShown } from '../destinations/settings';
import type { Connection, Destination, DestinationType } from '../destinations/api';

// The provider tiles moved beside the routes, so the Settings bundle can use
// them without reaching into this lazy chunk; re-exported for the editor.
export { ProviderTiles, channelRefusal, providerRefusal, type ChannelRule } from '../destinations/ProviderTiles';

/**
 * Adds one route to this save point: a site route in one click, or a new one
 * through setup. Rows that cannot be added stay listed with the reason.
 *
 * Medium, though it is a picker (GUIDELINES §9): a site's few routes and tiles
 * are a short list to read, not a gallery to browse, and at Large each route's
 * row would run 80rem with its status a screen away from its name. Its title
 * stays the action: nothing has been chosen yet to name.
 */
export function AddDestinationPicker({
  destinations, types, connections, bound, rule, suggested, description, returnFocusTo, onPick, onCreate, onClose,
}: {
  destinations: readonly Destination[];
  connections: readonly Connection[];
  types: readonly DestinationType[];
  bound: readonly string[];
  rule: ChannelRule | null;
  suggested: readonly string[];
  description: string;
  returnFocusTo: RefObject<HTMLElement | null>;
  onPick: (id: string) => void;
  onCreate?: (type: DestinationType) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const handingOff = useRef(false);
  const needle = query.trim().toLocaleLowerCase();
  const typeOf = (destination: Destination) => types.find((type) => type.id === destination.type);
  const matches = (...words: (string | null | undefined)[]) => needle === '' || words.some((word) => word?.toLocaleLowerCase().includes(needle));
  const routes = destinations.filter((destination) => matches(destination.label, typeOf(destination)?.label, destination.target));
  const providers = types.filter((type) => matches(type.label));

  return (
    <AdminDialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <AdminDialogContent size="md"
        onCloseAutoFocus={(event) => { event.preventDefault(); if (!handingOff.current) returnFocusTo.current?.focus(); }}>
        <AdminDialogHeader title={__('Add a destination', 'wconvert')} meta={description}>
          <div className="mt-2"><PickerSearch label={__('Search destinations', 'wconvert')} value={query} onChange={setQuery} /></div>
        </AdminDialogHeader>
        <AdminDialogBody className="flex flex-col gap-5">
        {destinations.length > 0 && <section className="flex flex-col gap-2" aria-labelledby={`${id}-yours`}>
          <h3 id={`${id}-yours`} className="wconvert-picker-label">{__('Your destinations', 'wconvert')}</h3>
          {routes.length === 0 ? <p className="m-0 text-note text-muted-foreground">{__('No destinations match.', 'wconvert')}</p>
            : <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {routes.map((destination) => {
                const type = typeOf(destination);
                const why = bound.includes(destination.id) ? __('Already added.', 'wconvert')
                  : channelRefusal(channels(destination.requirements), rule);
                const target = targetShown(destination.target);
                return (
                  <li key={destination.id}>
                    <button type="button" className="wconvert-picker-row" aria-disabled={why === null ? undefined : true}
                      aria-describedby={`${id}-${destination.id}`}
                      onClick={() => { if (why === null) onPick(destination.id); }}>
                      <ProviderMark type={type} className="size-5 shrink-0" />
                      <span className="min-w-0">
                        <bdi className="block font-medium [overflow-wrap:anywhere]">{destination.label}</bdi>
                        <span id={`${id}-${destination.id}`} className="block text-note text-muted-foreground">
                          {[type?.label, target, why].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      {why === null && destinationStatus(destination, type, setupProblems(destination, type, connections)).badge}
                    </button>
                  </li>
                );
              })}
            </ul>}
        </section>}
        {onCreate && <section className="flex flex-col gap-2" aria-labelledby={`${id}-new`}>
          <h3 id={`${id}-new`} className="wconvert-picker-label">{__('Set up a new one', 'wconvert')}</h3>
          {providers.length === 0 && needle !== '' ? <p className="m-0 text-note text-muted-foreground">{__('No providers match.', 'wconvert')}</p>
            : <ProviderTiles types={providers} rule={rule} suggested={suggested} onChoose={(type) => { handingOff.current = true; onCreate(type); }} />}
        </section>}
        </AdminDialogBody>
        <AdminDialogFooter back={<Button type="button" variant="outline" onClick={onClose}>{__('Cancel', 'wconvert')}</Button>} />
      </AdminDialogContent>
    </AdminDialog>
  );
}
