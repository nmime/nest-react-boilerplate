import type { UseQueryResult } from '@tanstack/react-query';
import { createContext, type ReactNode, useContext } from 'react';
import { useErrorMessage } from './error-message';

export interface QueryErrorProps {
  message: string;
  retry: () => void;
}

interface QueryViewSet {
  loading: ReactNode;
  error: (props: QueryErrorProps) => ReactNode;
}

/** The app's default loading and error pieces: `<QueryViews value={{ loading, error }}>` near the root. */
export const QueryViews = createContext<QueryViewSet>({
  loading: null,
  error: ({ message }) => <p role="alert">{message}</p>,
});

interface QueryBoundaryProps<Data> extends Partial<QueryViewSet> {
  query: Pick<UseQueryResult<Data, Error>, 'data' | 'error' | 'refetch'>;
  /** Shown instead of the content for an empty list. */
  empty?: ReactNode;
  children: (data: Data) => ReactNode;
}

function isEmptyList(data: unknown): boolean {
  if (typeof data === 'object' && data !== null && 'items' in data) return isEmptyList(data.items);
  return Array.isArray(data) && data.length === 0;
}

/** Shows a query as loading, error with retry, empty or content. Data that is already there survives a failed reload. */
export function QueryBoundary<Data>({ query, empty, children, ...own }: QueryBoundaryProps<Data>) {
  const defaults = useContext(QueryViews);
  const describe = useErrorMessage();
  const { data, error } = query;
  if (data !== undefined) return empty !== undefined && isEmptyList(data) ? empty : children(data);
  if (!error) return own.loading === undefined ? defaults.loading : own.loading;
  const showError = own.error ?? defaults.error;
  return showError({ message: describe(error), retry: () => void query.refetch() });
}
