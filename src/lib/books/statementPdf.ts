import { getDocumentProxy } from "unpdf";
import { InputError } from "./errors";

// Server-only: turns a credit card statement PDF into lines of text, top to
// bottom, the way a person reads the activity table. What the lines mean is
// decided in cardStatement.ts.

export const STATEMENT_MAX_BYTES = 10 * 1024 * 1024;

/** The column heading that marks the right-hand edge of the activity table. */
const AMOUNT_HEADING = /^AMOUNT \(\$\)$/;
/** Amounts are right-aligned under the heading; this much slack keeps them in. */
const TABLE_EDGE_SLACK = 12;
/** Text within this many points vertically is on the same printed line. */
const SAME_LINE = 2;

interface Piece {
  text: string;
  x: number;
  y: number;
  right: number;
}

export async function statementRows(bytes: Uint8Array): Promise<string[]> {
  if (bytes.length > STATEMENT_MAX_BYTES) throw new InputError("That file is larger than 10 MB");
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
    throw new InputError("That file is not a PDF. Download the statement from RBC as a PDF and try again.");
  }

  const pdf = await getDocumentProxy(bytes);
  const rows: string[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const content = await (await pdf.getPage(pageNumber)).getTextContent();
    const pieces: Piece[] = [];
    for (const item of content.items) {
      if (!("str" in item) || !item.str.trim()) continue;
      const x = item.transform[4] as number;
      pieces.push({ text: item.str.trim(), x, y: item.transform[5] as number, right: x + item.width });
    }

    // The statement prints a side panel (cash back, interest rates) beside the
    // activity table. Text there shares lines with the table and is dropped.
    const heading = pieces.find((piece) => AMOUNT_HEADING.test(piece.text));
    const tableEdge = heading ? heading.right + TABLE_EDGE_SLACK : Number.POSITIVE_INFINITY;
    const inTable = pieces.filter((piece) => piece.x < tableEdge).sort((a, b) => b.y - a.y || a.x - b.x);

    let line: Piece[] = [];
    const flush = () => {
      if (line.length === 0) return;
      const text = line.sort((a, b) => a.x - b.x).map((piece) => piece.text).join(" ");
      rows.push(text.replace(/\s+/g, " "));
      line = [];
    };
    for (const piece of inTable) {
      if (line.length > 0 && Math.abs(line[0]!.y - piece.y) > SAME_LINE) flush();
      line.push(piece);
    }
    flush();
  }
  return rows;
}
