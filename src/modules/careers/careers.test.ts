import { describe, expect, it } from "vitest";
import { isAcceptingApplications, slugify, sniffCv, sydneyDate } from "./careers";

describe("careers helpers", () => {
  it("makes tidy slugs", () => {
    expect(slugify("Host Partnerships Coordinator (Wagga)")).toBe("host-partnerships-coordinator-wagga");
    expect(slugify("!!!")).toBe("job");
  });

  it("accepts PDF and Word files only, by their bytes", () => {
    expect(sniffCv(new TextEncoder().encode("%PDF-1.7 rest"))?.ext).toBe("pdf");
    const docx = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new TextEncoder().encode("....................[Content_Types].xml word/document.xml")]);
    expect(sniffCv(docx)?.ext).toBe("docx");
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new TextEncoder().encode("..............................photos/cat.jpg")]);
    expect(sniffCv(zip)).toBeNull();
    expect(sniffCv(new Uint8Array([0xff, 0xd8, 0xff, 0x00]))).toBeNull();
  });

  it("stops taking applications after the closing date, in Sydney time", () => {
    const now = new Date("2027-03-01T14:30:00Z"); // 1:30am 2 March in Sydney
    expect(sydneyDate(now)).toBe("2027-03-02");
    expect(isAcceptingApplications({ status: "open", closesOn: "2027-03-02" }, now)).toBe(true);
    expect(isAcceptingApplications({ status: "open", closesOn: "2027-03-01" }, now)).toBe(false);
    expect(isAcceptingApplications({ status: "open", closesOn: null }, now)).toBe(true);
    expect(isAcceptingApplications({ status: "draft", closesOn: null }, now)).toBe(false);
  });
});
