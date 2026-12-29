export type QuotaPeriod = "year" | "month" | "day";

/**
 * The first moment of the period that `at` lies in. Every Quota takes its periods from here. They
 * turn at midnight in the local time of the server, which an operator sets with `TZ`.
 */
export function startOfPeriod(period: QuotaPeriod, at: Date): Date {
  return periodStart(period, at, 0);
}

/** The first moment of the period after the one that `at` lies in, which is the next reset. */
export function startOfNextPeriod(period: QuotaPeriod, at: Date): Date {
  return periodStart(period, at, 1);
}

/** `Date` carries a day or month beyond the end over into the next month or year. */
function periodStart(period: QuotaPeriod, at: Date, periodsLater: number): Date {
  switch (period) {
    case "day":
      return new Date(at.getFullYear(), at.getMonth(), at.getDate() + periodsLater);
    case "month":
      return new Date(at.getFullYear(), at.getMonth() + periodsLater, 1);
    case "year":
      return new Date(at.getFullYear() + periodsLater, 0, 1);
  }
}
