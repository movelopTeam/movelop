import { Text } from 'react-native';
import { hasKorean, koreanFont } from '../theme';

const ADVANCE = 0.8643; // 프리텐다드 한글의 너비. 모든 글자와 굵기가 같다

// size는 한글의 크기
type Props = { text: string; size: number; bold?: boolean; cell?: number };

// 코드와 터미널 글. 영어는 바깥 Text의 글꼴 그대로 두고 한글만 프리텐다드로 그린다.
// cell은 한글 한 글자가 차지할 너비다. 고르기와 커서 위치가 이 너비로 계산되어서 간격으로 맞춘다
export function KoreanRuns({ text, size, bold, cell }: Props) {
  if (!hasKorean(text)) return text;
  return text.split(/([\u1100-\u11FF\u3130-\u318F\uAC00-\uD7A3]+)/).map((part, index) =>
    index % 2 ? (
      <Text
        key={index}
        style={{
          fontFamily: koreanFont(bold ? '700' : undefined),
          fontSize: size,
          letterSpacing: cell ? cell - size * ADVANCE : 0,
        }}
      >
        {part}
      </Text>
    ) : (
      part
    ),
  );
}
