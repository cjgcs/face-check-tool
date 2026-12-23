import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.cjgcs.facechecktool',
  appName: '刷脸数据核查',
  webDir: 'dist',
  android: {
    minWebViewVersion: 74,
    allowMixedContent: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
