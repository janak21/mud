import { describe, expect, it } from "vitest";
import { estimateUsd, formatUsd } from "@/lib/run-estimate";

describe("estimateUsd", () => {
  it("prices the measured prompt, 400 output tokens per row, plus 30% for retries", () => {
    // 4000 chars = 1000 tokens; (1000 * 0.000002 + 400 * 0.00001) * 10 rows * 1.3 = 0.078
    expect(estimateUsd(4000, 10, { prompt: 0.000002, completion: 0.00001 })).toBeCloseTo(0.078, 6);
  });
  it("no price, no estimate", () => expect(estimateUsd(4000, 10, undefined)).toBeNull());
  it("a price that is not a finite number >= 0 gives no estimate", () => {
    expect(estimateUsd(4000, 10, { prompt: NaN, completion: 0.00001 })).toBeNull();
    expect(estimateUsd(4000, 10, { prompt: 0.000002, completion: -1 })).toBeNull();
    expect(estimateUsd(4000, 10, { prompt: Infinity, completion: 0.00001 })).toBeNull();
  });
});

describe("formatUsd", () => {
  it("rounds to cents", () => expect(formatUsd(0.078)).toBe("about $0.08"));
  it("says under a cent", () => expect(formatUsd(0.004)).toBe("under $0.01"));
  it("says when it does not know", () => expect(formatUsd(null)).toBe("price unknown"));
});
