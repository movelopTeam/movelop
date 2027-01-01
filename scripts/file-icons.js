// Material Icon Theme(MIT)의 파일 아이콘을 앱에서 쓰는 JSON으로 묶는다. 실행: npm run icons
const fs = require('fs');
const path = require('path');

const root = path.dirname(require.resolve('material-icon-theme/package.json'));
const theme = require(path.join(root, 'dist/material-icons.json'));
const lower = (map) =>
  Object.fromEntries(Object.entries(map).map(([key, icon]) => [key.toLowerCase(), icon]));

const names = lower(theme.fileNames);
const extensions = lower(theme.fileExtensions);
const svg = {};
for (const icon of new Set([theme.file, ...Object.values(names), ...Object.values(extensions)])) {
  svg[icon] = fs.readFileSync(path.join(root, 'dist', theme.iconDefinitions[icon].iconPath), 'utf8');
}

const license = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8');
const output = path.join(__dirname, '../assets/file-icons.json');
fs.writeFileSync(output, JSON.stringify({ license, fallback: theme.file, names, extensions, svg }));
console.log(`아이콘 ${Object.keys(svg).length}개`);
