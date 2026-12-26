/**
 * Writes simple PDFs: colored boxes and lines of Helvetica text.
 *
 * Helvetica is built into every PDF reader, so nothing has to be embedded. That keeps this file
 * small enough to own, instead of trusting a large library with student names.
 */

import { strToU8 } from "fflate";
import { HELVETICA, HELVETICA_BOLD } from "./helvetica";

export type Color = readonly [red: number, green: number, blue: number];
export interface TextStyle {
  size: number;
  bold?: boolean;
  color: Color;
}

/** A4, in millimeters. */
const PAGE = { width: 210, height: 297 };
const POINTS_PER_MM = 72 / 25.4;

/** The built-in fonts only cover Latin-1, so use the closest plain letter for the rest. */
const REPLACEMENTS: Record<string, string> = {
  "’": "'",
  "‘": "'",
  "“": '"',
  "”": '"',
  "–": "-",
  "—": "-",
  "…": "...",
  "•": "-",
  Ł: "L",
  ł: "l",
  Đ: "D",
  đ: "d",
  ı: "i",
  Œ: "OE",
  œ: "oe",
};

export function pdfText(value: string): string {
  let text = "";
  for (const character of value) {
    const known = REPLACEMENTS[character] ?? character;
    if ([...known].every((item) => (item.codePointAt(0) ?? 0) <= 0xff)) {
      text += known;
    } else {
      // Split "ễ" into "e" and its accents, then keep the "e".
      const plain = [...known.normalize("NFKD")].filter((item) => item.charCodeAt(0) < 0x80);
      text += plain.join("") || "?";
    }
  }
  return text;
}

/** Width in millimeters. */
export function textWidth(text: string, { size, bold }: TextStyle): number {
  const widths = bold ? HELVETICA_BOLD : HELVETICA;
  const units = [...text].reduce((sum, item) => sum + (widths[item.charCodeAt(0) - 32] ?? 0), 0);
  return ((units / 1000) * size) / POINTS_PER_MM;
}

const point = (millimeters: number): string => (millimeters * POINTS_PER_MM).toFixed(2);
const fill = (color: Color): string =>
  `${color.map((part) => (part / 255).toFixed(3)).join(" ")} rg`;

export class PdfDocument {
  readonly #pages: string[][] = [[]];

  addPage(): void {
    this.#pages.push([]);
  }

  /** x and y are the top left corner, in millimeters from the top left of the page. */
  box(x: number, y: number, width: number, height: number, color: Color): void {
    const bottom = point(PAGE.height - y - height);
    this.#draw(`${fill(color)} ${point(x)} ${bottom} ${point(width)} ${point(height)} re f`);
  }

  /** Draw one line of text. Text wider than `maxWidth` is made smaller to fit. */
  text(value: string, x: number, baseline: number, style: TextStyle, maxWidth = Infinity): void {
    const text = pdfText(value);
    const size = style.size * Math.min(1, maxWidth / Math.max(textWidth(text, style), 0.01));
    // Control characters cannot be printed, and these three are PDF syntax.
    const safe = text.replace(/\p{Cc}/gu, " ").replace(/[\\()]/g, "\\$&");
    const position = `${point(x)} ${point(PAGE.height - baseline)}`;
    this.#draw(
      `BT ${fill(style.color)} /${style.bold ? "F2" : "F1"} ${size.toFixed(2)} Tf ` +
        `${position} Td (${safe}) Tj ET`,
    );
  }

  #draw(command: string): void {
    this.#pages.at(-1)?.push(command);
  }

  toBytes(): Uint8Array {
    const font = (name: string) =>
      `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
    const firstPage = 5;
    const pageIds = this.#pages.map((_, index) => firstPage + index * 2);
    const objects = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] >>`,
      font("Helvetica"),
      font("Helvetica-Bold"),
    ];
    for (const [index, commands] of this.#pages.entries()) {
      const content = commands.join("\n");
      objects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${point(PAGE.width)} ${point(PAGE.height)}] ` +
          `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${firstPage + index * 2 + 1} 0 R >>`,
        `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
      );
    }

    let file = "%PDF-1.4\n";
    const offsets = objects.map((object, index) => {
      const offset = file.length;
      file += `${index + 1} 0 obj\n${object}\nendobj\n`;
      return `${String(offset).padStart(10, "0")} 00000 n \n`;
    });
    const tableOffset = file.length;
    file +=
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.join("")}` +
      `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${tableOffset}\n%%EOF\n`;
    return strToU8(file, true); // One byte per character, so every offset above is right.
  }
}
