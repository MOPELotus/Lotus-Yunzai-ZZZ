import { expect, test } from "bun:test";
import { zzzMonthlyCommand } from "./monthly-command.ts";
import { zzzMonthlyDate } from "./monthly-model.ts";

test("monthly date aliases preserve profile and page captures", () => {
  const now = new Date("2027-01-01T16:00:00Z");
  for (const text of ["#绝区零月报26-12", "#绝区零月报26年12月", "#绝区零月报2026-12", "#绝区零月报2026年12月"]) {
    const match = zzzMonthlyCommand.exec(text + " 2 页 3")!;
    expect(match).not.toBeNull();
    expect(zzzMonthlyDate(match[2], match[3], now)).toBe("202612");
    expect(match[4]).toBe("2");
    expect(match[5]).toBe("3");
  }
  expect((zzzMonthlyCommand.exec("#绝区零月报2")?.slice(1) ?? []) as (string | undefined)[]).toEqual([undefined, undefined, undefined, "2", undefined]);
  expect((zzzMonthlyCommand.exec("#绝区零月报统计2 页3")?.slice(1) ?? []) as (string | undefined)[]).toEqual(["统计", undefined, undefined, "2", "3"]);
  expect(zzzMonthlyCommand.exec("#绝区零月报26-12页3")?.[5]).toBe("3");
  expect(zzzMonthlyCommand.test("#绝区零月报26-123")).toBe(false);
  expect(zzzMonthlyDate("26", "13", now)).toBeUndefined();
  expect(zzzMonthlyDate("27", "2", now)).toBeUndefined();
  expect(zzzMonthlyDate(undefined, "上", now)).toBe("202612");
});
