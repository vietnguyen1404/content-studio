'use client';
import { Copy, Loader2, Newspaper, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { api, copy } from '@/app/client';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

type Item = { id: string; topic: string; createdAt: string; text: string; imagePrompt: string };

export function Posts({ projectId, items }: { projectId: string; items: Item[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function create() {
    setBusy(true);
    try {
      const r = await api<{ warnings: string[] }>('/api/posts', 'POST', { projectId });
      r.warnings.forEach((w) => toast.warning(w));
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(p: Item) {
    try {
      await api(`/api/posts/${p.id}`, 'DELETE');
      toast.success(`Đã xóa “${p.topic}”`);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={create} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Newspaper />} Tạo bài hôm nay</Button>
        <span className="text-sm text-muted-foreground">Không ưng thì bấm lại để có chủ đề khác.</span>
      </div>
      <Alert>
        <AlertDescription className="text-sm">
          Tạo ảnh: copy prompt, dán vào Google Flow, đính kèm ảnh gốc của nhân vật (ở mục Nhân vật), chọn khung dọc. Khi đăng, bật nhãn <b>nội dung do AI tạo</b>.
        </AlertDescription>
      </Alert>
      {items.length === 0 && <p className="text-muted-foreground">Chưa có bài nào. Bấm “Tạo bài hôm nay”.</p>}
      <ul className="space-y-4">
        {items.map((p) => (
          <li key={p.id}>
            <Card className="gap-3 p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">{p.topic}</h2>
                <time className="text-xs text-muted-foreground" dateTime={p.createdAt}>{new Date(p.createdAt).toLocaleString('vi-VN')}</time>
              </div>
              <p className="whitespace-pre-wrap rounded-md bg-muted p-3 text-sm">{p.text}</p>
              <details className="text-sm">
                <summary className="cursor-pointer text-muted-foreground">Prompt ảnh cho Google Flow</summary>
                <p className="mt-2 whitespace-pre-wrap rounded-md bg-muted p-3 font-mono text-xs">{p.imagePrompt}</p>
              </details>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => copy(p.text, 'caption và hashtag')}><Copy /> Copy caption</Button>
                <Button size="sm" variant="outline" onClick={() => copy(p.imagePrompt, 'prompt ảnh')}><Copy /> Copy prompt ảnh</Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button size="sm" variant="ghost" className="ml-auto" aria-label={`Xóa bài ${p.topic}`}><Trash2 /> Xóa</Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Xóa bài “{p.topic}”?</AlertDialogTitle>
                      <AlertDialogDescription>Caption và prompt ảnh của bài này sẽ bị xóa, không lấy lại được.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Hủy</AlertDialogCancel>
                      <AlertDialogAction variant="destructive" onClick={() => remove(p)}>Xóa</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
