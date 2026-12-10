// Minimal JPEG handling with no image library: check the file really is a JPEG,
// read its size, and remove metadata. Phone photos carry GPS coordinates in their
// metadata (EXIF), which would reveal a host's exact address, so it is always
// stripped before a photo is stored.

export class ImageError extends Error {}

const SOI = 0xd8;
const SOS = 0xda;
const EOI = 0xd9;
// Metadata segments we drop: APP1 (EXIF and XMP, incl. GPS), APP12/13 (IPTC,
// Photoshop), and comments. APP0 (JFIF), APP2 (colour profile) and APP14 (Adobe
// colour info) are kept because they affect how the picture looks.
const DROP = new Set([0xe1, 0xec, 0xed, 0xfe]);
const isSof = (m: number) => m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;

export function processJpeg(input: Uint8Array): { bytes: Uint8Array; width: number; height: number } {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== SOI) throw new ImageError("Please upload a JPEG photo.");
  const out: Uint8Array[] = [input.subarray(0, 2)];
  let width = 0;
  let height = 0;
  let i = 2;
  while (i < input.length) {
    if (input[i] !== 0xff) throw new ImageError("This photo file looks damaged.");
    const marker = input[i + 1]!;
    if (marker === 0xff) {
      i += 1; // padding
      continue;
    }
    if (marker === EOI) throw new ImageError("This photo file looks damaged.");
    if (i + 4 > input.length) throw new ImageError("This photo file looks damaged.");
    const length = (input[i + 2]! << 8) | input[i + 3]!;
    if (length < 2 || i + 2 + length > input.length) throw new ImageError("This photo file looks damaged.");
    if (isSof(marker) && length >= 7) {
      height = (input[i + 5]! << 8) | input[i + 6]!;
      width = (input[i + 7]! << 8) | input[i + 8]!;
    }
    if (marker === SOS) {
      out.push(input.subarray(i)); // image data to the end of the file
      break;
    }
    if (!DROP.has(marker)) out.push(input.subarray(i, i + 2 + length));
    i += 2 + length;
  }
  if (!width || !height) throw new ImageError("This photo file looks damaged.");
  const total = out.reduce((n, part) => n + part.length, 0);
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const part of out) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return { bytes, width, height };
}
