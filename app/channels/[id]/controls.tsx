'use client';
import { Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/app/client';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';

export function DeleteVideoButton({ videoId, title }: { videoId: string; title: string }) {
  const router = useRouter();
  async function remove() {
    try {
      await api(`/api/videos/${videoId}`, 'DELETE');
      toast.success(`Đã xóa “${title}”`);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="secondary" size="icon" aria-label={`Xóa video ${title}`}
          className="size-8 bg-background/80 opacity-0 shadow-sm backdrop-blur transition-opacity group-hover/item:opacity-100 focus-visible:opacity-100">
          <Trash2 />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Xóa video “{title}”?</AlertDialogTitle>
          <AlertDialogDescription>Kịch bản và các file MP4 đã xuất của video này sẽ bị xóa, không lấy lại được. Ảnh và clip vẫn nằm trong thư viện của kênh.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Hủy</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={remove}>Xóa</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function NewVideoButton({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function create() {
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>('/api/videos', 'POST', { projectId });
      router.push(`/channels/${projectId}/videos/${id}`);
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <Button size="lg" className="h-11 px-5 text-base" onClick={create} disabled={busy}>
      <Plus /> {busy ? 'Đang tạo…' : 'Tạo video mới'}
    </Button>
  );
}
