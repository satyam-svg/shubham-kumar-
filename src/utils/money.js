import { AppError } from "./errors.js";

export function assertPaise(value, { allowZero = true } = {}) {
  if (
    !Number.isSafeInteger(value) ||
    value < 0 ||
    (!allowZero && value === 0)
  ) {
    throw new AppError(
      400,
      "INVALID_AMOUNT",
      "Amount must be a positive integer expressed in paise",
    );
  }
}

export function calculateAdvance(earningPaise) {
  assertPaise(earningPaise);
  return Math.floor((earningPaise * 10) / 100);
}

export function formatRupees(paise) {
  return (paise / 100).toFixed(2);
}
