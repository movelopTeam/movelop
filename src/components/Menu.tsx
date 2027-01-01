import { useEffect } from 'react';
import { BackHandler, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { colors, gutter } from '../theme';
import { Text } from './Text';
import { CheckIcon } from './Icons';

const ITEM_HEIGHT = 44;

export type MenuItem = {
  label: string;
  color?: string;
  selected?: boolean;
  onPress: () => void;
};

type Props = {
  y: number;
  offset: number;
  width: number;
  items: MenuItem[];
  onClose: () => void;
};

// y는 누른 버튼의 화면 위치. 아래에 자리가 없으면 버튼 위로 펼친다
export function Menu({ y, offset, width, items, onClose }: Props) {
  const window = useWindowDimensions();
  const height = items.length * ITEM_HEIGHT + 14;
  const below = y + offset;
  const top = below + height > window.height - 40 ? y - height + 3 : below;

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => back.remove();
  }, [onClose]);

  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable
        style={StyleSheet.absoluteFill}
        accessibilityLabel="메뉴 닫기"
        onPress={onClose}
      />
      <View style={[styles.menu, { top, width, height }]}>
        {items.map((item) => (
          <Pressable
            key={item.label}
            accessibilityRole="button"
            accessibilityState={{ selected: item.selected }}
            style={styles.item}
            onPress={() => {
              onClose();
              item.onPress();
            }}
          >
            <Text style={[styles.label, item.color ? { color: item.color } : null]}>
              {item.label}
            </Text>
            {item.selected && <CheckIcon />}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  menu: {
    position: 'absolute',
    right: gutter,
    padding: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#FFFFFF',
    boxShadow: '0px 8px 28px rgba(10, 20, 60, 0.14)',
  },
  item: {
    height: ITEM_HEIGHT,
    paddingLeft: 12,
    paddingRight: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: { fontSize: 15, fontWeight: '500', color: colors.text },
});
