import { calculateAdvance, formatRupees } from "../src/utils/money.js";

describe("money utilities", () => {
  test("calculates a 10% advance in integer paise", () => {
    expect(calculateAdvance(4000)).toBe(400);
    expect(calculateAdvance(3000)).toBe(300);
  });

  test("rounds fractional paise down deterministically", () => {
    expect(calculateAdvance(105)).toBe(10);
  });

  test("formats paise for display only", () => {
    expect(formatRupees(6800)).toBe("68.00");
    expect(formatRupees(-400)).toBe("-4.00");
  });
});
