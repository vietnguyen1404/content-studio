// Nhận một tệp dạng thân request thô (không multipart) để ghi thẳng ra đĩa, không giữ cả tệp trong bộ nhớ.
import { project } from '@/lib/db';
import { extError } from '@/lib/draft';
import { addAsset } from '@/lib/library';
import { UserError } from '@/lib/media';

const fail = (error: string, status = 400) => Response.json({ error }, { status });

export async function POST(req: Request) {
  const url = new URL(req.url);
  const projectId = url.searchParams.get('projectId') ?? '';
  const fileName = (url.searchParams.get('name') ?? '').slice(0, 200);
  if (!project(projectId)) return fail('Không tìm thấy kênh.', 404);
  const bad = extError(fileName);
  if (bad) return fail(bad);
  if (!req.body) return fail('Tệp trống.');
  try {
    return Response.json(await addAsset(projectId, fileName, req.body, 2 * 1024 ** 3));
  } catch (e) {
    if (e instanceof UserError) return fail(e.message);
    console.error('upload failed', fileName, e);
    return fail(`Không thêm được "${fileName}". Hãy thử lại.`, 500);
  }
}
