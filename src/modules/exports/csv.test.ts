import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("csv", () => {
  it("quotes every cell, escapes quotes and neutralises formulas", () => {
    const csv = toCsv([{ a: 'Say "hi"', b: "=HYPERLINK(1)", c: true, d: null as string | null, e: -5 }], [
      { header: "A", value: (r) => r.a },
      { header: "B", value: (r) => r.b },
      { header: "C", value: (r) => r.c },
      { header: "D", value: (r) => r.d },
      { header: "E", value: (r) => r.e },
    ]);
    expect(csv).toBe('﻿"A","B","C","D","E"\r\n"Say ""hi""","\'=HYPERLINK(1)","Yes","","\'-5"\r\n');
  });
});
