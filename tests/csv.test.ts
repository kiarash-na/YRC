import { describe, expect, it } from "vitest";

import { csvCell, csvHeaders, toCsv } from "@/lib/csv";

describe("csvCell", () => {
  it("quotes every cell and doubles quotes", () => {
    expect(csvCell("Ana")).toBe('"Ana"');
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("line\nbreak")).toBe('"line\nbreak"');
  });
  it("renders empty values as empty cells", () => {
    expect(csvCell(null)).toBe('""');
    expect(csvCell(undefined)).toBe('""');
    expect(csvCell("")).toBe('""');
  });
  it("neutralises spreadsheet formulas", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell("+1")).toBe('"\'+1"');
    expect(csvCell("-2+3")).toBe('"\'-2+3"');
    expect(csvCell("@SUM(A1)")).toBe('"\'@SUM(A1)"');
    expect(csvCell("\tx")).toBe('"\'\tx"');
  });
  it("keeps real numbers (including negatives) as numbers", () => {
    expect(csvCell(-5)).toBe('"-5"');
    expect(csvCell(12)).toBe('"12"');
    expect(csvCell(true)).toBe('"true"');
  });
});

describe("toCsv", () => {
  it("writes a BOM, a header and CRLF rows", () => {
    expect(toCsv(["a", "b"], [[1, "x"], [null, "y"]])).toBe('﻿"a","b"\r\n"1","x"\r\n"","y"\r\n');
  });
});

describe("csvHeaders", () => {
  it("sets a safe attachment filename", () => {
    const h = csvHeaders("participants Sunday run/ä.csv") as Record<string, string>;
    expect(h["Content-Disposition"]).toBe('attachment; filename="participants-Sunday-run-.csv"');
    expect(h["Content-Type"]).toContain("text/csv");
  });
});
