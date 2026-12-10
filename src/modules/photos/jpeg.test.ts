import { describe, expect, it } from "vitest";
import { ImageError, processJpeg } from "./jpeg";

// A tiny hand-built JPEG: SOI, APP1 "Exif" with fake GPS text, COM, SOF0 (640x480), SOS, data, EOI.
function segment(marker: number, payload: number[]) {
  const length = payload.length + 2;
  return [0xff, marker, length >> 8, length & 0xff, ...payload];
}
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const sof0 = segment(0xc0, [8, 480 >> 8, 480 & 0xff, 640 >> 8, 640 & 0xff, 1, 1, 0x11, 0]);
const jpeg = new Uint8Array([
  0xff, 0xd8,
  ...segment(0xe0, ascii("JFIF\0")),
  ...segment(0xe1, ascii("Exif\0\0GPS -35.1082,147.3598")),
  ...segment(0xfe, ascii("taken at 12 Example St")),
  ...sof0,
  ...segment(0xda, [1, 1, 0, 0, 63, 0]),
  0x12, 0x34, 0x56,
  0xff, 0xd9,
]);
const text = (b: Uint8Array) => new TextDecoder("latin1").decode(b);

describe("processJpeg", () => {
  it("reads the size and strips location and comment metadata", () => {
    const { bytes, width, height } = processJpeg(jpeg);
    expect([width, height]).toEqual([640, 480]);
    expect(text(jpeg)).toContain("GPS");
    expect(text(bytes)).not.toContain("GPS");
    expect(text(bytes)).not.toContain("Example St");
    expect(text(bytes)).toContain("JFIF");
    expect(bytes[bytes.length - 1]).toBe(0xd9);
  });

  it("rejects files that aren't JPEGs or are cut short", () => {
    expect(() => processJpeg(new TextEncoder().encode("<svg onload=alert(1)>"))).toThrow(ImageError);
    expect(() => processJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toThrow(/JPEG/);
    expect(() => processJpeg(jpeg.subarray(0, 30))).toThrow(/damaged/);
  });
});
