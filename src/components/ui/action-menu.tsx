// Group secondary row actions in one keyboard-accessible Holo menu.
'use client';

import { RiMore2Line } from '@remixicon/react';
import {
  Button as AriaButton,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
} from 'react-aria-components';
import { useId } from 'react';
import { useUiTranslator } from './language';

export type ActionMenuItem = {
  id?: string;
  destructive?: boolean;
  formId?: string;
  label: string;
  onSelect?: () => void;
};

function actionMenuKey(item: ActionMenuItem) {
  return item.id ?? item.formId;
}

function selectAction(item: ActionMenuItem) {
  if (item.onSelect) {
    item.onSelect();
    return;
  }
  const formId = item.formId;
  if (!formId) throw new Error(`Action "${item.label}" has no handler.`);
  const form = document.getElementById(formId);
  if (!(form instanceof HTMLFormElement)) {
    throw new Error(`Action form "${formId}" is unavailable.`);
  }
  if (form.getAttribute('aria-busy') === 'true') return;
  form.requestSubmit();
}

export function ActionMenu({
  disabled = false,
  name,
  items,
}: {
  disabled?: boolean;
  name: string;
  items: readonly ActionMenuItem[];
}) {
  const { translate } = useUiTranslator();
  const id = useId();
  const label = translate('Actions for {name}', { name });
  if (items.length === 0) return null;
  if (items.some((item) => actionMenuKey(item) === undefined)) {
    throw new Error('Every action menu item needs an id or formId.');
  }

  return (
    <MenuTrigger>
      <AriaButton
        aria-label={label}
        className="button-press-motion inline-flex size-12 shrink-0 items-center justify-center rounded-md border border-rule-strong bg-surface text-ink outline-none transition-colors duration-motion-fast hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        id={`${id}-trigger`}
        isDisabled={disabled}
      >
        <RiMore2Line aria-hidden="true" />
      </AriaButton>
      <Popover className="z-50 min-w-40 max-w-[calc(100vw-1rem)] rounded-md border border-rule bg-surface p-space-1 text-ink shadow-overlay">
        <Menu
          aria-label={label}
          className="outline-none"
          onAction={(key) => {
            const item = items.find(
              (candidate) => actionMenuKey(candidate) === key,
            );
            if (!item) throw new Error(`Unknown action menu item "${key}".`);
            selectAction(item);
          }}
        >
          {items.map((item) => (
            <MenuItem
              className={({ isFocused }) =>
                `min-h-12 cursor-default rounded-sm px-space-4 py-space-3 text-body outline-none ${
                  isFocused ? 'bg-brand-tint' : ''
                } ${item.destructive ? 'text-danger' : 'text-ink'}`
              }
              id={actionMenuKey(item)}
              key={actionMenuKey(item)}
            >
              {item.label}
            </MenuItem>
          ))}
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
