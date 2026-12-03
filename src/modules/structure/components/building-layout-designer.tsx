// Let admins draw and save building layouts; committee members see the same drawing read-only.
'use client';

import {
  saveBuildingLayoutAction,
  setBlockActiveAction,
} from '@/app/(admin)/admin/structure/actions';
import { Button } from '@/components/ui/button';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import type { ServerActionResult } from '@/core/actions/server-action';
import {
  BuildingDrawing,
  LayoutLegend,
  useLayoutNames,
} from '@/modules/structure/components/building-drawing';
import {
  addFloor,
  addSpace,
} from '@/modules/structure/server/building-layout-edits';
import {
  createDraft,
  draftFromLayout,
  type BuildingLayout,
  type EditResult,
  type LayoutDraft,
  type Notice,
} from '@/modules/structure/server/building-layout-model';
import {
  layoutProblem,
  toSavePayload,
} from '@/modules/structure/server/building-layout-validation';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import {
  BuildingFloorEditor,
  BuildingSpaceEditor,
} from './building-layout-editors';
import { BuildingSetupDialog } from './building-setup-dialog';

type Feedback = { tone: 'success' | 'danger'; text: string } | null;

function failureText(
  result: Extract<ServerActionResult<unknown>, { ok: false }>,
  translateFeedback: (source: string) => string,
) {
  const field = result.fieldErrors ? Object.values(result.fieldErrors)[0] : '';
  return translateFeedback(field || result.message);
}

