import { describe, expect, it } from 'vitest'
import { samePageText, withTrailingBlankLine } from './trailing'

describe('withTrailingBlankLine (add-trailing-empty-line)', () => {
  it('adds a blank line after content with no trailing newline', () => {
    expect(withTrailingBlankLine('Done')).toBe('Done\n\n')
  })

  it('turns a single trailing newline into one empty line', () => {
    expect(withTrailingBlankLine('Done\n')).toBe('Done\n\n')
  })

  it('collapses several trailing blank lines to one', () => {
    expect(withTrailingBlankLine('Done\n\n\n')).toBe('Done\n\n')
  })

  it('makes an empty text a single empty line', () => {
    expect(withTrailingBlankLine('')).toBe('\n')
  })

  it('treats a text of only newlines as empty', () => {
    expect(withTrailingBlankLine('\n\n')).toBe('\n')
  })

  it('drops a terminal run of blank or whitespace-only lines to one', () => {
    // A page written by another tool often ends `text\n   \n`: the rule is one
    // empty line, not a line that merely looks empty.
    expect(withTrailingBlankLine('Done\n   \n')).toBe('Done\n\n')
    expect(withTrailingBlankLine('Done\n\t\n  ')).toBe('Done\n\n')
    expect(withTrailingBlankLine('Done\n \t\n\n ')).toBe('Done\n\n')
  })

  it('keeps whitespace-only content and adds the blank line', () => {
    expect(withTrailingBlankLine('   ')).toBe('   \n\n')
  })

  it('keeps the content above the terminal line exactly', () => {
    expect(withTrailingBlankLine('  _a_\n*b*')).toBe('  _a_\n*b*\n\n')
  })

  it('is idempotent', () => {
    expect(withTrailingBlankLine('Done\n\n')).toBe('Done\n\n')
    expect(withTrailingBlankLine('\n')).toBe('\n')
  })
})

describe('samePageText (warn-a-dirty-page-changed-elsewhere)', () => {
  it('reads texts that differ only in the terminal empty line as the same', () => {
    expect(samePageText('Done', 'Done\n')).toBe(true)
    expect(samePageText('Done\n\n', 'Done')).toBe(true)
    expect(samePageText('Done\n\n\n  ', 'Done\n')).toBe(true)
  })

  it('reads a raw draft against its normalized file as the same', () => {
    // The shape the detector sees after the app's own save: the draft holds
    // the raw typed text, the index the normalized file text.
    expect(samePageText('Done', 'Done\n\n')).toBe(true)
    expect(samePageText('', '\n')).toBe(true)
  })

  it('reads texts whose content differs as different', () => {
    expect(samePageText('Done', 'Done too')).toBe(false)
    expect(samePageText('Done', 'done')).toBe(false)
    expect(samePageText('', 'Done')).toBe(false)
  })

  it('keeps a trailing run with no newline as content, as the rule does', () => {
    expect(samePageText('Done ', 'Done')).toBe(false)
    expect(samePageText('Done \n', 'Done ')).toBe(true)
    expect(samePageText('Done \n', 'Done\n')).toBe(false)
  })

  it('agrees with the normalizer on many pairs', () => {
    // The property the detector leans on: samePageText is exactly equality of
    // the normalized forms.
    const pieces = [
      '',
      'Done',
      'Done\n',
      'Done\n\n',
      'Done\n\n\n',
      'Done ',
      'Done \n',
      'Done\n  \n',
      'a\nb',
      'a\nb\n',
      '\n',
      '   ',
      'Done\t\n',
    ]
    for (const a of pieces) {
      for (const b of pieces) {
        expect(samePageText(a, b)).toBe(withTrailingBlankLine(a) === withTrailingBlankLine(b))
      }
    }
  })
})
