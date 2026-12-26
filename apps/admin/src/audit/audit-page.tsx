import { useApiQuery, useI18n } from '@app/client';
import { auditApi, type AuditEvent } from '@app/contracts';
import { Button, type Column, Input } from '@app/ui';
import { keepPreviousData } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { X } from 'lucide-react';
import { useState } from 'react';
import { Filters, ListTable, SelectFilter, useListSearch } from '../shared/list-page';
import { noValue, Page, Time } from '../shared/page';
import { EventSheet } from './event-sheet';
import { knownActions, knownTargetTypes, useEventLabels } from './event-labels';

const route = getRouteApi('/console/audit');

export function AuditPage() {
  const { t } = useI18n();
  const labels = useEventLabels();
  const search = route.useSearch();
  const { setFilters } = useListSearch();
  const [selected, setSelected] = useState<AuditEvent | null>(null);
  const query = useApiQuery(auditApi.list, { query: search }, { placeholderData: keepPreviousData });

  const columns: Column<AuditEvent>[] = [
    {
      key: 'action',
      header: t('audit.action'),
      cell: ({ action }) => <span className="block text-left">{labels.action(action)}</span>,
    },
    { key: 'actor', header: t('audit.actor'), cell: labels.actor },
    {
      key: 'target',
      header: t('audit.target'),
      cell: ({ targetType, targetId }) => (
        <span className="grid sm:max-w-44">
          {labels.targetType(targetType)}
          <code className="truncate text-xs text-muted-foreground">{targetId}</code>
        </span>
      ),
    },
    {
      key: 'reason',
      header: t('audit.reason'),
      cell: ({ reason }) => <span className="line-clamp-2 sm:max-w-64">{reason ?? noValue}</span>,
    },
    { key: 'time', header: t('audit.time'), cell: ({ createdAt }) => <Time value={createdAt} exact /> },
  ];
  // A link may carry a value this version has no name for; the filter still has to show it.
  const optionsOf = (known: readonly string[], current: string | undefined, label: (value: string) => string) =>
    [...known, ...(current && !known.includes(current) ? [current] : [])].map((value) => ({
      value,
      label: label(value),
    }));
  const show = (filters: Partial<typeof search>) => {
    setSelected(null);
    setFilters(filters);
  };

  return (
    <Page title={t('audit.title')}>
      <Filters>
        <SelectFilter
          label={t('audit.action')}
          value={search.action}
          options={optionsOf(knownActions, search.action, labels.action)}
          onChange={(action) => setFilters({ action })}
        />
        <SelectFilter
          label={t('audit.targetType')}
          value={search.targetType}
          options={optionsOf(knownTargetTypes, search.targetType, labels.targetType)}
          onChange={(targetType) => setFilters({ targetType })}
        />
        <DayFilter label={t('audit.from')} value={search.from} onChange={(from) => setFilters({ from })} />
        {/* The API takes the end as an exclusive moment, a person means the whole day. */}
        <DayFilter label={t('audit.to')} value={search.to} addDays={1} onChange={(to) => setFilters({ to })} />
        {search.actorId && (
          <IdFilter label={t('audit.actor')} id={search.actorId} onRemove={() => setFilters({ actorId: undefined })} />
        )}
        {search.targetId && (
          <IdFilter
            label={t('audit.target')}
            id={search.targetId}
            onRemove={() => setFilters({ targetId: undefined })}
          />
        )}
      </Filters>
      <ListTable
        query={query}
        label={t('audit.title')}
        columns={columns}
        rowLink={(event) => <button type="button" onClick={() => setSelected(event)} />}
        emptyTitle={t('audit.empty')}
      />
      {selected && <EventSheet event={selected} onFilter={show} onClose={() => setSelected(null)} />}
    </Page>
  );
}

/** What is being typed, until the URL says something else, for example after "Clear filters". */
function useDraft(value: string) {
  const [draft, setDraft] = useState({ value, text: value });
  if (draft.value !== value) setDraft({ value, text: draft.text.trim() === value ? draft.text : value });
  return [draft.text, (text: string) => setDraft({ value, text })] as const;
}

interface DayFilterProps {
  label: string;
  value: string | undefined;
  /** Distance between the chosen day and the moment in the URL. */
  addDays?: number;
  onChange: (value: string | undefined) => void;
}

function DayFilter({ label, value, addDays = 0, onChange }: DayFilterProps) {
  const [day, setDay] = useDraft(value ? dayOf(value, -addDays) : '');
  return (
    <label className="flex items-center gap-2 text-muted-foreground max-sm:flex-1 max-sm:basis-2/5 max-sm:flex-col max-sm:items-start max-sm:gap-1">
      {label}
      <Input
        type="date"
        value={day}
        min="2000-01-01"
        onChange={({ target }) => {
          setDay(target.value);
          // While a year is typed the field already reports dates such as 0020-05-01.
          if (!target.value) onChange(undefined);
          else if (target.value >= '2000') onChange(startOf(target.value, addDays));
        }}
        className="sm:w-40"
      />
    </label>
  );
}

function startOf(day: string, addDays: number): string {
  const date = new Date(`${day}T00:00`);
  date.setDate(date.getDate() + addDays);
  return date.toISOString();
}

function dayOf(moment: string, addDays: number): string {
  const date = new Date(moment);
  date.setDate(date.getDate() + addDays);
  const parts = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  return parts.map((part) => String(part).padStart(2, '0')).join('-');
}

function IdFilter({ label, id, onRemove }: { label: string; id: string; onRemove: () => void }) {
  const { t } = useI18n();
  return (
    <span className="flex max-w-full items-center gap-1 rounded-md border border-border bg-card pl-3">
      <span className="text-muted-foreground">{label}</span>
      <code className="max-w-40 truncate text-xs" title={id}>
        {id}
      </code>
      <Button variant="ghost" size="icon" aria-label={t('list.removeFilter', { label })} onClick={onRemove}>
        <X aria-hidden />
      </Button>
    </span>
  );
}
