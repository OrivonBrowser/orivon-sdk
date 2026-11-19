import compat from '@orivon/standards/compat' with { type: 'json' }

/** The hostings the newest synced Orivon runs for an integration type; none when it does not run that type. */
export function hostingsOf (type: string): readonly string[] {
  const runnable: Readonly<Record<string, readonly string[] | undefined>> | undefined = compat.entries.at(-1)?.runnable
  return runnable?.[type] ?? []
}
