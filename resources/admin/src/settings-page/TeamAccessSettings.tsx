import { __ } from '@wordpress/i18n';
import { SwitchSetting } from '../shell/SwitchSetting';
import { readTeamAccess, saveTeamAccess } from '../privacy/api';
import type { SettingsEditing } from './useSettingsEditing';

/** Opt-in marketing access for WooCommerce Shop Managers (Campaigns, Analytics, Leads). */
export function TeamAccessSettings({
  onEditingStateChange,
}: { onEditingStateChange?: SettingsEditing } = {}) {
  return (
    <SwitchSetting
      title={__('Team access', 'wconvert')}
      label={__('Allow WooCommerce Shop Managers to manage WConvert', 'wconvert')}
      hint={__('Lets Shop Managers access Campaigns, Analytics and Leads.', 'wconvert')}
      tip={__('Settings, Connections, Privacy and License stay Administrator-only.', 'wconvert')}
      setting="team-access"
      saveLabel={__('Save team access', 'wconvert')}
      read={readTeamAccess}
      save={saveTeamAccess}
      onEditingStateChange={onEditingStateChange}
    />
  );
}
