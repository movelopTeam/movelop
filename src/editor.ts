// 코드 수정의 글자 처리. 화면과 떼어 놓은 순수 함수들이다
export type Cursor = { line: number; col: number };
type Patch = {
  at: number;
  removed: string[];
  added: string[];
  before: Cursor;
  after: Cursor;
  time: number;
};
export type Doc = {
  lines: string[];
  from: Cursor; // 선택한 범위. 선택이 없으면 from과 to가 같다
  to: Cursor;
  undo: Patch[];
  redo: Patch[];
};
// 입력창이 맡은 줄의 범위
export type Span = { start: number; count: number };

const MAX_UNDO = 500;
const TYPING = 800; // 이 시간 안에 이어 친 글자는 실행 취소 한 번에 묶는다
const SHORT = 20; // 이보다 짧게 들어온 글자는 붙여넣기가 아니라 친 것으로 본다

const TOP = { line: 0, col: 0 };

export const openDoc = (text: string): Doc => ({
  lines: text.split('\n'),
  from: TOP,
  to: TOP,
  undo: [],
  redo: [],
});

// CRLF 파일의 줄 끝 \r은 화면에서만 감추고 그대로 보존한다
export const bodyOf = (line: string) => (line.endsWith('\r') ? line.slice(0, -1) : line);
const endOf = (line: string) => (line.endsWith('\r') ? '\r' : '');

export const textOf = (doc: Doc, { start, count }: Span) =>
  doc.lines
    .slice(start, start + count)
    .map(bodyOf)
    .join('\n');

export function offsetOf(doc: Doc, start: number, { line, col }: Cursor) {
  let offset = 0;
  for (let i = start; i < line; i++) offset += bodyOf(doc.lines[i]).length + 1;
  return offset + col;
}

export function cursorAt(doc: Doc, { start, count }: Span, offset: number): Cursor {
  let rest = Math.max(offset, 0);
  for (let line = start; line < start + count; line++) {
    const length = bodyOf(doc.lines[line]).length;
    if (rest <= length) return { line, col: rest };
    rest -= length + 1;
  }
  const line = start + count - 1;
  return { line, col: bodyOf(doc.lines[line]).length };
}

const splice = (lines: string[], at: number, count: number, added: string[]) => [
  ...lines.slice(0, at),
  ...added,
  ...lines.slice(at + count),
];

const same = (a: Cursor, b: Cursor) => a.line === b.line && a.col === b.col;

// at부터 count줄을 bodies로 바꾼다. bodies에는 \r이 없고, 줄 끝은 원래 파일을 따른다
function edit(doc: Doc, at: number, count: number, bodies: string[], after: Cursor, typing: boolean) {
  const old = doc.lines.slice(at, at + count);
  let head = 0;
  while (head < old.length && head < bodies.length && bodyOf(old[head]) === bodies[head]) head++;
  let tail = 0;
  const most = Math.min(old.length, bodies.length) - head;
  while (tail < most && bodyOf(old[old.length - 1 - tail]) === bodies[bodies.length - 1 - tail]) tail++;
  // 줄이 통째로 생기거나 없어지면 옆줄의 줄 끝도 바뀔 수 있어서 같이 다룬다
  if (old.length - head - tail === 0 || bodies.length - head - tail === 0) {
    if (head > 0) head--;
    else if (tail > 0) tail--;
  }
  const first = at + head;
  const removed = old.slice(head, old.length - tail);
  const kept = bodies.slice(head, bodies.length - tail);
  const inner = endOf(removed[0]) || (first > 0 ? endOf(doc.lines[first - 1]) : '');
  const last = endOf(removed[removed.length - 1]);
  const added = kept.map((body, index) => body + (index === kept.length - 1 ? last : inner));

  const time = Date.now();
  const previous = doc.undo[doc.undo.length - 1];
  const joins =
    typing &&
    previous !== undefined &&
    previous.at === first &&
    previous.added.length === 1 &&
    removed.length === 1 &&
    added.length === 1 &&
    same(previous.after, doc.to) &&
    time - previous.time < TYPING;
  const patch: Patch = joins
    ? { ...previous, added, after, time }
    : { at: first, removed, added, before: doc.to, after, time: typing ? time : 0 };
  return {
    lines: splice(doc.lines, first, removed.length, added),
    from: after,
    to: after,
    undo: [...(joins ? doc.undo.slice(0, -1) : doc.undo.slice(-MAX_UNDO + 1)), patch],
    redo: [],
  };
}

// 실행 취소가 입력창 범위 밖을 바꿨는지 알 수 있게 바뀐 줄도 돌려준다
export function undo(doc: Doc): [Doc, Span | null] {
  const patch = doc.undo[doc.undo.length - 1];
  if (!patch) return [doc, null];
  const next = {
    lines: splice(doc.lines, patch.at, patch.added.length, patch.removed),
    from: patch.before,
    to: patch.before,
    undo: doc.undo.slice(0, -1),
    redo: [...doc.redo, { ...patch, time: 0 }],
  };
  return [next, { start: patch.at, count: patch.added.length }];
}

export function redo(doc: Doc): [Doc, Span | null] {
  const patch = doc.redo[doc.redo.length - 1];
  if (!patch) return [doc, null];
  const next = {
    lines: splice(doc.lines, patch.at, patch.removed.length, patch.added),
    from: patch.after,
    to: patch.after,
    undo: [...doc.undo, patch],
    redo: doc.redo.slice(0, -1),
  };
  return [next, { start: patch.at, count: patch.removed.length }];
}

