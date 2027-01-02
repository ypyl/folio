// A page's terminal empty line (add-trailing-empty-line). Folio stores pages so
// they always end with exactly one empty line: the editor presents one when a
// page opens, and every page or journal the app writes keeps one. This is a
// rule about the on-disk shape of a page, so it lives in the vault layer
// (ADR-0009, Markdown is canonical); the editor layer never imports it
// (ADR-0010), because App normalizes the string it hands the pane.

/** Normalize `text` so it ends with exactly one empty line: strip the trailing
 *  run of lines that hold nothing but whitespace, then append a blank line. A
 *  text with nothing but whitespace keeps it as its content, and whitespace
 *  above that run is untouched (`Done   ` keeps its spaces). */
export function withTrailingBlankLine(text: string): string {
  const body = text.replace(/(?:\n[ \t]*)+$/, '')
  return body === '' ? '\n' : `${body}\n\n`
}

/** The body `withTrailingBlankLine` keeps: the text minus the trailing
 *  whitespace run, cut at the run's first newline (the regex strips only from a
 *  newline; a run with none is content). Its length, never the slice: this is
 *  the typing-path half (warn-a-dirty-page-changed-elsewhere), and a slice is
 *  a copy of the whole document. */
function bodyLength(text: string): number {
  let end = text.length
  while (end > 0) {
    const code = text.charCodeAt(end - 1)
    if (code !== 10 && code !== 9 && code !== 32) break
    end--
  }
  let cut = end
  while (cut < text.length && text.charCodeAt(cut) !== 10) cut++
  return cut
}

/** Whether two texts normalize to the same page: the allocation-free form of
 *  `withTrailingBlankLine(a) === withTrailingBlankLine(b)` (the elsewhere-edit
 *  signal reads it on the render path). One pass over the shorter body, no
 *  copy: the detector never allocates in proportion to the document. */
export function samePageText(a: string, b: string): boolean {
  const la = bodyLength(a)
  const lb = bodyLength(b)
  if (la !== lb) return false
  for (let i = 0; i < la; i++) {
    if (a.charCodeAt(i) !== b.charCodeAt(i)) return false
  }
  return true
}
