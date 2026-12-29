/** The time zones that this browser knows. Not each browser has UTC in its list. */
export const TIME_ZONES: readonly string[] = [
  ...new Set([...Intl.supportedValuesOf("timeZone"), "UTC"]),
];
