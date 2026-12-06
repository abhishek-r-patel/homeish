// Choose units or committee members for custom meeting invitations.
'use client';
import { useId, useMemo, useState } from 'react';
import { useUiTranslator } from '@/components/ui/language';
import { formatLocalizedNumber } from '@/core/i18n/format';
import { Button } from '@/components/ui/button';
import { CheckboxInput } from '@/components/ui/choice-controls';
import { EmptyState } from '@/components/ui/feedback';
import { SelectInput } from '@/components/ui/select-input';
import type { MeetingInviteeOptions } from '@/modules/meeting/schemas/validation';
export function UnitInviteePicker({
  units,
  selected,
  onChange,
}: {
  units: MeetingInviteeOptions['units'];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
}) {
  const { locale, translate: t } = useUiTranslator();
  const number = (value: number) =>
    formatLocalizedNumber(value, locale ?? 'en');
  const id = useId();
  const blocks = useMemo(() => {
    const map = new Map<string, { name: string | null; unitIds: string[] }>();
    for (const unit of units) {
      const key = unit.blockId ?? 'none';
      const entry = map.get(key) ?? {
        name: unit.blockName,
        unitIds: [],
      };
      entry.unitIds.push(unit.unitId);
      map.set(key, entry);
    }
    return [...map.entries()];
  }, [units]);
  const floors = useMemo(
    () =>
      [
        ...new Set(
          units.flatMap((unit) => (unit.floor === null ? [] : [unit.floor])),
        ),
      ].sort((a, b) => a - b),
    [units],
  );
  const [floor, setFloor] = useState('');
  function add(unitIds: string[]) {
    onChange(new Set([...selected, ...unitIds]));
  }
  function toggle(unitId: string, checked: boolean) {
    const next = new Set(selected);
    if (checked) next.add(unitId);
    else next.delete(unitId);
    onChange(next);
  }
  if (units.length === 0) {
    return (
      <EmptyState
        title={t('No Active Units')}
        description={t('Add units in Society setup before choosing invitees.')}
      />
    );
  }
  return (
    <div className="grid min-w-0 gap-space-3">
      <p role="status" className="text-body-strong">
        {t('{count} of {total} units selected', {
          count: number(selected.size),
          total: number(units.length),
        })}
      </p>
      <div className="flex flex-wrap gap-space-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => add(units.map((unit) => unit.unitId))}
        >
          {t('Select all units')}
        </Button>
        <Button
          type="button"
          variant="tertiary"
          onClick={() => onChange(new Set())}
        >
          {t('Clear Selection')}
        </Button>
      </div>
      <div className="flex flex-wrap gap-space-2">
        {blocks.map(([key, block]) => (
          <Button
            key={key}
            type="button"
            variant="tertiary"
            onClick={() => add(block.unitIds)}
          >
            {t('Add All in {block}', { block: block.name ?? t('No block') })}
          </Button>
        ))}
      </div>
      {floors.length ? (
        <div className="flex flex-wrap items-end gap-space-2">
          <SelectInput
            id={`${id}-floor`}
            label={t('Floor')}
            value={floor}
            placeholder={t('Choose a floor')}
            options={floors.map((value) => ({
              value: String(value),
              label: t('Floor {number}', { number: number(value) }),
            }))}
            onChange={(event) => setFloor(event.currentTarget.value)}
          />
          <Button
            type="button"
            variant="tertiary"
            disabled={floor === ''}
            onClick={() =>
              add(
                units
                  .filter((unit) => String(unit.floor) === floor)
                  .map((unit) => unit.unitId),
              )
            }
          >
            {t('Add This Floor')}
          </Button>
        </div>
      ) : null}
      <div className="grid max-h-96 min-w-0 gap-space-1 overflow-y-auto rounded-md border border-rule p-space-3">
        {units.map((unit) => (
          <CheckboxInput
            key={unit.unitId}
            id={`${id}-${unit.unitId}`}
            label={unit.label}
            description={
              [
                unit.blockName,
                unit.floor === null
                  ? null
                  : t('Floor {number}', { number: number(unit.floor) }),
              ]
                .filter(Boolean)
                .join(' · ') || undefined
            }
            checked={selected.has(unit.unitId)}
            onChange={(event) =>
              toggle(unit.unitId, event.currentTarget.checked)
            }
          />
        ))}
      </div>
    </div>
  );
}

export function MemberInviteePicker({
  members,
  selected,
  onChange,
}: {
  members: MeetingInviteeOptions['members'];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
}) {
  const { locale, translate: t } = useUiTranslator();
  const id = useId();
  if (members.length === 0) {
    return (
      <EmptyState
        title={t('No Committee Members')}
        description={t(
          'Give members the committee role before choosing invitees.',
        )}
      />
    );
  }
  return (
    <div className="grid min-w-0 gap-space-2">
      <p role="status" className="text-body-strong">
        {t('{count} of {total} committee members selected', {
          count: formatLocalizedNumber(selected.size, locale ?? 'en'),
          total: formatLocalizedNumber(members.length, locale ?? 'en'),
        })}
      </p>
      {members.map((member) => (
        <CheckboxInput
          key={member.membershipId}
          id={`${id}-${member.membershipId}`}
          label={member.name}
          checked={selected.has(member.membershipId)}
          onChange={(event) => {
            const next = new Set(selected);
            if (event.currentTarget.checked) next.add(member.membershipId);
            else next.delete(member.membershipId);
            onChange(next);
          }}
        />
      ))}
    </div>
  );
}
