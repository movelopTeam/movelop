import AsyncStorage from '@react-native-async-storage/async-storage';
import type { User } from './github';

export type Project = {
  id: string;
  name: string;
  fullName: string;
  branch: string;
  updatedAt: number;
  canRename: boolean;
};

export type Sort = 'recent' | 'name';

export type Cache = { user: User; projects: Project[] };

const CACHE = 'cache-2'; // Project 모양이 바뀌면 숫자를 올린다
const PINS = 'pins';
const DAY = 24 * 60 * 60 * 1000;

async function read<T>(key: string): Promise<T | null> {
  try {
    const saved = await AsyncStorage.getItem(key);
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}

const write = (key: string, value: unknown) =>
  AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => {});

// 앱을 켜자마자 보여줄 마지막 목록
export const loadCache = () => read<Cache>(CACHE);
export const saveCache = (cache: Cache) => write(CACHE, cache);
export const clearCache = () => AsyncStorage.removeItem(CACHE).catch(() => {});

export const loadPins = async () => (await read<string[]>(PINS)) ?? [];
export const savePins = (ids: string[]) => write(PINS, ids);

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

export function groupProjects(
  projects: Project[],
  pins: string[],
  query: string,
  sort: Sort,
) {
  const keyword = query.trim().toLowerCase();
  const list = projects
    .filter((p) => p.name.toLowerCase().includes(keyword))
    .sort((a, b) =>
      sort === 'name' ? a.name.localeCompare(b.name) : b.updatedAt - a.updatedAt,
    );

  const rest = list.filter((p) => !pins.includes(p.id));
  const sections = [{ title: '고정됨', data: list.filter((p) => pins.includes(p.id)) }];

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
