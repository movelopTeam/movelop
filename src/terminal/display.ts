import './ready'; // xterm보다 먼저

import { type IBufferCell, Terminal } from '@xterm/headless';
import { colors } from '../theme';

const HISTORY = 500;

export type Span = {
  text: string;
  color?: string;
  back?: string;
  bold?: boolean;
  underline?: boolean;
  cursor?: boolean;
};
export type Line = { id: string; spans: Span[] };

// 흰 바탕에서 읽히는 16색. 앞 8개는 기본, 뒤 8개는 밝은 색
const basic = [
  colors.text, colors.danger, colors.added, colors.codeName,
  colors.navy, '#8B2A8F', colors.codeType, colors.sub,
  colors.sub, colors.danger, colors.added, colors.codeName,
  colors.navy, '#8B2A8F', colors.codeType, colors.text,
];

const hex = (value: number) => `#${value.toString(16).padStart(6, '0')}`;

function palette(index: number) {
  if (index < 16) return basic[index];
  if (index >= 232) {
    const gray = 8 + (index - 232) * 10;
    return hex(gray * 0x010101);
  }
  const step = (value: number) => (value ? 55 + value * 40 : 0);
  const at = index - 16;
  return hex(
    step(Math.floor(at / 36)) * 65536 + step(Math.floor(at / 6) % 6) * 256 + step(at % 6),
  );
}

// 터미널 출력을 해석해 화면에 그릴 줄로 바꾼다
export class Display {
  private term: Terminal;
  private lines: Line[] = [];
  private base = 0;
  private all = true; // 다음에 모든 줄을 다시 읽는다
  private muted = false;

  constructor(rows: number, cols: number, onChange: () => void, onReply: (text: string) => void) {
    this.term = new Terminal({ rows, cols, scrollback: HISTORY, allowProposedApi: true });
    this.term.onWriteParsed(onChange);
    // 프로그램이 터미널에 묻는 것(커서 위치 등)에 대한 답
    this.term.onData((text) => {
      if (!this.muted) onReply(text);
    });
    this.term.buffer.onBufferChange(() => {
      this.all = true;
    });
  }

  write(data: Uint8Array) {
    this.term.write(data);
  }

  // 지난 출력을 처음부터 다시 그린다. 그 안의 질문에는 이미 답했으니 다시 답하지 않는다
  replay(data: Uint8Array) {
    this.muted = true;
    this.term.reset();
    this.all = true;
    this.term.write(data, () => {
      this.muted = false;
    });
  }

  resize(rows: number, cols: number) {
    this.term.resize(cols, rows);
    this.all = true;
  }

  get arrowPrefix() {
    return this.term.modes.applicationCursorKeysMode ? '\x1bO' : '\x1b[';
  }

  paste(text: string) {
    const body = text.replace(/\r?\n/g, '\r');
    return this.term.modes.bracketedPasteMode ? `\x1b[200~${body}\x1b[201~` : body;
  }

  // 지나간 줄은 바뀌지 않아서 마지막으로 읽은 곳부터만 다시 읽는다
  read(): Line[] {
    const buffer = this.term.buffer.active;
    const full = this.all || buffer.baseY < this.base || buffer.baseY >= HISTORY;
    const from = full ? 0 : this.base;
    const cursor = buffer.baseY + buffer.cursorY;
    const next = this.lines.slice(0, from);
    // 글이 없는 아래쪽 빈 줄은 그리지 않는다
    let end = buffer.length;
    while (end > cursor + 1 && !buffer.getLine(end - 1)?.translateToString(true)) end--;
    const cell = buffer.getNullCell();
    for (let y = from; y < end; y++) {
      const spans = this.spans(y, y === cursor ? buffer.cursorX : -1, cell);
      const id = JSON.stringify(spans);
      const before = this.lines[y];
      next.push(before?.id === id ? before : { id, spans });
    }
    this.lines = next;
    this.base = buffer.baseY;
    this.all = false;
    return next;
  }

  private spans(y: number, cursor: number, cell: IBufferCell) {
    const line = this.term.buffer.active.getLine(y);
    const spans: Span[] = [];
    if (!line) return spans;
    for (let x = 0; x < Math.min(line.length, this.term.cols); x++) {
      line.getCell(x, cell);
      if (cell.getWidth() === 0) continue; // 두 칸짜리 글자의 뒤쪽
      const color = cell.isFgRGB()
        ? hex(cell.getFgColor())
        : cell.isFgPalette()
          ? palette(cell.getFgColor())
          : undefined;
      const back = cell.isBgRGB()
        ? hex(cell.getBgColor())
        : cell.isBgPalette()
          ? palette(cell.getBgColor())
          : undefined;
      const inverse = !!cell.isInverse();
      const text = cell.isInvisible() ? ' ' : cell.getChars() || ' ';
      const span: Span = {
        text,
        color: inverse ? (back ?? '#FFFFFF') : (color ?? (back && readable(back))),
        back: inverse ? (color ?? colors.text) : back,
        bold: !!cell.isBold() || undefined,
        underline: !!cell.isUnderline() || undefined,
        cursor: x === cursor || undefined,
      };
      const last = spans[spans.length - 1];
      if (last && same(last, span)) last.text += text;
      else spans.push(span);
    }
    const last = spans[spans.length - 1];
    if (last && !last.back && !last.cursor && !last.underline) {
      last.text = last.text.trimEnd();
      if (!last.text) spans.pop();
    }
    return spans;
  }
}

const same = (a: Span, b: Span) =>
  a.color === b.color &&
  a.back === b.back &&
  a.bold === b.bold &&
  a.underline === b.underline &&
  a.cursor === b.cursor;

// 바탕색만 정해진 칸의 글자색
function readable(back: string) {
  const value = parseInt(back.slice(1), 16);
  const light = ((value >> 16) * 3 + ((value >> 8) & 255) * 6 + (value & 255)) / 10;
  return light > 140 ? colors.text : '#FFFFFF';
}
