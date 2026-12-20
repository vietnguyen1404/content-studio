import { existsSync } from 'node:fs';
import path from 'node:path';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DATA_DIR, products, project, renders, video } from '@/lib/db';
import { DraftSchema, FPS, totalFrames } from '@/lib/draft';
import { probe } from '@/lib/media';
import { cleanBaseRelPath } from '@/lib/render';
import { CapCutEditor } from './capcut-editor';

export default async function VideoEditPage({
  params,
  searchParams,
}: PageProps<'/channels/[id]/videos/[videoId]/edit'>) {
  const { id, videoId } = await params;
  const sp = await searchParams;
  const renderParam = typeof sp.render === 'string' ? sp.render : undefined;

  const v = video(videoId);
  if (!v || v.project_id !== id) notFound();
  const p = project(v.project_id)!;
  const draft = DraftSchema.parse(JSON.parse(v.draft));

  const doneRenders = renders(v.id).filter((r) => r.status === 'done' && r.output_path);
  const activeRender = (renderParam ? doneRenders.find((r) => r.id === renderParam) : undefined) ?? doneRenders[0];

  if (!activeRender || !activeRender.output_path) {
    return (
      <div className="mx-auto max-w-lg py-16">
        <Card>
          <CardHeader>
            <CardTitle>Chưa có video đã xuất để chỉnh sửa</CardTitle>
            <CardDescription>
              Hãy xuất video gốc ở mục 4. Xuất video trước, sau đó bấm nút Edit để thêm và căn chỉnh chữ theo từng frame.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href={`/channels/${p.id}/videos/${v.id}`}>Quay lại trang video</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const baseRel = cleanBaseRelPath(v.id, activeRender.id, activeRender.output_path);
  const baseAbs = path.join(DATA_DIR, baseRel);
  let videoFrames = Math.max(30, totalFrames(draft.scenes) || 90);
  let hasAudio = !!draft.music;

  if (existsSync(baseAbs)) {
    try {
      const info = await probe(baseAbs);
      const dur = Number(info.format.duration);
      if (Number.isFinite(dur) && dur > 0) {
        videoFrames = Math.max(15, Math.round(dur * FPS));
      }
      hasAudio = info.streams.some((s) => s.codec_type === 'audio');
    } catch {
      // Giữ độ dài ước tính từ danh sách cảnh nếu không đọc được ffprobe.
    }
  }

  const brand = draft.productIds[0] ? products(p.id).find((x) => x.id === draft.productIds[0])?.brand ?? '' : '';

  return (
    <CapCutEditor
      key={`${v.id}-${activeRender.id}`}
      projectId={p.id}
      videoId={v.id}
      renderId={activeRender.id}
      title={v.title}
      initialDraft={draft}
      brand={brand}
      baseVideoPath={baseRel}
      initialOutputPath={activeRender.output_path}
      totalFrames={videoFrames}
      hasAudio={hasAudio}
    />
  );
}
