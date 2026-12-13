/** Today's date as YYYY-MM-DD in the machine's local time zone. */
export function todayISO(): string {
  return new Date().toLocaleDateString("en-CA");
}
