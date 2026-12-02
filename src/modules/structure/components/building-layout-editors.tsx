// Edit selected floors and spaces without placing layout work in the drawing shell.
'use client';

import Link from 'next/link';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { useLayoutNames } from '@/modules/structure/components/building-drawing';
import {
  SPACE_KINDS,
  updateFloor,
  type EditResult,
  type LayoutDraft,
  type LayoutFloor,
  type LayoutSpace,
  type SpaceKind,
  type WholeUse,
} from '@/modules/structure/server/building-layout-model';
import {
  copyFloor,
  moveSpace,
  removeFloor,
  removeSpace,
  setFloorUse,
  setSpaceKind,
  toggleDuplex,
} from '@/modules/structure/server/building-layout-edits';

type Selection = { floorKey: string; spaceKey?: string } | null;
type FeedbackNode = ReactNode;

export function BuildingFloorEditor({
  floor,
  space,
  floors,
  draft,
  setDraft,
  setSelection,
  copyRange,
  setCopyRange,
  apply,
  closeEditor,
  feedback,
  readOnlyNote,
}: {
  floor: LayoutFloor | undefined;
  space: LayoutSpace | undefined;
  floors: readonly LayoutFloor[];
  draft: LayoutDraft | null;
  setDraft: Dispatch<SetStateAction<LayoutDraft | null>>;
  setSelection: Dispatch<SetStateAction<Selection>>;
  copyRange: { from: string; to: string };
  setCopyRange: Dispatch<SetStateAction<{ from: string; to: string }>>;
  apply: (result: EditResult) => void;
  closeEditor: () => void;
  feedback: FeedbackNode;
  readOnlyNote: ReactNode;
}) {
  const { t, floorName, defaultFloorName, kindName, spaceName } =
    useLayoutNames();
  return (
    <Dialog
      id="designer-floor"
      open={Boolean(floor && !space)}
      onOpenChange={(open) => (open ? null : closeEditor())}
      title={floor ? floorName(floor) : t('Floor')}
      description={
        floor
          ? `${floor.whole ? t('Whole floor: {use}', { use: spaceName(floor.spaces[0]!) }) : t('{count} spaces', { count: floor.spaces.length })} · ${t('{count} units placed', { count: floor.spaces.filter(({ unit }) => unit).length })}`
          : undefined
      }
    >
      {floor && !space ? (
        <div className="grid gap-space-4">
          {draft ? (
            <>
              <TextInput
                id="floor-label"
                label={t('Floor name')}
                maxLength={30}
                placeholder={defaultFloorName(floor.level)}
                helpText={t(
                  'Leave blank for the automatic name. Use it for refuge floors, podiums or skipped numbers.',
                )}
                value={floor.label}
                onChange={(event) => {
                  const label = event.currentTarget.value;
                  setDraft(
                    updateFloor(draft, floor.key, (item) => ({
                      ...item,
                      label,
                    })),
                  );
                }}
              />
              <SelectInput
                id="floor-use"
                label={t('Floor use')}
                value={floor.whole ? floor.spaces[0]!.kind : 'separate'}
                options={[
                  { value: 'separate', label: t('Separate spaces') },
                  { value: 'parking', label: t('Whole floor: Parking') },
                  { value: 'amenity', label: t('Whole floor: Amenity') },
                  {
                    value: 'shop',
                    label: t('Whole floor: Shop / commercial'),
                  },
                  {
                    value: 'service',
                    label: t('Whole floor: Service room'),
                  },
                ]}
                onChange={(event) =>
                  apply(
                    setFloorUse(
                      draft,
                      floor.key,
                      event.currentTarget.value as WholeUse | 'separate',
                    ),
                  )
                }
              />
              {floor.whole ? (
                <TextInput
                  id="floor-whole-name"
                  label={t('Name shown on the layout')}
                  maxLength={40}
                  placeholder={
                    floor.spaces[0]!.kind === 'upper'
                      ? undefined
                      : kindName(floor.spaces[0]!.kind)
                  }
                  value={floor.spaces[0]!.name}
                  onChange={(event) => {
                    const name = event.currentTarget.value;
                    setDraft(
                      updateFloor(draft, floor.key, (item) => ({
                        ...item,
                        spaces: [{ ...item.spaces[0]!, name }],
                      })),
                    );
                  }}
                />
              ) : null}
              <fieldset className="grid gap-space-3 rounded-md border border-rule p-space-3">
                <legend className="px-space-1 text-body-strong">
                  {t('Copy this floor’s layout')}
                </legend>
                <div className="grid gap-space-3 medium:grid-cols-2">
                  {(['from', 'to'] as const).map((end) => (
                    <SelectInput
                      key={end}
                      id={`copy-${end}`}
                      label={t(end === 'from' ? 'From floor' : 'To floor')}
                      value={copyRange[end]}
                      options={[
                        { value: '', label: t('Choose a floor') },
                        ...[...floors].reverse().map((item) => ({
                          value: String(item.level),
                          label: floorName(item),
                        })),
                      ]}
                      onChange={(event) =>
                        setCopyRange({
                          ...copyRange,
                          [end]: event.currentTarget.value,
                        })
                      }
                    />
                  ))}
                </div>
                <p className="text-caption text-ink-muted">
                  {t(
                    'Floors with placed units or duplexes are never overwritten.',
                  )}
                </p>
                <div>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      apply(
                        copyFloor(
                          draft,
                          floor.key,
                          copyRange.from,
                          copyRange.to,
                        ),
                      )
                    }
                  >
                    {t('Copy layout to floors')}
                  </Button>
                </div>
              </fieldset>
              {feedback}
              <div className="flex flex-wrap justify-between gap-space-2">
                <Button
                  variant="tertiary"
                  onClick={() => {
                    const result = removeFloor(draft, floor.key);
                    apply(result);
                    if (!('error' in result)) setSelection(null);
                  }}
                >
                  {t('Remove floor')}
                </Button>
                <Button onClick={closeEditor}>{t('Done')}</Button>
              </div>
            </>
          ) : (
            readOnlyNote
          )}
        </div>
      ) : null}
    </Dialog>
  );
}

