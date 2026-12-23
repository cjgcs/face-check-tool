/**
 * 跨浏览器文件读取与 UTF-8 编解码兼容工具
 *
 * 背景：企业内网 / Windows 7 常见旧版浏览器（Chrome 63–75、360安全/极速浏览器、QQ浏览器、旧版 EdgeHTML 等）
 * 尚未实现 Chrome 76 才引入的 Blob.prototype.arrayBuffer() 与 Blob.prototype.text()，
 * 直接调用会报 `T.arrayBuffer is not a function`。
 * 本模块优先使用原生 API，不可用时自动无缝回退到兼容性覆盖 IE10+/Chrome 20+ 的 FileReader。
 */

export function readBlobAsArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (!blob || typeof blob !== 'object') {
    return Promise.reject(new Error('无效的文件对象，请确认拖入的是具体文件而非文件夹'));
  }

  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }

  if (typeof FileReader !== 'undefined') {
    return new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (reader.result instanceof ArrayBuffer) {
          resolve(reader.result);
        } else {
          reject(new Error('读取文件内容失败，返回结果格式异常'));
        }
      };
      reader.onerror = () => {
        reject(new Error('读取本地文件失败，请确认拖入的是有效文件而非文件夹，或尝试点击选择文件'));
      };
      reader.onabort = () => {
        reject(new Error('文件读取被中断，请重试'));
      };
      reader.readAsArrayBuffer(blob);
    });
  }

  if (typeof Response !== 'undefined') {
    return new Response(blob).arrayBuffer();
  }

  return Promise.reject(new Error('当前浏览器不支持读取本地二进制文件，请更换较新版本浏览器'));
}

export function readBlobAsText(blob: Blob): Promise<string> {
  if (!blob || typeof blob !== 'object') {
    return Promise.reject(new Error('无效的文件对象'));
  }

  if (typeof blob.text === 'function') {
    return blob.text();
  }

  if (typeof FileReader !== 'undefined') {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        resolve(typeof reader.result === 'string' ? reader.result : '');
      };
      reader.onerror = () => {
        reject(new Error('读取文本文件失败，请重试'));
      };
      reader.onabort = () => {
        reject(new Error('文本文件读取被中断，请重试'));
      };
      reader.readAsText(blob, 'utf-8');
    });
  }

  if (typeof Response !== 'undefined') {
    return new Response(blob).text();
  }

  return Promise.reject(new Error('当前浏览器不支持读取文本文件，请更换较新版本浏览器'));
}

/**
 * 兼容旧版浏览器（缺少 TextEncoder 时）的 UTF-8 编码实现
 */
export function encodeUtf8(text: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text);
  }
  const encoded = encodeURIComponent(text);
  const bytes: number[] = [];
  for (let i = 0; i < encoded.length; i++) {
    const ch = encoded[i];
    if (ch === '%' && i + 2 < encoded.length) {
      bytes.push(parseInt(encoded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(ch.charCodeAt(0));
    }
  }
  return new Uint8Array(bytes);
}

/**
 * 兼容旧版浏览器（缺少 TextDecoder 时）的 UTF-8 解码回退实现
 */
export function decodeUtf8Fallback(bytes: Uint8Array): string {
  let pct = '';
  for (let i = 0; i < bytes.length; i++) {
    const hex = bytes[i].toString(16);
    pct += '%' + (hex.length === 1 ? '0' + hex : hex);
  }
  try {
    return decodeURIComponent(pct);
  } catch {
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
      out += String.fromCharCode(bytes[i]);
    }
    return out;
  }
}
