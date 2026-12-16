// The text of a PDF page as printed lines, top to bottom and left to right.
// Used for card statements (server) and for receipts (browser).

export interface Piece {
  text: string;
  x: number;
  y: number;
  right: number;
  height: number;
}

/** Text within this many points vertically is on the same printed line. */
const SAME_LINE = 2;

interface TextContent {
  items: readonly unknown[];
}

export function piecesOf(content: TextContent): Piece[] {
  const pieces: Piece[] = [];
  for (const item of content.items) {
    const piece = item as { str?: string; transform?: number[]; width?: number; height?: number };
    if (typeof piece.str !== "string" || !piece.str.trim() || !piece.transform) continue;
    const x = piece.transform[4] as number;
    pieces.push({
      text: piece.str.trim(),
      x,
      y: piece.transform[5] as number,
      right: x + (piece.width ?? 0),
      height: piece.height ?? 0,
    });
  }
  return pieces;
}

export function printedLines(pieces: Piece[]): Piece[][] {
  const lines: Piece[][] = [];
  let line: Piece[] = [];
  const flush = () => {
    if (line.length > 0) lines.push(line.sort((a, b) => a.x - b.x));
    line = [];
  };
  for (const piece of [...pieces].sort((a, b) => b.y - a.y || a.x - b.x)) {
    if (line.length > 0 && Math.abs(line[0]!.y - piece.y) > SAME_LINE) flush();
    line.push(piece);
  }
  flush();
  return lines;
}
