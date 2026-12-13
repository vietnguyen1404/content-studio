import { notFound } from 'next/navigation';
import { assets, characters, products, project, renders, video } from '@/lib/db';
import { DraftSchema } from '@/lib/draft';
import { hasKey } from '@/lib/gemini';
import { Editor } from './editor';

export default async function VideoPage({ params }: PageProps<'/channels/[id]/videos/[videoId]'>) {
  const { id, videoId } = await params;
  const v = video(videoId);
  if (!v || v.project_id !== id) notFound();
  const p = project(v.project_id)!;
  const refs = (x: { ref_ids: string }) => JSON.parse(x.ref_ids) as string[];
  return (
    <Editor
      key={v.id}
      videoId={v.id}
      projectId={p.id}
      projectName={p.name}
      title={v.title}
      draft={DraftSchema.parse(JSON.parse(v.draft))}
      assets={assets(p.id)}
      characters={characters(p.id).map((c) => ({ id: c.id, name: c.name, description: c.description, inFlow: c.in_flow === 1, refIds: refs(c) }))}
      products={products(p.id).map((x) => ({ id: x.id, name: x.name, price: x.price, facts: x.facts, avoid: x.avoid, link: x.link, refIds: refs(x) }))}
      renders={renders(v.id).map(({ timeline, ...r }) => r)}
      aiConnected={hasKey()}
    />
  );
}
