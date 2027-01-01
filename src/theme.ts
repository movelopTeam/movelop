import { Platform } from 'react-native';

export const colors = {
  text: '#111111',
  sub: '#666B78',
  placeholder: '#737885',
  line: '#E9EBF0',
  field: '#F5F6F9',
  navy: '#102B8F',
  danger: '#C62F2F',
  added: '#1B7F4B',
  folder: '#8FA0D8',
  guide: '#D5D9E3',
  codeName: '#8A5A00',
  codeType: '#0B7285',
  codeLine: '#ECEEF3',
  lineNumber: '#9AA0AE',
  lineNumberField: '#F4F5F7',
  gradient: ['#000C40', '#001EA6'] as const,
};

// 영어는 Helvetica Neue, 한국어는 프리텐다드. 한글이 섞인 글은 components/Text가 나눠서 그린다
export const font = Platform.select({ ios: 'Helvetica Neue' });
export const codeFont = Platform.select({ ios: 'Menlo', default: 'monospace' });

const korean: Record<string, string> = {
  '500': 'Pretendard-Medium',
  '600': 'Pretendard-SemiBold',
  '700': 'Pretendard-Bold',
};
export const koreanFont = (weight?: string | number) =>
  korean[String(weight)] ?? 'Pretendard-Regular';

export const hasKorean = (text: string) => /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7A3]/.test(text);

// 입력창은 글자를 나눠 그릴 수 없어서 비었거나(안내 문구) 한글이 있으면 프리텐다드를 쓴다
export const inputFont = (value: string) => (!value || hasKorean(value) ? koreanFont() : font);

export const gutter = 31;
