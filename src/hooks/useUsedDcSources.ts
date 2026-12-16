import { useMemo } from 'react'
import { dcSourcesApi, type DcDepartment } from '../api/dcSources'
import { useApiData } from './useApiData'

/**
 * Single client-side owner of the "already used source" rule. The server decides (same data it uses to block a
 * second confirm); the UI only hides what the server reports.
 *
 * `ready` is false while loading or after a failure: callers must keep their dropdown disabled until it is true,
 * otherwise a used source could briefly appear.
 */
export function useUsedDcSources(department: DcDepartment) {
  const { data, loading, error, reload } = useApiData(() => dcSourcesApi.used(department), [department])
  const usedIds = useMemo(() => new Set(data ?? []), [data])
  return { usedIds, ready: !loading && !error && data !== null, loading, error, reload }
}
