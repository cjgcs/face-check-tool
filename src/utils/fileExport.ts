import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    let str = '';
    for (let j = 0; j < sub.length; j++) {
      str += String.fromCharCode(sub[j]);
    }
    chunks.push(str);
  }
  return btoa(chunks.join(''));
}

export interface SaveFileResult {
  success: boolean;
  message: string;
}

/**
 * 统一三端文件导出：
 * - Android 10+ Capacitor 原生环境：写入应用缓存并调起系统原生保存/分享面板（无需危险存储权限，支持直接转发微信或用 WPS 打开）
 * - Windows 7+ / 桌面及手机浏览器：触发标准本地 Blob 文件下载
 */
export async function saveExportedFile(
  bytes: Uint8Array,
  fileName: string,
  mimeType: string,
): Promise<SaveFileResult> {
  if (Capacitor.isNativePlatform()) {
    const base64Data = uint8ToBase64(bytes);
    const safeName = fileName.replace(/[\\/:*?"<>|]/g, '_');

    try {
      const writeRes = await Filesystem.writeFile({
        path: safeName,
        data: base64Data,
        directory: Directory.Cache,
        recursive: true,
      });

      await Share.share({
        title: safeName,
        text: `导出的核查文件：${safeName}`,
        url: writeRes.uri,
        dialogTitle: '保存或分享导出文件',
      });

      return {
        success: true,
        message: `已生成「${safeName}」，请在系统弹窗中选择保存到本地或用 WPS/微信打开。`,
      };
    } catch (err) {
      // 若用户取消分享面板，尝试回退到 Documents 目录保存
      try {
        await Filesystem.writeFile({
          path: `FaceCheckTool/${safeName}`,
          data: base64Data,
          directory: Directory.Documents,
          recursive: true,
        });
        return {
          success: true,
          message: `文件已保存至手机「文档/FaceCheckTool/${safeName}」。`,
        };
      } catch {
        return {
          success: false,
          message: `导出失败：${err instanceof Error ? err.message : String(err)}`,
        };
      }
    }
  }

  // Web / Win7 绿色 .exe 浏览器下载
  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const blob = new Blob([arrayBuffer], { type: mimeType });

  // 兼容旧版 EdgeHTML / IE 的 msSaveOrOpenBlob 下载接口
  const legacyNav = navigator as Navigator & {
    msSaveOrOpenBlob?: (blob: Blob, defaultName?: string) => boolean;
  };
  if (typeof legacyNav.msSaveOrOpenBlob === 'function') {
    legacyNav.msSaveOrOpenBlob(blob, fileName);
    return {
      success: true,
      message: `已开始下载「${fileName}」。`,
    };
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, 1500);

  return {
    success: true,
    message: `已开始下载「${fileName}」。`,
  };
}
