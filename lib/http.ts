import path from 'node:path';

const LOCAL = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** Chỉ phục vụ chính máy này: chặn trang web lạ gửi lệnh tới app (CSRF) và DNS rebinding. */
export function isAllowed(method: string, host: string | null, origin: string | null) {
  if (!host || !LOCAL.has(host.replace(/:\d+$/, ''))) return false;
  if (method === 'GET' || method === 'HEAD') return true;
  try { return new URL(origin ?? '').host === host; } catch { return false; }
}

export const MEDIA_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.m4v': 'video/mp4', '.webm': 'video/webm',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
};

/** Đường dẫn tuyệt đối của tệp được phép phục vụ trong `root`, hoặc null. Chỉ thư mục media/ và renders/. */
export function servablePath(root: string, parts: string[]) {
  const file = path.resolve(root, ...parts);
  const top = path.relative(root, file).split(path.sep)[0];
  if (!['media', 'renders'].includes(top) || !MEDIA_TYPES[path.extname(file).toLowerCase()]) return null;
  return file;
}
