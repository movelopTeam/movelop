import { common, createLowlight } from 'lowlight';
import { fileName } from './files';
import { colors } from './theme';

export type Token = { text: string; color: string; bold?: boolean };

// 탭 대신 그리는 글자 하나(폭이 넓은 빈칸). 입력창과 색 입힌 줄의 글자 위치를 똑같이 맞춘다
export const TAB = '\u2003';

const lowlight = createLowlight(common);
const LIMIT = 200_000; // 이보다 큰 파일은 색을 입히느라 화면이 멈추지 않게 한 가지 색으로 보여준다
const languages: Record<string, string> = { vue: 'xml', svelte: 'xml', jsonc: 'json', m: 'objectivec' };

type Style = Omit<Token, 'text'>;
type Node = {
  type: string;
  value?: string;
  properties?: { className?: unknown };
  children?: Node[];
};

const plain: Style = { color: colors.text };
const keyword: Style = { color: colors.navy, bold: true };
const string: Style = { color: colors.added };
const name: Style = { color: colors.codeName };
const type: Style = { color: colors.codeType };
const comment: Style = { color: colors.sub };

const styles: Record<string, Style> = {
  'hljs-keyword': keyword,
  'hljs-literal': keyword,
  'hljs-selector-tag': keyword,
  'hljs-name': keyword,
  'hljs-section': keyword,
  'hljs-string': string,
  'hljs-regexp': string,
  'hljs-addition': string,
  'hljs-title': name,
  'hljs-selector-class': name,
  'hljs-selector-id': name,
  'hljs-built_in': type,
  'hljs-type': type,
  'hljs-number': type,
  'hljs-comment': comment,
  'hljs-quote': comment,
  'hljs-meta': comment,
  'hljs-subst': plain,
  'hljs-deletion': { color: colors.danger },
};

function styleOf(node: Node, parent: Style) {
  const classes = node.properties?.className;
  if (!Array.isArray(classes)) return parent;
  if (classes.includes('class_')) return type;
  return styles[classes[0]] ?? parent;
}

function parse(path: string, code: string): Node | null {
  const file = fileName(path).toLowerCase();
  const extension = file.slice(file.lastIndexOf('.') + 1);
  const language = Object.hasOwn(languages, extension) ? languages[extension] : extension;
  if (code.length > LIMIT || !lowlight.registered(language)) return null;
  return lowlight.highlight(language, code) as Node;
}

// 돌려주는 줄은 source를 줄바꿈으로 나눈 것과 하나씩 짝이 맞는다
export function highlight(path: string, source: string): Token[][] {
  const code = source.replace(/\r/g, '').replaceAll('\t', TAB);
  const lines: Token[][] = [[]];

  const push = (text: string, style: Style) => {
    text.split('\n').forEach((part, index) => {
      if (index > 0) lines.push([]);
      if (part) lines[lines.length - 1].push({ text: part, ...style });
    });
  };
  const walk = (node: Node, style: Style) => {
    if (node.type !== 'text') {
      const next = styleOf(node, style);
      node.children?.forEach((child) => walk(child, next));
    } else if (style === plain) {
      // 괄호와 기호는 흐리게
      for (const part of (node.value ?? '').split(/([{}()[\];,:|=<>.!]+)/)) {
        push(part, /^[{}()[\];,:|=<>.!]/.test(part) ? comment : plain);
      }
    } else {
      push(node.value ?? '', style);
    }
  };

  const tree = parse(path, code);
  if (tree) walk(tree, plain);
  else push(code, plain);
  return lines;
}