export function BuildingLayoutDesigner({
  layout,
  canEdit,
  canOpenUnits,
  basePath,
}: {
  layout: BuildingLayout;
  canEdit: boolean;
  canOpenUnits: boolean;
  basePath: string;
}) {
  const { t } = useLayoutNames();
  const { translateFeedback } = useUiTranslator();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<LayoutDraft | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [selection, setSelection] = useState<{
    floorKey: string;
    spaceKey?: string;
  } | null>(null);
  const [creating, setCreating] = useState(false);
  const [setup, setSetup] = useState({
    name: '',
    floors: '10',
    basements: '0',
    spaces: '4',
    ground: 'parking' as 'parking' | 'units' | 'shop',
  });
  const [copyRange, setCopyRange] = useState({ from: '', to: '' });
  const [feedback, setFeedback] = useState<Feedback>(null);
  const retry = useRef<{ key: string; id: string } | null>(null);

  const saved = layout.buildings.find(({ id }) => id === layout.selected);
  const editing = draft !== null;
  const shown =
    draft ?? (saved ? draftFromLayout(saved.name, layout.floors) : null);
  const floors = shown?.floors ?? [];
  const floorIndex = floors.findIndex(({ key }) => key === selection?.floorKey);
  const floor = floors[floorIndex];
  const spaceIndex =
    floor?.spaces.findIndex(({ key }) => key === selection?.spaceKey) ?? -1;
  const space = floor?.spaces[spaceIndex];
  const assigned = floors
    .flatMap(({ spaces }) => spaces)
    .filter(({ unit }) => unit).length;

  const say = (item: Notice) => t(item.text, item.values);
  function notify(text: string, tone: 'success' | 'danger' = 'success') {
    setFeedback(text ? { tone, text } : null);
  }
  function apply(result: EditResult) {
    if ('error' in result) return notify(say(result.error), 'danger');
    setDraft(result.draft);
    notify(result.notice ? say(result.notice) : '');
  }
  function closeEditor() {
    setSelection(null);
    if (feedback?.tone === 'danger') setFeedback(null);
  }

  function startEditing() {
    if (!saved) return;
    setDraft(
      layout.floors.length
        ? draftFromLayout(saved.name, layout.floors)
        : {
            ...createDraft({
              name: saved.name,
              floors: '0',
              basements: '0',
              spaces: '4',
              ground: 'units',
            }),
          },
    );
    setIsNew(false);
    notify('');
  }

  function cancelEditing() {
    setDraft(null);
    setIsNew(false);
    setSelection(null);
    retry.current = null;
    notify(t('Changes discarded.'));
  }

  function saveEditing() {
    if (!draft) return;
    const problem = layoutProblem(draft);
    if (problem) return notify(say(problem), 'danger');
    const name = draft.name.trim().toLowerCase();
    if (
      layout.buildings.some(
        (item) =>
          (isNew || item.id !== layout.selected) &&
          item.name.toLowerCase() === name,
      )
    )
      return notify(t('A block with this name already exists.'), 'danger');
    const target = isNew ? null : layout.selected;
    const payload = toSavePayload(draft, isNew ? null : layout.version);
    const key = JSON.stringify([target, payload]);
    const id =
      retry.current?.key === key ? retry.current.id : crypto.randomUUID();
    retry.current = { key, id };
    startTransition(async () => {
      const result = await saveBuildingLayoutAction(target, id, payload);
      if (!result.ok)
        return notify(failureText(result, translateFeedback), 'danger');
      retry.current = null;
      setDraft(null);
      setIsNew(false);
      setSelection(null);
      notify(t('Building layout saved.'));
      router.push(`${basePath}?building=${result.data}`);
      router.refresh();
    });
  }

  function createBuilding() {
    const next = createDraft(setup);
    setDraft({
      ...next,
      name:
        next.name ||
        t('Building {number}', { number: layout.buildings.length + 1 }),
    });
    setIsNew(true);
    setCreating(false);
    setSelection(null);
    notify(t('Building drafted. Adjust it, then save.'));
  }

  function archiveBuilding() {
    if (!saved) return;
    if (assigned > 0)
      return notify(
        t('Move this building’s placed units in Unit 360 first.'),
        'danger',
      );
    const form = new FormData();
    form.set('blockId', saved.id);
    form.set('active', 'false');
    startTransition(async () => {
      const result = await setBlockActiveAction(form);
      if (!result.ok)
        return notify(failureText(result, translateFeedback), 'danger');
      notify(t('Building archived.'));
      router.push(basePath);
      router.refresh();
    });
  }

  const dialogFeedback =
    feedback && selection ? (
      <p
        role={feedback.tone === 'danger' ? 'alert' : 'status'}
        className={`text-body ${feedback.tone === 'danger' ? 'text-danger' : 'text-success'}`}
      >
        {feedback.text}
      </p>
    ) : null;
  const readOnlyNote = (
    <>
      <p className="text-body">
        {canEdit
          ? t('Choose Edit layout to change this layout.')
          : t('You can view this layout but not change it.')}
      </p>
      <div className="flex justify-end">
        <Button onClick={closeEditor}>{t('Done')}</Button>
      </div>
    </>
  );

  return (
    <Card title={t('Building layout')}>
      <div className="grid gap-space-4">
        <div className="flex flex-wrap items-end gap-space-3">
          <div className="w-full max-w-sm">
            {draft ? (
              <TextInput
                id="designer-building-name"
                label={t('Building name')}
                maxLength={60}
                value={draft.name}
                onChange={(event) =>
                  setDraft({ ...draft, name: event.currentTarget.value })
                }
              />
            ) : layout.buildings.length ? (
              <SelectInput
                id="designer-building"
                label={t('Building')}
                value={layout.selected ?? ''}
                options={layout.buildings.map(({ id, name }) => ({
                  value: id,
                  label: name,
                }))}
                onChange={(event) => {
                  setSelection(null);
                  notify('');
                  router.push(
                    `${basePath}?building=${event.currentTarget.value}`,
                  );
                }}
              />
            ) : null}
          </div>
          {canEdit && editing ? (
            <div className="flex flex-wrap gap-space-2">
              <Button onClick={saveEditing} loading={pending}>
                {t('Save building')}
              </Button>
              <Button
                variant="secondary"
                disabled={pending}
                onClick={cancelEditing}
              >
                {t('Cancel')}
              </Button>
            </div>
          ) : null}
          {canEdit && !editing ? (
            <div className="flex flex-wrap gap-space-2">
              <Button onClick={startEditing} disabled={!saved || pending}>
                {t('Edit layout')}
              </Button>
              <Button
                variant="secondary"
                disabled={pending}
                onClick={() => {
                  setCreating(true);
                  notify('');
                }}
              >
                {t('Add building')}
              </Button>
              <Button
                variant="tertiary"
                disabled={!saved}
                loading={pending}
                onClick={archiveBuilding}
              >
                {t('Archive building')}
              </Button>
            </div>
          ) : null}
        </div>
        {editing ? (
          <p className="text-caption text-ink-muted">
            {t(
              'Use + on the roof to add a floor, + at the end of a floor to add a unit spot, and + under the building to add a basement. Select a floor name or any spot to edit it. A new spot is an empty position, not a unit record.',
            )}
          </p>
        ) : null}
        {feedback && !selection ? (
          <p
            role={feedback.tone === 'danger' ? 'alert' : 'status'}
            className={`text-caption ${feedback.tone === 'danger' ? 'text-danger' : 'text-success'}`}
          >
            {feedback.text}
          </p>
        ) : null}
        {shown && floors.length ? (
          <BuildingDrawing
            name={shown.name}
            floors={floors}
            mode={editing ? 'edit' : 'view'}
            selectedFloor={selection?.floorKey}
            selectedSpace={selection?.spaceKey}
            onFloor={(floorKey) => {
              setSelection({ floorKey });
              setCopyRange({ from: '', to: '' });
              notify('');
            }}
            onSpace={(floorKey, spaceKey) => {
              setSelection({ floorKey, spaceKey });
              notify('');
            }}
            onAddFloor={() => draft && apply(addFloor(draft, true))}
            onAddBasement={() => draft && apply(addFloor(draft, false))}
            onAddSpace={(floorKey) => draft && apply(addSpace(draft, floorKey))}
          />
        ) : saved ? (
          <p className="text-body">
            {canEdit
              ? t(
                  'This building has no layout yet. Choose Edit layout to draw it.',
                )
              : t('This building has no layout yet.')}
          </p>
        ) : (
          <p className="text-body">
            {canEdit
              ? t('No buildings yet. Add one to start.')
              : t('No buildings yet.')}
          </p>
        )}
        <LayoutLegend />
      </div>

      <BuildingFloorEditor
        apply={apply}
        closeEditor={closeEditor}
        copyRange={copyRange}
        draft={draft}
        feedback={dialogFeedback}
        floor={floor}
        floors={floors}
        readOnlyNote={readOnlyNote}
        setCopyRange={setCopyRange}
        setDraft={setDraft}
        setSelection={setSelection}
        space={space}
      />
      <BuildingSpaceEditor
        apply={apply}
        canOpenUnits={canOpenUnits}
        closeEditor={closeEditor}
        draft={draft}
        feedback={dialogFeedback}
        floor={floor}
        floorIndex={floorIndex}
        floors={floors}
        readOnlyNote={readOnlyNote}
        setDraft={setDraft}
        setSelection={setSelection}
        space={space}
        spaceIndex={spaceIndex}
      />
      <BuildingSetupDialog
        onCreate={createBuilding}
        open={creating}
        setOpen={setCreating}
        setSetup={setSetup}
        setup={setup}
      />
    </Card>
  );
}
