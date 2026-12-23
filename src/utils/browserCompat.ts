import { readBlobAsArrayBuffer, readBlobAsText } from './fileRead';

/**
 * 为旧版 Windows 7 / 企业内网浏览器（Chrome 64–75、360/QQ/搜狗双核旧内核、旧版 EdgeHTML 等）
 * 补充缺失的现代 Web / ES 标准 API，确保自身代码及第三方依赖（docx / exceljs / xlsx）均可稳定运行。
 */
export function installBrowserCompatPolyfills(): void {
  // 1. Blob.prototype.arrayBuffer (Chrome 76+)
  if (typeof Blob !== 'undefined' && typeof Blob.prototype.arrayBuffer !== 'function') {
    Object.defineProperty(Blob.prototype, 'arrayBuffer', {
      configurable: true,
      writable: true,
      value: function arrayBuffer(this: Blob): Promise<ArrayBuffer> {
        return readBlobAsArrayBuffer(this);
      },
    });
  }

  // 2. Blob.prototype.text (Chrome 76+)
  if (typeof Blob !== 'undefined' && typeof Blob.prototype.text !== 'function') {
    Object.defineProperty(Blob.prototype, 'text', {
      configurable: true,
      writable: true,
      value: function text(this: Blob): Promise<string> {
        return readBlobAsText(this);
      },
    });
  }

  // 3. Object.fromEntries (Chrome 73+)
  if (typeof Object.fromEntries !== 'function') {
    Object.defineProperty(Object, 'fromEntries', {
      configurable: true,
      writable: true,
      value: function fromEntries<T = unknown>(
        iterable: Iterable<readonly [PropertyKey, T]>,
      ): Record<string, T> {
        const result: Record<string, T> = {};
        for (const entry of iterable) {
          if (entry && entry.length >= 2) {
            result[String(entry[0])] = entry[1];
          }
        }
        return result;
      },
    });
  }

  // 4. String.prototype.replaceAll (Chrome 85+)
  const strProto = String.prototype as unknown as Record<string, unknown>;
  if (typeof strProto.replaceAll !== 'function') {
    Object.defineProperty(String.prototype, 'replaceAll', {
      configurable: true,
      writable: true,
      value: function replaceAll(
        this: string,
        search: string | RegExp,
        replacement: string | ((substring: string, ...args: unknown[]) => string),
      ): string {
        if (search instanceof RegExp) {
          if (!search.global) {
            throw new TypeError('String.prototype.replaceAll called with a non-global RegExp');
          }
          return this.replace(search, replacement as never);
        }
        const str = String(this);
        const target = String(search);
        if (target === '') {
          const rep = typeof replacement === 'function' ? replacement('', 0, str) : String(replacement);
          return rep + str.split('').join(rep) + rep;
        }
        if (typeof replacement === 'function') {
          let result = '';
          let lastIdx = 0;
          let idx = str.indexOf(target, lastIdx);
          while (idx !== -1) {
            result += str.slice(lastIdx, idx) + replacement(target, idx, str);
            lastIdx = idx + target.length;
            idx = str.indexOf(target, lastIdx);
          }
          return result + str.slice(lastIdx);
        }
        return str.split(target).join(String(replacement));
      },
    });
  }

  // 5. Array.prototype.at (Chrome 92+)
  const arrProto = Array.prototype as unknown as Record<string, unknown>;
  if (typeof arrProto.at !== 'function') {
    Object.defineProperty(Array.prototype, 'at', {
      configurable: true,
      writable: true,
      value: function at<T>(this: T[], index: number): T | undefined {
        const len = this.length;
        const rel = Math.trunc(index) || 0;
        const k = rel >= 0 ? rel : len + rel;
        if (k < 0 || k >= len) return undefined;
        return this[k];
      },
    });
  }

  // 6. Array.prototype.flat / flatMap (Chrome 69+)
  if (typeof Array.prototype.flat !== 'function') {
    Object.defineProperty(Array.prototype, 'flat', {
      configurable: true,
      writable: true,
      value: function flat(this: unknown[], depth = 1): unknown[] {
        const flatten = (arr: unknown[], d: number): unknown[] => {
          const out: unknown[] = [];
          for (let i = 0; i < arr.length; i++) {
            const item = arr[i];
            if (d > 0 && Array.isArray(item)) {
              out.push(...flatten(item, d - 1));
            } else {
              out.push(item);
            }
          }
          return out;
        };
        return flatten(this, depth);
      },
    });
  }

  if (typeof Array.prototype.flatMap !== 'function') {
    Object.defineProperty(Array.prototype, 'flatMap', {
      configurable: true,
      writable: true,
      value: function flatMap<T, U>(
        this: T[],
        callback: (value: T, index: number, array: T[]) => U | readonly U[],
        thisArg?: unknown,
      ): U[] {
        const out: U[] = [];
        for (let i = 0; i < this.length; i++) {
          const mapped = callback.call(thisArg, this[i], i, this);
          if (Array.isArray(mapped)) {
            out.push(...mapped);
          } else {
            out.push(mapped as U);
          }
        }
        return out;
      },
    });
  }
}
