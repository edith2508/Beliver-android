import { spawn } from 'child_process';

/**
 * Executes an external binary (such as ffmpeg) completely asynchronously using piped
 * stdin/stdout, eliminating synchronous event-loop stalls on Express API handlers.
 */
export function runFfmpegPipeAsync(
  binaryPath: string,
  args: string[],
  inputBuffer?: Buffer,
  options?: { timeoutMs?: number; maxOutputBytes?: number }
): Promise<Buffer> {
  const timeoutMs = Math.max(500, options?.timeoutMs ?? 5000);
  const maxOutputBytes = Math.max(64 * 1024, options?.maxOutputBytes ?? 6 * 1024 * 1024);

  return new Promise<Buffer>((resolve, reject) => {
    let settled = false;
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    const child = spawn(binaryPath, args, {
      stdio: [inputBuffer ? 'pipe' : 'ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    const finishError = (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        if (!child.killed) child.kill('SIGKILL');
      } catch {
        // ignore kill error
      }
      reject(err);
    };

    const timer = setTimeout(() => {
      finishError(new Error(`ffmpeg timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    child.on('error', (err) => {
      finishError(err instanceof Error ? err : new Error(String(err)));
    });

    if (child.stdin && inputBuffer) {
      child.stdin.on('error', () => {
        // Ignore EPIPE when ffmpeg exits early on invalid input
      });
      try {
        child.stdin.end(inputBuffer);
      } catch {
        // ignore write failure
      }
    }

    child.stdout?.on('data', (chunk: Buffer) => {
      if (settled) return;
      totalBytes += chunk.byteLength;
      if (totalBytes > maxOutputBytes) {
        finishError(new Error(`ffmpeg output exceeded ${maxOutputBytes} bytes`));
        return;
      }
      chunks.push(chunk);
    });

    let errTail = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      if (errTail.length < 512) {
        errTail += chunk.toString('utf8');
      }
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(errTail.trim() || `ffmpeg exited with code ${code ?? 'unknown'}`));
        return;
      }
      resolve(Buffer.concat(chunks));
    });
  });
}

/**
 * Safely parses `filename*=UTF-8''...` or `filename="..."` from an upstream
 * Content-Disposition header, stripping directory traversal or unsafe characters.
 */
export function extractFilenameFromContentDisposition(headerValue: string | null | undefined): string | undefined {
  if (!headerValue || typeof headerValue !== 'string') return undefined;

  let rawName = '';
  const extMatch = headerValue.match(/filename\*\s*=\s*(?:utf-8''|UTF-8'')([^;\r\n]+)/i);
  if (extMatch?.[1]) {
    try {
      rawName = decodeURIComponent(extMatch[1].trim().replace(/^["']|["']$/g, ''));
    } catch {
      rawName = extMatch[1].trim();
    }
  } else {
    const stdMatch = headerValue.match(/filename\s*=\s*"([^"]+)"/i) || headerValue.match(/filename\s*=\s*([^;\r\n]+)/i);
    if (stdMatch?.[1]) {
      rawName = stdMatch[1].trim().replace(/^["']|["']$/g, '');
    }
  }

  if (!rawName) return undefined;
  const leaf = rawName.split(/[/\\]/).pop() || '';
  const sanitized = leaf.replace(/[\u0000-\u001f<>:"|?*]+/g, '_').trim();
  if (!sanitized || sanitized === '.' || sanitized === '..') return undefined;
  return sanitized.slice(0, 140);
}

/**
 * Resolves a public Google Docs/Sheets/Slides/Drive share URL into its direct
 * PDF export or download endpoint for /api/drive/proxy.
 */
export function buildDriveProxyTargetUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  const hostLower = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const full = parsed.toString();

  const docsMatch = full.match(/docs\.google\.com\/(document|spreadsheets|presentation)\/d\/([A-Za-z0-9_-]+)/i);
  if (docsMatch?.[1] && docsMatch?.[2]) {
    const kind = docsMatch[1].toLowerCase();
    const id = encodeURIComponent(docsMatch[2]);
    return kind === 'document'
      ? `https://docs.google.com/document/d/${id}/export?format=pdf`
      : `https://docs.google.com/${kind}/d/${id}/export/pdf`;
  }

  const fileMatch = full.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/i);
  if (fileMatch?.[1]) {
    return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileMatch[1])}`;
  }

  const queryId = parsed.searchParams.get('id');
  if (hostLower === 'drive.google.com' && queryId && /^[A-Za-z0-9_-]+$/.test(queryId)) {
    return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(queryId)}`;
  }

  return full;
}
