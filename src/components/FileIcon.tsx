import { memo } from 'react';
import { SvgXml } from 'react-native-svg';
import icons from '../../assets/file-icons.json';

const names: Record<string, string> = icons.names;
const extensions: Record<string, string> = icons.extensions;
const svg: Record<string, string> = icons.svg;

// "a.test.ts"는 test.ts, ts 순서로 찾는다
function iconOf(name: string) {
  const file = name.toLowerCase();
  if (Object.hasOwn(names, file)) return names[file];
  for (let dot = file.indexOf('.'); dot >= 0; dot = file.indexOf('.', dot + 1)) {
    const extension = file.slice(dot + 1);
    if (Object.hasOwn(extensions, extension)) return extensions[extension];
  }
  return icons.fallback;
}

export const FileIcon = memo(function FileIcon({ name }: { name: string }) {
  return <SvgXml xml={svg[iconOf(name)]} width={20} height={20} />;
});