const indentOf = (text: string) => /^[ \t]*/.exec(text)![0];

// 선택한 부분을 text로 바꾼다
export function insert(doc: Doc, text: string, typing = false): Doc {
  const { from, to } = doc;
  const parts = text.replace(/\r\n?/g, '\n').split('\n');
  const last = parts.length - 1;
  const col = (last === 0 ? from.col : 0) + parts[last].length;
  parts[0] = bodyOf(doc.lines[from.line]).slice(0, from.col) + parts[0];
  parts[last] += bodyOf(doc.lines[to.line]).slice(to.col);
  const after = { line: from.line + last, col };
  return edit(doc, from.line, to.line - from.line + 1, parts, after, typing && last === 0);
}

// 휴대폰 키보드가 코드를 망가뜨리는 자동 변환(둥근 따옴표, 긴 줄표)을 되돌린다
const plainTyping = (text: string) =>
  text.length > SHORT
    ? text
    : text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/—/g, '--');

// 입력창의 글자가 text로 바뀌었을 때. 입력창 전체를 견줘 바뀐 부분만 반영한다.
// 둘째 값은 입력창에 있는 글자와 결과가 달라서 입력창을 고쳐 써야 하는지다
export function change(doc: Doc, span: Span, text: string): [Doc, boolean] {
  const old = textOf(doc, span);
  if (text === old) return [doc, false];
  const caret = offsetOf(doc, span.start, doc.to);

  const shortest = Math.min(old.length, text.length);
  const maxEnd = Math.max(Math.min(shortest, old.length - caret), 0);
  let end = 0;
  while (end < maxEnd && old[old.length - 1 - end] === text[text.length - 1 - end]) end++;
  let start = 0;
  while (start < shortest - end && old[start] === text[start]) start++;

  const removed = old.slice(start, old.length - end);
  const typed = text.slice(start, text.length - end);
  let added = plainTyping(typed);
  // 두 번 띄우면 마침표로 바뀌는 기능
  if (removed === ' ' && typed === '. ' && same(doc.from, doc.to)) added = '  ';
  else if (typed === '\n') added += indentOf(old.slice(old.lastIndexOf('\n', start - 1) + 1, start));

  const next = old.slice(0, start) + added + old.slice(old.length - end);
  const before = next.slice(0, start + added.length);
  const line = span.start + before.split('\n').length - 1;
  const after = { line, col: before.length - before.lastIndexOf('\n') - 1 };
  return [edit(doc, span.start, span.count, next.split('\n'), after, true), added !== typed];
}

// 줄을 바꿀 때 넣은 들여쓰기. 입력창에 반영되기 전에 다음 글자가 들어오면 빠져 있어서 다시 넣는다
export type Indent = { at: number; text: string };

export const indentAdded = (doc: Doc, span: Span, raw: string): Indent | null => {
  const text = textOf(doc, span);
  const length = text.length - raw.length;
  const at = offsetOf(doc, span.start, doc.to) - length;
  const added = text.slice(at, at + length);
  return length > 0 && text[at - 1] === '\n' && /^[ \t]+$/.test(added) ? { at, text: added } : null;
};

export const withIndents = (raw: string, indents: Indent[]) =>
  indents.reduce(
    (text, { at, text: indent }) =>
      text[at - 1] === '\n' && !text.startsWith(indent, at)
        ? text.slice(0, at) + indent + text.slice(at)
        : text,
    raw,
  );

// 탭을 쓰는 파일이면 탭, 아니면 처음 나오는 들여쓰기 칸 수를 따른다
export function indentUnit(lines: string[]) {
  for (const line of lines) {
    const indent = indentOf(line);
    if (indent.startsWith('\t')) return '\t';
    if (indent.length === 2 || indent.length === 4) return indent;
  }
  return '  ';
}

// 선택한 줄을 모두 한 단계 들이거나(1) 내어쓴다(-1)
export function shift(doc: Doc, unit: string, direction: -1 | 1): Doc {
  const { from, to } = doc;
  const moved = (body: string) => {
    if (direction > 0) return unit + body;
    if (body.startsWith('\t')) return body.slice(1);
    const spaces = /^ */.exec(body)![0].length;
    return body.slice(Math.min(spaces, unit === '\t' ? 4 : unit.length));
  };
  const old = doc.lines.slice(from.line, to.line + 1).map(bodyOf);
  const bodies = old.map(moved);
  if (bodies.every((body, index) => body === old[index])) return doc;
  const place = ({ line, col }: Cursor) => {
    const index = line - from.line;
    return { line, col: Math.max(col + bodies[index].length - old[index].length, 0) };
  };
  const next = edit(doc, from.line, old.length, bodies, place(to), false);
  return { ...next, from: place(from) };
}

export function move(doc: Doc, direction: -1 | 1): Doc {
  const to = (cursor: Cursor) => ({ ...doc, from: cursor, to: cursor });
  if (!same(doc.from, doc.to)) return to(direction < 0 ? doc.from : doc.to);

  const { line, col } = doc.to;
  const body = bodyOf(doc.lines[line]);
  if (direction < 0) {
    if (col > 0) return to({ line, col: col - (/[\uDC00-\uDFFF]/.test(body[col - 1]) ? 2 : 1) });
    return line > 0 ? to({ line: line - 1, col: bodyOf(doc.lines[line - 1]).length }) : doc;
  }
  if (col < body.length) {
    return to({ line, col: col + (/[\uD800-\uDBFF]/.test(body[col]) ? 2 : 1) });
  }
  return line < doc.lines.length - 1 ? to({ line: line + 1, col: 0 }) : doc;
}
