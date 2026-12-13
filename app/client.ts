// Tiện ích phía trình duyệt.
import { toast } from 'sonner';
import type { Asset } from '@/lib/db';

export async function api<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? 'Có lỗi xảy ra. Hãy thử lại.');
  return json as T;
}

/** Tải một tệp lên thư viện của kênh. Lỗi ném ra bằng lời thường. */
export async function uploadFile(projectId: string, file: File): Promise<Asset> {
  const qs = new URLSearchParams({ projectId, name: file.name });
  const res = await fetch(`/api/upload?${qs}`, { method: 'POST', body: file });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Không thêm được "${file.name}".`);
  return json as Asset;
}

export async function copy(text: string, what = 'nội dung') {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`Đã copy ${what}`);
  } catch {
    toast.error('Trình duyệt không cho copy. Hãy bôi đen rồi bấm Ctrl/Cmd + C.');
  }
}

export const mediaUrl = (p: string) => `/api/media/${p.split('/').map(encodeURIComponent).join('/')}`;
export const seconds = (frames: number) => `${(frames / 30).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} giây`;
