import Svg, { Circle, Path } from 'react-native-svg';
import { colors } from '../theme';

export function PlusIcon() {
  return (
    <Svg width={20} height={20} fill="none">
      <Path d="M10 4v12M4 10h12" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" />
    </Svg>
  );
}

export function SearchIcon() {
  return (
    <Svg width={20} height={20} fill="none">
      <Circle cx={9} cy={9} r={5.2} stroke={colors.sub} strokeWidth={1.8} />
      <Path d="M13 13l3.6 3.6" stroke={colors.sub} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

export function ChevronDownIcon() {
  return (
    <Svg width={12} height={12} fill="none">
      <Path
        d="M2.5 4.5L6 8l3.5-3.5"
        stroke={colors.sub}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function MoreIcon() {
  return (
    <Svg width={20} height={20} fill={colors.sub}>
      <Circle cx={4} cy={10} r={1.7} />
      <Circle cx={10} cy={10} r={1.7} />
      <Circle cx={16} cy={10} r={1.7} />
    </Svg>
  );
}

export function CheckIcon() {
  return (
    <Svg width={16} height={16} fill="none">
      <Path
        d="M3 8.5L6.5 12L13 4.5"
        stroke={colors.navy}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
