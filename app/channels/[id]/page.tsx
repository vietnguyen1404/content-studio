import { Clapperboard } from 'lucide-react';
import Link from 'next/link';
import { mediaUrl, seconds } from '@/app/client';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { assets, renders, videos } from '@/lib/db';
import { type Draft, totalFrames } from '@/lib/draft';
import { PageTitle } from '@/app/page-title';
import { DeleteVideoButton, NewVideoButton } from './controls';

const STATUS: Record<string, [string, 'default' | 'secondary' | 'destructive' | 'outline']> = {
  done: ['Đã xuất', 'default'], queued: ['Đang xuất', 'secondary'], processing: ['Đang xuất', 'secondary'],
  failed: ['Xuất lỗi', 'destructive'], canceled: ['Đã dừng', 'outline'],
};

export default async function ChannelVideos({ params }: PageProps<'/channels/[id]'>) {
  const { id } = await params;
  const thumbs = new Map(assets(id).map((a) => [a.id, a.thumb_path]));
  const list = videos(id).map((v) => {
    const d = JSON.parse(v.draft) as Draft;
    const first = d.scenes.find((s) => s.assetId);
    const ready = d.scenes.filter((s) => s.assetId).length;
    return { ...v, total: d.scenes.length, ready, frames: totalFrames(d.scenes), thumb: first && thumbs.get(first.assetId!), last: renders(v.id)[0] };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle title="Video" description="Gõ chủ đề, AI viết kịch bản và prompt video; bạn tạo clip ở Google Flow rồi thả vào." />
        <NewVideoButton projectId={id} />
      </div>
      {list.length === 0 ? (
        <Card className="items-center gap-3 border-dashed py-16 text-center">
          <Clapperboard className="size-10 text-muted-foreground" />
          <p className="text-lg font-semibold">Chưa có video nào</p>
          <p className="max-w-md text-muted-foreground">Bấm “Tạo video mới” để bắt đầu.</p>
        </Card>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {list.map((v) => (
            <li key={v.id} className="group/item relative flex">
              <Link href={`/channels/${id}/videos/${v.id}`} className="group flex w-full">
                <Card className="flex h-full w-full flex-col gap-0 overflow-hidden py-0 transition-shadow group-hover:shadow-md group-hover:ring-2 group-hover:ring-primary/40">
                  {/* Khung 4:5 cố định (ảnh absolute inset-0 để không bao giờ kéo giãn chiều cao thẻ). */}
                  <div className="relative aspect-4/5 w-full shrink-0 overflow-hidden bg-muted">
                    {v.thumb
                      // eslint-disable-next-line @next/next/no-img-element -- ảnh nhỏ phục vụ từ máy, không cần tối ưu
                      ? <img src={mediaUrl(v.thumb)} alt="" className="absolute inset-0 h-full w-full object-cover object-top" />
                      : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Clapperboard className="size-8 text-muted-foreground" />
                        </div>
                      )}
                  </div>
                  <div className="flex flex-1 flex-col justify-between gap-1 p-2.5">
                    <p className="truncate text-sm font-semibold">{v.title}</p>
                    <div className="flex items-center justify-between gap-2">
                      <p className="min-w-0 truncate text-xs text-muted-foreground">{v.ready}/{v.total} cảnh · {seconds(v.frames)}</p>
                      {v.last
                        ? <Badge className="shrink-0" variant={STATUS[v.last.status][1]}>{STATUS[v.last.status][0]}</Badge>
                        : <Badge className="shrink-0" variant="outline">Chưa xuất</Badge>}
                    </div>
                  </div>
                </Card>
              </Link>
              {/* Nằm ngoài Link: bấm xóa không mở trang video. */}
              <div className="absolute top-2 right-2">
                <DeleteVideoButton videoId={v.id} title={v.title} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
