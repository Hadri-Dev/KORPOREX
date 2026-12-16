import { piecesOf, printedLines } from "@/lib/books/pdfText";
import { COLUMN_GAP } from "@/lib/books/receiptText";

// Browser-only: turns a receipt file into lines of text for receiptText.ts.
// A PDF that carries its own text is read directly. A scan or a photo is read
// by picture (OCR, tesseract.js), which runs in the browser: the receipt is
// not sent anywhere. Both libraries are loaded only when a receipt is read.

/** Below this many letters a PDF page is taken to be a scan with no text of its own. */
const SCAN_BELOW_LETTERS = 30;
/** Receipts put what matters on the first page; later pages are terms and line detail. */
const PAGES_READ = 2;
/** Scans are drawn at this scale before reading; small print is unreadable at 1. */
const SCAN_SCALE = 2;

type Say = (message: string) => void;

async function readPicture(pictures: (Blob | HTMLCanvasElement)[], say: Say): Promise<string[]> {
  say("Reading the picture of the receipt. This can take up to a minute the first time...");
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng");
  try {
    const lines: string[] = [];
    for (const picture of pictures) lines.push(...(await worker.recognize(picture)).data.text.split("\n"));
    return lines;
  } finally {
    await worker.terminate();
  }
}

async function readPdf(bytes: Uint8Array, say: Say): Promise<string[]> {
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  const lines: string[] = [];
  const scans: HTMLCanvasElement[] = [];
  for (let pageNumber = 1; pageNumber <= Math.min(pdf.numPages, PAGES_READ); pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const printed = printedLines(piecesOf(await page.getTextContent())).map((line) =>
      line
        .map((piece, index) => {
          const before = line[index - 1];
          // A wide gap is a second column: the supplier's address beside the customer's.
          const gap = before && piece.x - before.right > Math.max(12, 1.5 * piece.height);
          return `${index === 0 ? "" : gap ? COLUMN_GAP : " "}${piece.text}`;
        })
        .join(""),
    );
    if (printed.join("").replace(/[^a-z]/gi, "").length >= SCAN_BELOW_LETTERS) {
      lines.push(...printed);
      continue;
    }
    const viewport = page.getViewport({ scale: SCAN_SCALE });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const canvasContext = canvas.getContext("2d");
    if (!canvasContext) continue;
    await page.render({ canvas, canvasContext, viewport }).promise;
    scans.push(canvas);
  }
  return scans.length > 0 ? [...lines, ...(await readPicture(scans, say))] : lines;
}

/** The text of one stored receipt, line by line. Throws when the file cannot be fetched or read. */
export async function receiptLines(receiptId: number, fileName: string, say: Say): Promise<string[]> {
  say("Reading the receipt...");
  const response = await fetch(`/api/admin/books/receipts/${receiptId}`);
  if (!response.ok) throw new Error(`The receipt could not be opened (${response.status})`);
  const file = await response.blob();
  return /\.pdf$/i.test(fileName) ? readPdf(new Uint8Array(await file.arrayBuffer()), say) : readPicture([file], say);
}
