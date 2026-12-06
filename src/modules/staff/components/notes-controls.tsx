// Render and edit society-staff performance notes.
'use client';

import {
  deleteStaffNoteAction,
  saveStaffNoteAction,
} from '@/app/(admin)/admin/staff/actions';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import { TextInput } from '@/components/ui/text-input';
import type { StaffNote } from '@/modules/staff/schemas/validation';
import { useId } from 'react';
import { StaffActionForm, type StaffFormAction } from './action-form';

const selectClass =
  'min-h-12 rounded-md border border-rule bg-surface px-space-3 focus-visible:outline-2 focus-visible:outline-focus';
const dateClass =
  'min-h-12 rounded-md border border-rule px-space-3 focus-visible:outline-2 focus-visible:outline-focus';
const NOTE_CATEGORIES = [
  ['training_needed', 'Training Needed'],
  ['warning', 'Warning'],
  ['appraisal', 'Appraisal'],
  ['appreciation', 'Appreciation'],
  ['other', 'Other'],
] as const;

function StaffNoteForm({
  staffId,
  note,
  today,
  action = saveStaffNoteAction,
}: {
  staffId: string;
  note?: StaffNote;
  today: string;
  action?: StaffFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const prefix = useId();
  return (
    <StaffActionForm
      action={action}
      input={(formData) => {
        const rating = String(formData.get('rating') ?? '');
        return {
          noteId: note?.id ?? null,
          staffId,
          noteDate: formData.get('noteDate'),
          category: formData.get('category'),
          rating: rating ? Number(rating) : null,
          note: formData.get('note'),
          action: formData.get('action') || null,
          followUpDate: formData.get('followUpDate') || null,
          status: formData.get('status'),
          expectedUpdatedAt: note?.updated_at ?? null,
        };
      }}
      submitLabel={note ? t('Save Note') : t('Add Note')}
      submitVariant="secondary"
    >
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor={`${prefix}-date`}
      >
        {t('Note Date')}
        <input
          className={dateClass}
          defaultValue={note?.note_date ?? today}
          id={`${prefix}-date`}
          max={today}
          name="noteDate"
          required
          type="date"
        />
      </label>
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor={`${prefix}-category`}
      >
        {t('Category')}
        <select
          className={selectClass}
          defaultValue={note?.category ?? 'appraisal'}
          id={`${prefix}-category`}
          name="category"
        >
          {NOTE_CATEGORIES.map(([value, label]) => (
            <option key={value} value={value}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor={`${prefix}-rating`}
      >
        {t('Rating (Optional)')}
        <select
          className={selectClass}
          defaultValue={note?.rating ? String(note.rating) : ''}
          id={`${prefix}-rating`}
          name="rating"
        >
          <option value="">{t('No Rating')}</option>
          {[1, 2, 3, 4, 5].map((value) => (
            <option key={value} value={value}>
              {t('{rating} Out of 5', { rating: value })}
            </option>
          ))}
        </select>
      </label>
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor={`${prefix}-note`}
      >
        {t('Note')}
        <textarea
          className="min-h-24 rounded-md border border-rule bg-surface p-space-3 focus-visible:outline-2 focus-visible:outline-focus"
          defaultValue={note?.note ?? ''}
          id={`${prefix}-note`}
          maxLength={2000}
          name="note"
          required
        />
      </label>
      <TextInput
        defaultValue={note?.action ?? ''}
        id={`${prefix}-action`}
        label={t('Action (Optional)')}
        maxLength={500}
        name="action"
      />
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor={`${prefix}-follow-up`}
      >
        {t('Follow-up Date (Optional)')}
        <input
          className={dateClass}
          defaultValue={note?.follow_up_date ?? ''}
          id={`${prefix}-follow-up`}
          name="followUpDate"
          type="date"
        />
      </label>
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor={`${prefix}-status`}
      >
        {t('Note Status')}
        <select
          className={selectClass}
          defaultValue={note?.status ?? 'open'}
          id={`${prefix}-status`}
          name="status"
        >
          <option value="open">{t('Open')}</option>
          <option value="closed">{t('Closed')}</option>
        </select>
      </label>
    </StaffActionForm>
  );
}

export function StaffNotesPanel({
  staffId,
  staffName,
  notes,
  canManage,
  today,
  saveAction = saveStaffNoteAction,
  deleteAction = deleteStaffNoteAction,
}: {
  staffId: string;
  staffName: string;
  notes: readonly StaffNote[];
  canManage: boolean;
  today: string;
  saveAction?: StaffFormAction;
  deleteAction?: StaffFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const categoryLabel = (value: StaffNote['category']) =>
    t(NOTE_CATEGORIES.find(([key]) => key === value)?.[1] ?? 'Other');
  return (
    <Card title={t('Performance Notes for {name}', { name: staffName })}>
      <div className="grid gap-space-4">
        {notes.length ? (
          <ul className="grid gap-space-3">
            {notes.map((note) => (
              <li
                className="grid gap-space-2 rounded-md border border-rule p-space-3"
                key={note.id}
              >
                <p className="text-body-strong">
                  {categoryLabel(note.category)} · {note.note_date} ·{' '}
                  {note.status === 'open' ? t('Open') : t('Closed')}
                </p>
                {note.rating ? (
                  <p className="text-caption">
                    {t('{rating} Out of 5', { rating: note.rating })}
                  </p>
                ) : null}
                <p className="text-body whitespace-pre-line">{note.note}</p>
                {note.action ? (
                  <p className="text-caption">
                    {t('Action: {action}', { action: note.action })}
                  </p>
                ) : null}
                <p className="text-caption text-ink-muted">
                  {t('Recorded by {name}', { name: note.recorded_by })}
                  {note.follow_up_date
                    ? ` · ${t('Follow up on {date}', { date: note.follow_up_date })}`
                    : ''}
                </p>
                {canManage && note.can_edit ? (
                  <details>
                    <summary className="min-h-12 cursor-pointer content-center rounded-sm text-caption focus-visible:outline-2 focus-visible:outline-focus">
                      {t('Edit Note')}
                    </summary>
                    <div className="mt-space-3">
                      <StaffNoteForm
                        action={saveAction}
                        note={note}
                        staffId={staffId}
                        today={today}
                      />
                    </div>
                  </details>
                ) : null}
                {canManage ? (
                  <StaffActionForm
                    action={deleteAction}
                    confirmMessage={t(
                      'Delete this note? This cannot be undone.',
                    )}
                    input={() => ({ noteId: note.id })}
                    submitLabel={t('Delete Note')}
                    submitVariant="destructive"
                  >
                    <span className="sr-only">{t('Delete Note')}</span>
                  </StaffActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No performance notes yet.')}
          </p>
        )}
        {canManage ? (
          <details>
            <summary className="min-h-12 cursor-pointer content-center rounded-sm text-body-strong focus-visible:outline-2 focus-visible:outline-focus">
              {t('Add a Note')}
            </summary>
            <div className="mt-space-3">
              <StaffNoteForm
                action={saveAction}
                staffId={staffId}
                today={today}
              />
            </div>
          </details>
        ) : null}
      </div>
    </Card>
  );
}