export function BuildingSpaceEditor({
  floor,
  space,
  floors,
  floorIndex,
  spaceIndex,
  draft,
  canOpenUnits,
  setDraft,
  setSelection,
  apply,
  closeEditor,
  feedback,
  readOnlyNote,
}: {
  floor: LayoutFloor | undefined;
  space: LayoutSpace | undefined;
  floors: readonly LayoutFloor[];
  floorIndex: number;
  spaceIndex: number;
  draft: LayoutDraft | null;
  canOpenUnits: boolean;
  setDraft: Dispatch<SetStateAction<LayoutDraft | null>>;
  setSelection: Dispatch<SetStateAction<Selection>>;
  apply: (result: EditResult) => void;
  closeEditor: () => void;
  feedback: FeedbackNode;
  readOnlyNote: ReactNode;
}) {
  const { t, floorName, kindName, spaceName } = useLayoutNames();
  return (
    <Dialog
      id="designer-space"
      open={Boolean(floor && space)}
      onOpenChange={(open) => (open ? null : closeEditor())}
      title={
        floor && space
          ? t('{floor} · spot {spot}', {
              floor: floorName(floor),
              spot: spaceIndex + 1,
            })
          : t('Spot')
      }
      description={
        floor && space
          ? space.duplex
            ? t('Duplex with {floor}, {space}', {
                floor: floorName(floors[floorIndex - 1] ?? floor),
                space: spaceName(space),
              })
            : spaceName(space)
          : undefined
      }
    >
      {floor && space ? (
        <div className="grid gap-space-4">
          {space.unit ? (
            <>
              <p className="text-caption text-ink-muted">
                {t(
                  'This unit was placed in Unit 360. Move it there before changing or removing this spot.',
                )}
              </p>
              {canOpenUnits && !draft ? (
                <Link
                  className="inline-flex min-h-11 items-center justify-self-start text-brand underline"
                  href={`/admin/structure/units/${space.unit.id}`}
                >
                  {t('Open Unit 360')}
                </Link>
              ) : null}
            </>
          ) : null}
          {draft ? (
            <>
              <SelectInput
                id="space-kind"
                label={t('Space type')}
                value={space.kind === 'upper' ? 'unit' : space.kind}
                options={SPACE_KINDS.map((kind) => ({
                  value: kind,
                  label: kindName(kind),
                }))}
                onChange={(event) =>
                  apply(
                    setSpaceKind(
                      draft,
                      floor.key,
                      space.key,
                      event.currentTarget.value as SpaceKind,
                    ),
                  )
                }
              />
              {space.kind !== 'unit' &&
              space.kind !== 'upper' &&
              space.kind !== 'gap' ? (
                <TextInput
                  id="space-name"
                  label={t('Name shown on the layout')}
                  maxLength={40}
                  placeholder={kindName(space.kind)}
                  value={space.name}
                  onChange={(event) => {
                    const name = event.currentTarget.value;
                    setDraft(
                      updateFloor(draft, floor.key, (item) => ({
                        ...item,
                        spaces: item.spaces.map((current) =>
                          current.key === space.key
                            ? { ...current, name }
                            : current,
                        ),
                      })),
                    );
                  }}
                />
              ) : null}
              {space.kind === 'unit' ? (
                <label className="flex items-start gap-space-2 text-body">
                  <input
                    type="checkbox"
                    className="mt-space-1 size-5"
                    checked={space.duplex}
                    onChange={(event) =>
                      apply(
                        toggleDuplex(
                          draft,
                          floor.key,
                          space.key,
                          event.currentTarget.checked,
                        ),
                      )
                    }
                  />
                  {t(
                    'Duplex: this unit also uses the same spot on the floor above',
                  )}
                </label>
              ) : null}
              <div className="flex flex-wrap gap-space-2">
                <Button
                  variant="secondary"
                  disabled={spaceIndex === 0}
                  onClick={() =>
                    apply(moveSpace(draft, floor.key, space.key, -1))
                  }
                >
                  {t('Move left')}
                </Button>
                <Button
                  variant="secondary"
                  disabled={spaceIndex === floor.spaces.length - 1}
                  onClick={() =>
                    apply(moveSpace(draft, floor.key, space.key, 1))
                  }
                >
                  {t('Move right')}
                </Button>
              </div>
              {feedback}
              <div className="flex flex-wrap justify-between gap-space-2">
                <Button
                  variant="tertiary"
                  onClick={() => {
                    const result = removeSpace(draft, floor.key, space.key);
                    apply(result);
                    if (!('error' in result)) setSelection(null);
                  }}
                >
                  {t('Remove spot')}
                </Button>
                <Button onClick={closeEditor}>{t('Done')}</Button>
              </div>
            </>
          ) : (
            readOnlyNote
          )}
        </div>
      ) : null}
    </Dialog>
  );
}
