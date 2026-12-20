import { cloneBlock, createBlock, registerBlockType } from '@wordpress/blocks';
import { BlockControls, InspectorControls, InnerBlocks, useBlockProps } from '@wordpress/block-editor';
import { Button, Notice, PanelBody, ToolbarButton } from '@wordpress/components';
import { select, useSelect, useDispatch } from '@wordpress/data';
import { __ } from '@wordpress/i18n';
import { useState } from '@wordpress/element';
import { CampaignPickerFields, CampaignStatus, boundaryLabel, useCampaignChoices } from './CampaignPicker';
import './editor.css';
import './Divider';
import { ALLOWED_BLOCKS, LOCK_BLOCK, lockCount, supportedContent } from './selection';

declare global { interface Window { wconvertContentLockTypeTemplate?: boolean } }

/** The paragraph a new section starts with. */
const defaultTemplate = (): [string, Record<string, unknown>][] => [['core/paragraph', { placeholder: __('Write or paste the content to reveal…', 'wconvert-pro') }]];

registerBlockType(LOCK_BLOCK, {
  // WordPress 7.2 reads the starting content from here. Older editors ignore it
  // and need the InnerBlocks prop, which 7.2 deprecates: `ContentLock.php` says
  // which editor this is.
  template: defaultTemplate(),
  transforms: {
    from: [{
      type: 'block', blocks: ['*'], isMultiBlock: true,
      isMatch: (_attributes, blocks) => blocks.length > 0 && supportedContent(blocks) && lockCount(select('core/block-editor').getBlocks()) === 0,
      // WordPress's Group transform uses this hook for mixed block types.
      // Cloning preserves the complete subtree while avoiding duplicate client IDs.
      __experimentalConvert: blocks => createBlock(LOCK_BLOCK, {}, blocks.map(block => cloneBlock(block))),
    }],
    ungroup: (_attributes, blocks) => blocks,
  },
  edit: function ContentLockEdit({ attributes, setAttributes, clientId }) {
    const { count, content, canUnwrap } = useSelect(store => {
      const editor = store('core/block-editor');
      return { count: lockCount(editor.getBlocks()), content: editor.getBlocks(clientId), canUnwrap: editor.canRemoveBlocks([clientId]) };
    }, [clientId]);
    const { replaceBlocks, selectBlock } = useDispatch('core/block-editor');
    const { enableComplementaryArea } = useDispatch('core/interface');
    const [focusRequested, setFocusRequested] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(true);
    const openSettings = () => { setSettingsOpen(true); setFocusRequested(true); selectBlock(clientId); enableComplementaryArea('core', 'edit-post/block'); };
    const state = useCampaignChoices();
    const value = attributes.optinId ?? '';
    const picker = <CampaignPickerFields value={value} onChange={optinId => setAttributes({ optinId })} state={state} focusRequested={focusRequested} onFocusHandled={() => setFocusRequested(false)} />;
    return <div {...useBlockProps({ className: 'wconvert-lock-editor' })}>
      <InspectorControls>
        <PanelBody title={__('Content lock', 'wconvert-pro')} opened={settingsOpen} onToggle={setSettingsOpen}>
          {picker}
          <p>{__('Only content inside this section is locked.', 'wconvert-pro')}</p>
        </PanelBody>
      </InspectorControls>
      <BlockControls group="other">
        <ToolbarButton disabled={!canUnwrap} onClick={() => replaceBlocks(clientId, content)}>{__('Remove lock, keep content', 'wconvert-pro')}</ToolbarButton>
      </BlockControls>
      <div className="wconvert-lock-editor__boundary"><strong>{__('Content lock starts', 'wconvert-pro')}</strong><span>{boundaryLabel(value, state, __('No campaign chosen', 'wconvert-pro'))}</span></div>
      {!value ? <Button variant="secondary" onClick={openSettings}>{__('Choose a campaign', 'wconvert-pro')}</Button> : <CampaignStatus value={value} state={state} />}
      {count > 1 && <Notice status="warning" isDismissible={false}>{__('Use one content lock section per page. Additional sections stay readable. Remove extra locks while keeping their content.', 'wconvert-pro')}</Notice>}
      {!supportedContent(content) && <Notice status="warning" isDismissible={false}>{__('This section includes unsupported blocks. Keep forms, media embeds and complex layouts outside the lock.', 'wconvert-pro')}</Notice>}
      <InnerBlocks allowedBlocks={ALLOWED_BLOCKS} {...(window.wconvertContentLockTypeTemplate ? {} : { template: defaultTemplate() })} />
      <div className="wconvert-lock-editor__boundary wconvert-lock-editor__end">{__('Content lock ends', 'wconvert-pro')}</div>
    </div>;
  },
  save: () => <InnerBlocks.Content />,
});
