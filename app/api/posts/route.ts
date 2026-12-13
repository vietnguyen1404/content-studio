// Tạo bài đăng Facebook cho hôm nay: chủ đề, caption, hashtag, prompt ảnh. Miễn phí: Gemini bậc free chỉ viết chữ.
import { z } from 'zod';
import { characters, createPost, posts, project } from '@/lib/db';
import { generate } from '@/lib/gemini';
import { UserError } from '@/lib/media';
import { buildPostPrompt, fullImagePrompt, hotSearches, parsePost } from '@/lib/post';

const Body = z.object({ projectId: z.uuid() });

export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  const p = body.success ? project(body.data.projectId) : undefined;
  if (!p) return Response.json({ error: 'Không tìm thấy kênh.' }, { status: 404 });
  const c = characters(p.id)[0];
  const character = c && { id: c.id, name: c.name, description: c.description, inFlow: c.in_flow === 1 };
  const trends = await hotSearches();
  const prompt = buildPostPrompt({
    channel: p.name, character, trends,
    date: new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }),
    recentTopics: posts(p.id, 14).map((x) => x.topic),
  });
  try {
    for (let attempt = 0; ; attempt++) { // model đôi khi trả JSON chưa đúng khuôn: thử lại một lần
      const r = parsePost(await generate(prompt));
      if ('data' in r) {
        const { topic, caption, hashtags, imagePrompt } = r.data;
        createPost({ project_id: p.id, topic, caption, hashtags: JSON.stringify(hashtags), image_prompt: fullImagePrompt(imagePrompt, character) });
        return Response.json({ warnings: trends.length ? [] : ['Không lấy được Google Trends; chủ đề chỉ dựa theo ngày tháng.'] });
      }
      if (attempt === 1) return Response.json({ error: 'Gemini trả kết quả chưa đúng khuôn. Hãy bấm tạo lại.' }, { status: 502 });
    }
  } catch (e) {
    if (e instanceof UserError) return Response.json({ error: e.message }, { status: 400 });
    console.error('post failed', e);
    return Response.json({ error: 'Không tạo được bài đăng. Hãy thử lại.' }, { status: 500 });
  }
}
