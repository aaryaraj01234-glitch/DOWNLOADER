import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';

const TOKEN_SECRET: Buffer = process.env.DOWNLOAD_TOKEN_SECRET
  ? Buffer.from(process.env.DOWNLOAD_TOKEN_SECRET, 'utf8')
  : crypto.randomBytes(32);

export interface DownloadTokenPayload {
  downloadUrl: string;
  filename: string;
  mimeType: string;
  exp: number;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  if (ip.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(ip.slice(7));
  }

  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
      return true;
    }
    return false;
  }

  return true;
}

function matchesHostAllowlist(hostname: string, allowlist: string[]): boolean {
  const lower = hostname.toLowerCase();
  return allowlist.some((pattern) => {
    const p = pattern.toLowerCase();
    if (p.startsWith('*.')) {
      const suffix = p.slice(1); // ".cdninstagram.com"
      return lower.endsWith(suffix) && lower.length > suffix.length;
    }
    return lower === p;
  });
}

export async function assertSafePublicUrl(
  rawUrl: string,
  options?: {
    requireHttps?: boolean;
    allowedHosts?: string[];
  },
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }

  const requireHttps = options?.requireHttps ?? true;
  if (requireHttps && parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS URLs are permitted.');
  }
  if (!requireHttps && parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP or HTTPS URLs are permitted.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URL credentials are not permitted.');
  }
  if (parsed.port && parsed.port !== '443' && parsed.port !== '80') {
    throw new Error('Custom ports are not permitted.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Local or internal hostnames are not permitted.');
  }

  if (options?.allowedHosts && !matchesHostAllowlist(hostname, options.allowedHosts)) {
    throw new Error('Host is not on the permitted allowlist.');
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Private or reserved IP addresses are not permitted.');
    }
    return parsed;
  }

  const records = await dns.lookup(hostname, { all: true });
  if (!records.length) {
    throw new Error('Unable to resolve hostname.');
  }
  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error('Resolved IP address is private or reserved.');
    }
  }

  return parsed;
}

export function signDownloadToken(payload: Omit<DownloadTokenPayload, 'exp'>): string {
  const fullPayload: DownloadTokenPayload = {
    ...payload,
    exp: Date.now() + 10 * 60 * 1000,
  };
  const body = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyDownloadToken(token: string): DownloadTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as DownloadTokenPayload;
    if (
      !parsed ||
      typeof parsed.downloadUrl !== 'string' ||
      typeof parsed.filename !== 'string' ||
      typeof parsed.mimeType !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function sanitizeFilename(name: string, fallbackExt = 'mp4'): string {
  const cleaned = name
    .replace(/[\r\n"\\/:*?<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  if (!cleaned) {
    return `downloader-video.${fallbackExt}`;
  }
  return cleaned.includes('.') ? cleaned : `${cleaned}.${fallbackExt}`;
}
