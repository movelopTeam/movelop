import { useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';

// 안드로이드 뒤로 버튼. 나중에 열린 화면이 먼저 받는다
export function useBack(onBack: () => void) {
  const latest = useRef(onBack);
  latest.current = onBack;
  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      latest.current();
      return true;
    });
    return () => handler.remove();
  }, []);
}
