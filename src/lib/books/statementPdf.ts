import { getDocumentProxy } from "unpdf";
import { InputError } from "./errors";
import { piecesOf, printedLines } from "./pdfText";

// Server-only: turns a credit card statement PDF into lines of text, top to
// bottom, the way a person reads the activity table. What the lines mean is
// decided in cardStatement.ts.

export const STATEMENT_MAX_BYTES = 10 * 1024 * 1024;

/** The column heading that marks the right-hand edge of the activity table. */
const AMOUNT_HEADING = /^AMOUNT \(\$\)$/;
/** Amounts are right-aligned under the heading; this much slack keeps them in. */
const TABLE_EDGE_SLACK = 12;

export async function statementRows(bytes: Uint8Array): Promise<string[]> {
  if (bytes.length > STATEMENT_MAX_BYTES) throw new InputError("That file is larger than 10 MB");
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
    throw new InputError("That file is not a PDF. Download the statement from RBC as a PDF and try again.");
  }

  const pdf = await getDocumentProxy(bytes);
  const rows: string[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const content = await (await pdf.getPage(pageNumber)).getTextContent();
    const pieces = piecesOf(content);

    // The statement prints a side panel (cash back, interest rates) beside the
    // activity table. Text there shares lines with the table and is dropped.
    const heading = pieces.find((piece) => AMOUNT_HEADING.test(piece.text));
    const tableEdge = heading ? heading.right + TABLE_EDGE_SLACK : Number.POSITIVE_INFINITY;
    for (const line of printedLines(pieces.filter((piece) => piece.x < tableEdge))) {
      rows.push(line.map((piece) => piece.text).join(" ").replace(/\s+/g, " "));
    }
  }
  return rows;
}
