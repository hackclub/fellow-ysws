// Laying text out for a 2D canvas: the box's label and the monitor's screen are drawn this way.
// Pure: how wide a piece of text is comes in as a function, so the line breaking can be tested
// without a canvas. See openspec/changes/lite-journal-and-guided-tour/design.md decision 10.

export type Measure = (text: string) => number;

/** Breaks one long word into pieces that each fit. */
function chop(word: string, width: number, measure: Measure): string[] {
  const pieces: string[] = [];
  let piece = "";
  for (const ch of word) {
    if (piece && measure(piece + ch) > width) {
      pieces.push(piece);
      piece = ch;
    } else piece += ch;
  }
  if (piece) pieces.push(piece);
  return pieces;
}

/**
 * The lines `text` takes when no line may be wider than `width`. Lines break at spaces where they
 * can and inside a word only when the word alone is too wide. Line breaks in the text are kept, so a
 * blank line between paragraphs stays a blank line.
 */
export function wrapText(text: string, width: number, measure: Measure): string[] {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, "\n").split("\n")) {
    let line = "";
    for (const word of paragraph.split(/[ \t]+/).filter(Boolean)) {
      for (const piece of measure(word) > width ? chop(word, width, measure) : [word]) {
        const tried = line ? `${line} ${piece}` : piece;
        if (line && measure(tried) > width) {
          lines.push(line);
          line = piece;
        } else line = tried;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** The last `count` lines: what a screen shows of text that is still being typed. */
export function lastLines(lines: string[], count: number): string[] {
  return lines.length > count ? lines.slice(lines.length - count) : lines;
}

/** The first `count` lines, the last of them ending in an ellipsis if anything was cut: what fits on a label. */
export function clipLines(lines: string[], count: number, width: number, measure: Measure): string[] {
  if (lines.length <= count) return lines;
  const kept = lines.slice(0, count);
  let last = kept[count - 1];
  while (last && measure(`${last}…`) > width) last = last.slice(0, -1);
  kept[count - 1] = `${last.trimEnd()}…`;
  return kept;
}
