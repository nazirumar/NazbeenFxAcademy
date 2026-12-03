/** Small date helpers shared by review pages (kept out of the "use server" file). */
export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}
