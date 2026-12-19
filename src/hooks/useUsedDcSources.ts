import { useMemo } from 'react'
import { dcSourcesApi, type DcDepartment } from '../api/dcSources'
import { useApiData } from './useApiData'

const RETRY_DELAYS_MS = [500, 1500]

/** Retries transient failures (network, 5xx); a 4xx answer is final. */
async function fetchWithRetry(department: DcDepartment): Promise<string[]> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await dcSourcesApi.used(department)
    } catch (e) {
      const status = (e as { httpStatus?: number }).httpStatus
      const transient = status === undefined || status >= 500
      if (!transient || attempt >= RETRY_DELAYS_MS.length) throw e
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAYS_MS[attempt]))
    }
  }
}

/**
 * Single client-side owner of the "already used source" rule. The server decides (same data it uses to block a
 * second confirm); the UI only hides what the server reports.
 *
 * - `loading`: still asking. Keep the dropdown disabled so a used source never flashes up.
 * - `error`: the check failed (after retries). The dropdown stays usable, unfiltered, with a warning and a Retry
 *   button: the server still refuses a duplicate when the DC is confirmed, so nothing wrong can slip through, and
 *   the user is never blocked from entering a DC because of this convenience filter.
 */
export function useUsedDcSources(department: DcDepartment) {
  const { data, loading, error, reload } = useApiData(() => fetchWithRetry(department), [department])
  const usedIds = useMemo(() => new Set(data ?? []), [data])
  return { usedIds, loading, error, reload }
}
