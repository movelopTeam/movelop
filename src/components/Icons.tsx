import Svg, { Circle, Path, Rect } from 'react-native-svg';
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

export function MoreIcon() {
  return (
    <Svg width={20} height={20} fill={colors.sub}>
      <Circle cx={4} cy={10} r={1.7} />
      <Circle cx={10} cy={10} r={1.7} />
      <Circle cx={16} cy={10} r={1.7} />
    </Svg>
  );
}

export function BackIcon() {
  return (
    <Svg width={20} height={20} fill="none">
      <Path
        d="M12.5 4.5L7 10l5.5 5.5"
        stroke={colors.sub}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function TreeChevronIcon({ open }: { open: boolean }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 20 20" fill="none">
      <Path
        d={open ? 'M4.5 7.5L10 13l5.5-5.5' : 'M7.5 4.5L13 10l-5.5 5.5'}
        stroke={colors.sub}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function FolderIcon() {
  return (
    <Svg width={20} height={20} fill={colors.folder}>
      <Path d="M2.5 6A1.8 1.8 0 0 1 4.3 4.2h3.2l1.9 2h6.3A1.8 1.8 0 0 1 17.5 8v6a1.8 1.8 0 0 1-1.8 1.8H4.3A1.8 1.8 0 0 1 2.5 14V6z" />
    </Svg>
  );
}

const lineIcon = (...paths: string[]) =>
  function LineIcon({ color = colors.text }: { color?: string }) {
    return (
      <Svg width={20} height={20} fill="none">
        {paths.map((path) => (
          <Path
            key={path}
            d={path}
            stroke={color}
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </Svg>
    );
  };

export const EditIcon = lineIcon(
  'M4 16L4.8 12.6L13 4.4L15.6 7L7.4 15.2L4 16Z',
  'M11.4 6L14 8.6',
);
export const CopyIcon = lineIcon(
  'M9.5 7.5H14.5A2 2 0 0 1 16.5 9.5V14.5A2 2 0 0 1 14.5 16.5H9.5A2 2 0 0 1 7.5 14.5V9.5A2 2 0 0 1 9.5 7.5Z',
  'M12.5 4.8A1.8 1.8 0 0 0 11 3.5H5.3A1.8 1.8 0 0 0 3.5 5.3V11A1.8 1.8 0 0 0 4.8 12.5',
);
export const AiIcon = lineIcon(
  'M9 3.5L10.5 7.5L14.5 9L10.5 10.5L9 14.5L7.5 10.5L3.5 9L7.5 7.5L9 3.5Z',
  'M15 13V16.6M13.2 14.8H16.8',
);
export const SendIcon = lineIcon('M10 16V4M14.5 8.5L10 4L5.5 8.5');
export const StopIcon = () => (
  <Svg width={20} height={20} viewBox="0 0 20 20">
    <Rect x={4.5} y={4.5} width={11} height={11} rx={2.5} fill="#FFFFFF" />
  </Svg>
);
export const CloseIcon = lineIcon('M5 5L15 15M15 5L5 15');
export const CheckIcon = lineIcon('M4 10.5L8.2 14.5L16 5.5');
export const NewFileIcon = lineIcon('M10 4V16M4 10H16');
export const CutIcon = lineIcon(
  'M7.7 14.5A2.2 2.2 0 1 1 3.3 14.5A2.2 2.2 0 1 1 7.7 14.5Z',
  'M16.7 14.5A2.2 2.2 0 1 1 12.3 14.5A2.2 2.2 0 1 1 16.7 14.5Z',
  'M6.8 12.7L14 3.5M13.2 12.7L6 3.5',
);
export const PasteIcon = lineIcon(
  'M7 4.5H5.8A1.8 1.8 0 0 0 4 6.3V15.2A1.8 1.8 0 0 0 5.8 17H14.2A1.8 1.8 0 0 0 16 15.2V6.3A1.8 1.8 0 0 0 14.2 4.5H13',
  'M8.2 3H11.8A1.2 1.2 0 0 1 13 4.2V5A1.2 1.2 0 0 1 11.8 6.2H8.2A1.2 1.2 0 0 1 7 5V4.2A1.2 1.2 0 0 1 8.2 3Z',
  'M10 9V14M12.1 12L10 14L7.9 12',
);
export const UndoIcon = lineIcon(
  'M7.5 4.5L4 8L7.5 11.5',
  'M4 8H11.5A4 4 0 0 1 11.5 16H8',
);
export const RedoIcon = lineIcon(
  'M12.5 4.5L16 8L12.5 11.5',
  'M16 8H8.5A4 4 0 0 0 8.5 16H12',
);
export const IndentIcon = lineIcon(
  'M3.5 4.5H16.5M9.5 8.2H16.5M9.5 11.8H16.5M3.5 15.5H16.5M3.5 7.8L6 10L3.5 12.2',
);
export const OutdentIcon = lineIcon(
  'M3.5 4.5H16.5M9.5 8.2H16.5M9.5 11.8H16.5M3.5 15.5H16.5M6 7.8L3.5 10L6 12.2',
);
export const LeftIcon = lineIcon(
  'M16 10H4M8.5 14.5L4 10L8.5 5.5',
);
export const RightIcon = lineIcon(
  'M4 10H16M11.5 14.5L16 10L11.5 5.5',
);
export const KeyboardHideIcon = lineIcon(
  'M4.5 3H15.5A2 2 0 0 1 17.5 5V10A2 2 0 0 1 15.5 12H4.5A2 2 0 0 1 2.5 10V5A2 2 0 0 1 4.5 3Z',
  'M5.5 6H5.51M8.5 6H8.51M11.5 6H11.51M14.5 6H14.51M7 9.2H13M7.8 15L10 17L12.2 15',
);

export function PlayIcon() {
  return (
    <Svg width={28} height={28} viewBox="0 0 20 20">
      <Path
        d="M6.5 4.2v11.6a.7.7 0 0 0 1.07.6l9.1-5.8a.7.7 0 0 0 0-1.2l-9.1-5.8a.7.7 0 0 0-1.07.6z"
        fill="#FFFFFF"
      />
    </Svg>
  );
}

export function PauseIcon() {
  return (
    <Svg width={28} height={28} viewBox="0 0 20 20">
      <Path
        d="M6 4h1.6a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM12.4 4H14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-1.6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z"
        fill="#FFFFFF"
      />
    </Svg>
  );
}
