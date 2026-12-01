/** Calendar helpers in Vietnam time, so prompts and hashtags never use a past year. */
const parts = (now: Date) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric" })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  return { day: p.day, month: Number(p.month), year: Number(p.year), monthText: p.month };
};

/** "01/12/2026" */
export function vnDate(now: Date): string {
  const p = parts(now);
  return `${p.day}/${p.monthText}/${p.year}`;
}

export const vnYear = (now: Date): number => parts(now).year;

/** Tết falls in late January or February: from March on, the next Tết is next year's. */
export function upcomingTetYear(now: Date): number {
  const p = parts(now);
  return p.month >= 3 ? p.year + 1 : p.year;
}

/** One line for prompts: "Hôm nay là 01/12/2026, Tết sắp tới là Tết 2027." */
export const dateContext = (now: Date) => `Hôm nay là ${vnDate(now)}, Tết sắp tới là Tết ${upcomingTetYear(now)}.`;
