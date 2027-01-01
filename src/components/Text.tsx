import { Children } from 'react';
import { StyleSheet, Text as NativeText, type TextProps } from 'react-native';
import { font, hasKorean, koreanFont } from '../theme';

// 영어만 있으면 Helvetica Neue, 한글이 있으면 프리텐다드로 그리고 그 안의 영어 단어만 Helvetica Neue로 바꾼다
export function Text({ style, children, ...props }: TextProps) {
  const parts = Children.toArray(children);
  const korean = parts.some((part) => typeof part === 'string' && hasKorean(part));
  const weight = StyleSheet.flatten(style)?.fontWeight;

  return (
    <NativeText {...props} style={[{ fontFamily: korean ? koreanFont(weight) : font }, style]}>
      {parts.map((part) =>
        korean && typeof part === 'string'
          ? part.split(/([A-Za-z]+)/).map((text, index) =>
              index % 2 ? (
                <NativeText key={index} style={{ fontFamily: font }}>
                  {text}
                </NativeText>
              ) : (
                text
              ),
            )
          : part,
      )}
    </NativeText>
  );
}
