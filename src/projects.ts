import AsyncStorage from '@react-native-async-storage/async-storage';

export type Project = {
  id: string;
  name: string;
  updatedAt: number;
  pinned: boolean;
};

export type Sort = 'recent' | 'name';

const KEY = 'projects';
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

// 서버 연결 전까지 쓰는 초기 목록
function seed(): Project[] {
  const now = Date.now();
  return [
    { id: '1', name: 'movelop-app', updatedAt: now - 12 * MINUTE, pinned: true },
    { id: '2', name: 'relay-server', updatedAt: now - 95 * MINUTE, pinned: false },
    { id: '3', name: 'portfolio', updatedAt: now - 1 * DAY, pinned: false },
    { id: '4', name: 'weather-widget', updatedAt: now - 2 * DAY - 220 * MINUTE, pinned: false },
    { id: '5', name: 'design-tokens', updatedAt: now - 4 * DAY - 140 * MINUTE, pinned: false },
    { id: '6', name: 'lunch-bot', updatedAt: now - 11 * DAY, pinned: false },
  ];
}

export async function loadProjects(): Promise<Project[]> {
  try {
    const saved = await AsyncStorage.getItem(KEY);
    return saved ? JSON.parse(saved) : seed();
  } catch {
    return seed();
  }
}

export function saveProjects(projects: Project[]) {
  return AsyncStorage.setItem(KEY, JSON.stringify(projects));
}

function daysAgo(time: number) {
  const today = new Date().setHours(0, 0, 0, 0);
  const day = new Date(time).setHours(0, 0, 0, 0);
  return Math.round((today - day) / DAY);
}

export function formatTime(time: number) {
  const date = new Date(time);
  const hour = date.getHours();
  const minute = String(date.getMinutes()).padStart(2, '0');
  const clock = `${hour < 12 ? '오전' : '오후'} ${hour % 12 || 12}:${minute}`;

  const days = daysAgo(time);
  if (days <= 0) return `오늘 ${clock}`;
  if (days === 1) return `어제 ${clock}`;

  const year = date.getFullYear();
  const prefix = year === new Date().getFullYear() ? '' : `${year}년 `;
  return `${prefix}${date.getMonth() + 1}월 ${date.getDate()}일 ${clock}`;
}

export function groupProjects(projects: Project[], query: string, sort: Sort) {
  const keyword = query.trim().toLowerCase();
  const list = projects
    .filter((p) => p.name.toLowerCase().includes(keyword))
    .sort((a, b) =>
      sort === 'name' ? a.name.localeCompare(b.name) : b.updatedAt - a.updatedAt,
    );

  const rest = list.filter((p) => !p.pinned);
  const sections = [{ title: '고정됨', data: list.filter((p) => p.pinned) }];

  if (sort === 'name') {
    sections.push({ title: '전체', data: rest });
  } else {
    sections.push(
      { title: '오늘', data: rest.filter((p) => daysAgo(p.updatedAt) <= 0) },
      {
        title: '지난 7일',
        data: rest.filter((p) => daysAgo(p.updatedAt) > 0 && daysAgo(p.updatedAt) <= 7),
      },
      { title: '이전', data: rest.filter((p) => daysAgo(p.updatedAt) > 7) },
    );
  }

  return sections.filter((s) => s.data.length > 0);
}
