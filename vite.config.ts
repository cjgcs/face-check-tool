import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // 使用相对路径，确保 GitHub Pages 子路径、Go 本地服务、Android Capacitor 均可正常加载资源
  base: './',
  plugins: [react()],
  build: {
    // 兼容 Windows 7 企业内网旧版浏览器（Chrome 64+、360/QQ 双核浏览器、Edge 109）及 Android 10 WebView
    target: ['es2018', 'chrome64', 'safari12'],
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
