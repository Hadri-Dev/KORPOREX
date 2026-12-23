// Plain-text version of an email's HTML body. `sendMail` attaches it as the
// text/plain alternative: spam filters mark down HTML-only mail, and some
// clients show the text part. Written for the markup the email templates in
// this repo produce (p, div, h1, br, tables of label/value rows, ul/li, a,
// pre); it is not a general HTML parser.

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  middot: "·",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  copy: "©",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
};

// Stand-ins used while tags are being stripped, so text we add ourselves
// (cell separators, the <...> around a link address) survives the strip.
const CELL = "\uE000";
const OPEN = "\uE001";
const CLOSE = "\uE002";
// Block edges. LINE means "start a new line here", PARA "leave a blank line".
// Several in a row count once, so </tr><tr> is one line break, not two.
const LINE = "\uE003";
const PARA = "\uE004";

// One pass, so "&amp;lt;" becomes "&lt;" and is not decoded a second time.
function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (whole, name: string) => {
    if (name[0] === "#") {
      const hex = name[1].toLowerCase() === "x";
      const code = parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

function stripTags(s: string): string {
  return s.replace(/<[^>]*>/g, "");
}

export function htmlToText(html: string): string {
  let s = html.replace(/[\uE000-\uE004]/g, "").replace(/\r\n?/g, "\n");

  s = s.replace(/<!--[\s\S]*?-->/g, "");
  s = s.replace(/<(head|style|script|title)\b[^>]*>[\s\S]*?<\/\1>/gi, "");

  // Links keep their address, or a button would lose the only thing it does.
  s = s.replace(
    /<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi,
    (_whole, dq: string | undefined, sq: string | undefined, inner: string) => {
      const href = (dq ?? sq ?? "").trim();
      const label = stripTags(inner).trim();
      if (!href || href.startsWith("#")) return label;
      const address = href.replace(/^mailto:/i, "");
      if (!label || label === href || label === address) return address;
      return `${label} ${OPEN}${address}${CLOSE}`;
    },
  );

  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<\/t[dh]>\s*<t[dh]\b[^>]*>/gi, CELL);
  s = s.replace(/<li\b[^>]*>/gi, `${LINE}- `);
  s = s.replace(/<\/?(p|h[1-6]|table|ul|ol|pre|blockquote)\b[^>]*>/gi, PARA);
  s = s.replace(/<\/?(div|tr|li)\b[^>]*>/gi, LINE);

  s = decodeEntities(stripTags(s)).replace(/\u00a0/g, " ");

  // Line breaks the customer typed (or a <br>) next to a block edge are kept,
  // up to one blank line.
  s = s.replace(/[ \t\n]*(?:[\uE003\uE004][ \t\n]*)+/g, (run) => {
    if (run.includes(PARA)) return "\n\n";
    return run.split("\n").length > 2 ? "\n\n" : "\n";
  });

  // "Label" + "Value" cells read as "Label: Value"; a label that already ends
  // in a colon or question mark just gets a space.
  s = s.replace(new RegExp(`([^\\n${CELL}]?)[ \\t]*${CELL}[ \\t]*`, "g"), (_whole, prev: string) => {
    if (!prev) return "";
    return prev + (/[:?]/.test(prev) ? " " : ": ");
  });

  s = s.split(OPEN).join("<").split(CLOSE).join(">");

  return s
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
