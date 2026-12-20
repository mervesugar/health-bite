// mobile/src/components/Mark.tsx
import React from 'react';
import { Image } from 'react-native';
import { useTheme } from '../theme/Theme';

export function Mark({ size = 40 }: { size?: number }) {
  const { dark } = useTheme();
  return (
    <Image
      accessible={false}
      style={{ width: size, height: size }}
      resizeMode="contain"
      source={dark ? require('../../assets/health-bite-dark.png') : require('../../assets/health-bite.png')}
    />
  );
}
