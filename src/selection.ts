import { bodyOf, type Cursor } from './editor';

// 코드 보기에서 고른 범위. whole이면 줄 단위로 고른 것이다
export type Selection = { from: Cursor; to: Cursor; whole: boolean };

const WORDS = /[\w$\u0080-\uffff]+|[^\s\w$\u0080-\uffff]+/g;

const wholeLines = (lines: string[], from: number, to: number): Selection => ({
  from: { line: from, col: 0 },
  to: { line: to, col: bodyOf(lines[to]).length },
  whole: true,
});

// 길게 누른 글자가 든 단어를 고른다. col이 null이거나 빈 곳이면 줄 전체를 고른다
export function selectAt(lines: string[], line: number, col: number | null): Selection {
  if (col !== null) {
    for (const { 0: word, index } of bodyOf(lines[line]).matchAll(WORDS)) {
      if (col >= index && col < index + word.length) {
        return { from: { line, col: index }, to: { line, col: index + word.length }, whole: false };
      }
    }
  }
  return wholeLines(lines, line, line);
}

// 한쪽 손잡이를 at으로 옮긴다. 반대쪽 손잡이를 넘어가지는 않는다
export function extend(
  lines: string[],
  selection: Selection,
  end: 'from' | 'to',
  at: Cursor,
): Selection {
  const { from, to, whole } = selection;
  if (whole) {
    return end === 'from'
      ? wholeLines(lines, Math.min(at.line, to.line), to.line)
      : wholeLines(lines, from.line, Math.max(at.line, from.line));
  }
  const next = { ...selection, [end]: at };
  const ordered =
    next.from.line < next.to.line ||
    (next.from.line === next.to.line && next.from.col < next.to.col);
  return ordered ? next : selection;
}

export function selectedText(lines: string[], { from, to }: Selection) {
  const picked = lines.slice(from.line, to.line + 1).map(bodyOf);
  picked[picked.length - 1] = picked[picked.length - 1].slice(0, to.col);
  picked[0] = picked[0].slice(from.col);
  return picked.join('\n');
}
