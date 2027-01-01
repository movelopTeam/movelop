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
  addedField: '#E6F4EB',
  removedField: '#FBE9E9',
  changedField: '#E3E9FA',
  activeLine: '#DDE4F8',
  lineNumber: '#9AA0AE',
  lineNumberField: 'rgba(8, 14, 45, 0.045)',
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

// 코드 입력 줄의 색. 기본 키보드의 색은 읽을 수 없어서 기기별 기본 테마에 가깝게 맞춘다
export const keyboardColors = Platform.select({
  android: {
    light: { field: '#ECEDF1', key: '#FFFFFF', text: '#111111', line: '#D5D8DF' },
    dark: { field: '#17181B', key: '#303136', text: '#FFFFFF', line: '#35363B' },
  },
  default: {
    light: { field: '#E2E3E8', key: '#FFFFFF', text: '#111111', line: '#CDD0D7' },
    dark: { field: '#373737', key: '#535353', text: '#FFFFFF', line: '#4A4A4A' },
  },
});

export const gutter = 31;
