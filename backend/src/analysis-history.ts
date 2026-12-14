// The record list and its month selector both use the Korean calendar date.
export function getHistoryMonthBounds(month: string): { start: number; end: number } | null {
  if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const [year, monthNumber] = month.split("-").map(Number);
  const seoulOffset = 9 * 60 * 60 * 1000;
  return {
    start: Date.UTC(year, monthNumber - 1, 1) - seoulOffset,
    end: Date.UTC(year, monthNumber, 1) - seoulOffset,
  };
}
