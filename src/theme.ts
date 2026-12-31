import { Platform } from 'react-native';

export const colors = {
  text: '#111111',
  sub: '#666B78',
  placeholder: '#737885',
  line: '#E9EBF0',
  field: '#F5F6F9',
  navy: '#102B8F',
  danger: '#C62F2F',
  gradient: ['#000C40', '#001EA6'] as const,
};

export const font = Platform.select({ ios: 'Helvetica Neue' });

export const gutter = 31;
