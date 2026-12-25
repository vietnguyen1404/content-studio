import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { DATA_DIR, render, updateRender, updateVideo, video } from '@/lib/db';
import { DraftSchema, TextClipSchema } from '@/lib/draft';
import { burnTextOnVideo, cleanBaseRelPath, cleanOldEditedMp4s } from '@/lib/render';

const Body = z.object({
  textClips: z.array(TextClipSchema).max(200),
  textAuto: z.boolean().optional(),
});

export async function POST(req: Request, ctx: RouteContext<'/api/renders/[id]/text'>) {
  const { id } = await ctx.params;
  const r = render(id);
  if (!r || r.status !== 'done' || !r.output_path) {
    return Response.json({ error: 'Chưa có video xuất hoàn chỉnh để chỉnh sửa.' }, { status: 404 });
  }
  const v = video(r.video_id);
  if (!v) return Response.json({ error: 'Không tìm thấy video.' }, { status: 404 });

  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'Dữ liệu lớp chữ không hợp lệ.' }, { status: 400 });

  const draft = DraftSchema.parse(JSON.parse(v.draft));
  const nextDraft = {
    ...draft,
    textClips: body.data.textClips,
    ...(body.data.textAuto !== undefined && { textAuto: body.data.textAuto }),
  };
  updateVideo(v.id, { draft: JSON.stringify(nextDraft) });

  // Lần xuất nhớ đúng lớp chữ đang in, để bản làm nét in lại y hệt.
  const timeline = JSON.stringify({ ...JSON.parse(r.timeline), textClips: body.data.textClips });

  const baseRel = cleanBaseRelPath(v.id, r.id, r.output_path);
  const baseAbs = path.join(DATA_DIR, baseRel);
  if (!existsSync(baseAbs)) {
    return Response.json({ error: 'Không tìm thấy tệp video gốc trên máy. Hãy bấm "Xuất lại video".' }, { status: 404 });
  }

  const active = body.data.textClips.filter((c) => c.text.trim().length > 0 && c.endFrame > c.startFrame);
  if (active.length === 0) {
    updateRender(r.id, { output_path: baseRel, timeline });
    cleanOldEditedMp4s(v.id, r.id);
    return Response.json({ output_path: baseRel });
  }

  const editedFileName = `${r.id}-edit-${Date.now()}.mp4`;
  const editedRel = `renders/${v.id}/${editedFileName}`;
  try {
    await burnTextOnVideo(
      baseAbs,
      active,
      path.join(DATA_DIR, editedRel),
      path.join(DATA_DIR, 'tmp', `txt-${r.id}-${Date.now()}`),
    );
    updateRender(r.id, { output_path: editedRel, timeline });
    cleanOldEditedMp4s(v.id, r.id, editedFileName);
    return Response.json({ output_path: editedRel });
  } catch (e) {
    return Response.json({ error: `Không ghép được chữ vào video: ${(e as Error).message}` }, { status: 500 });
  }
}
