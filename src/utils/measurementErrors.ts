import { isForbiddenError, PERMISSION_DENIED_MSG } from './permissions'

/** A problem in plain words with what to do about it. */
export interface ErrorItem { message: string; fix?: string; field?: string; row?: number }

/** Turns any error from the purchase service into plain-words items the screens can show. */
export function describeError(e: unknown): { message: string; fix?: string; items: ErrorItem[] } {
  if (isForbiddenError(e)) return { message: PERMISSION_DENIED_MSG, items: [] }
  const err = e as { message?: string; details?: { fix?: string; issues?: ErrorItem[] } }
  const items = err.details?.issues ?? []
  return {
    message: err.message || 'Something went wrong. Nothing was changed.',
    fix: err.details?.fix,
    items,
  }
}

/** Looks up the first message for a field, used to show an error beside the input. */
export function messageForField(items: ErrorItem[], field: string): ErrorItem | undefined {
  return items.find(i => i.field === field)
}
