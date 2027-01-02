export type Mods = { ctrl: boolean; alt: boolean };

// 한글 자판 그대로 Ctrl을 눌러도 되게 두벌식 자리의 영어로 바꾼다
const hangul = 'ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔㅁㄴㅇㄹㅎㅗㅓㅏㅣㅋㅌㅊㅍㅠㅜㅡ';
const latin = 'qwertyuiopasdfghjklzxcvbnm';

export function withMods(key: string, { ctrl, alt }: Mods) {
  let text = key;
  if (ctrl || alt) {
    const at = hangul.indexOf(key);
    if (at >= 0) text = latin[at];
  }
  if (ctrl) {
    const code = text.toUpperCase().charCodeAt(0);
    if (text === ' ') text = '\0';
    else if (text.length === 1 && code >= 64 && code < 96) text = String.fromCharCode(code & 31);
  }
  return alt ? `\x1b${text}` : text;
}

// 아이폰이 바꿔 넣는 둥근 따옴표와 긴 줄표를 되돌린다
const plain = (text: string) =>
  text
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/—/g, '--')
    .replace(/…/g, '...')
    .replace(/\u00a0/g, ' ');

// 입력창이 before에서 after로 바뀐 만큼을 터미널에 칠 글자로 바꾼다.
// 한글은 글자가 합쳐지며 바뀌므로 바뀐 글자를 지우고 다시 친다
function typed(before: string, after: string) {
  const a = [...before];
  const b = [...after];
  let same = 0;
  while (same < a.length && same < b.length && a[same] === b[same]) same++;
  return { erase: a.length - same, text: b.slice(same).join('') };
}

const ZERO = ['\u200b', '\u200c', '\u2060', '\u2061'];
const MARK = 5;
const TURNS = ZERO.length ** MARK;

const mark = (turn: number) =>
  Array.from({ length: MARK }, (_, at) => ZERO[Math.floor(turn / ZERO.length ** at) % ZERO.length]).join('');

const turnOf = (text: string) =>
  [...text].reduce((sum, char, at) => sum + ZERO.indexOf(char) * ZERO.length ** at, 0);

// 키보드만 쓰고 보이지 않는 입력창의 글. 맨 앞에 보이지 않는 글자로 번호를 적고 비울 때마다 바꾼다.
// 빨리 치면 비우기 전의 입력창에서 온 글이 늦게 도착하는데, 번호로 어느 쪽인지 안다.
// 번호가 지워지면 빈 입력창에서 지우기를 누른 것이다
export class Field {
  private turn = 0;
  private sent = new Map([[0, '']]); // 번호마다 터미널에 이미 친 글
  private broken: { left: number; text: string } | null = null; // 번호가 일부 지워진 입력창
  value = mark(0);

  // 이미 비어 있으면 그대로 둔다. 바꾸는 순간에 친 글자는 아이폰이 알려 주지 않는다
  clear() {
    if (this.value === mark(this.turn) && !this.broken && !this.sent.get(this.turn)) return this.value;
    return this.renew();
  }

  private renew() {
    this.turn = (this.turn + 1) % TURNS;
    this.sent.set(this.turn, '');
    this.value = mark(this.turn);
    return this.value;
  }

  // late는 비우기 전의 글이라 입력창을 그대로 두어야 한다는 뜻
  change(value: string): { erase: number; text: string; late: boolean } {
    let left = 0;
    while (left < MARK && ZERO.includes(value[left])) left++;
    const next = plain(value.slice(left));

    if (left < MARK) {
      const before = this.broken ?? { left: MARK, text: this.sent.get(this.turn) ?? '' };
      const { erase, text } = typed(before.text, next);
      this.renew();
      this.broken = { left, text: next };
      return { erase: erase + Math.max(0, before.left - left), text, late: false };
    }

    this.broken = null;
    const turn = turnOf(value.slice(0, MARK));
    const result = typed(this.sent.get(turn) ?? '', next);
    this.sent.set(turn, next);
    const late = turn !== this.turn;
    if (!late) this.value = value;
    return { ...result, late };
  }
}
