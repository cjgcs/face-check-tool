import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // 使用相对路径，确保 GitHub Pages 子路径、Go 本地服务、Android Capacitor 均可正常加载资源
  base: './',
  plugins: [react()],
  build: {
    // 兼容 Windows 7 上的旧版 Chrome 80+ / Edge 109 以及 Android 10 WebView
    target: ['es2019', 'chrome74', 'safari13'],
    outDir: 'dist',
    assetsInlineLimit: 4096,
    rollupOptions: {
      output: {
        manualChunks: {
          excel: ['xlsx', 'exceljs'],
          word: ['docx'],
          vendor: ['react', 'react-dom', 'lucide-react'],
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
