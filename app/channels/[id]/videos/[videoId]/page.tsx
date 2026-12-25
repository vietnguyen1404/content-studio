import { notFound } from 'next/navigation';
import { assets, characters, products, productUsage, project, recentLooks, recentRefOutfitIds, renders, toCharacterInfo, toProductInfo, video } from '@/lib/db';
import { DraftSchema } from '@/lib/draft';
import { hasKey } from '@/lib/gemini';
import { searchStatus } from '@/lib/image-search';
import { Editor } from './editor';

export default async function VideoPage({ params }: PageProps<'/channels/[id]/videos/[videoId]'>) {
  const { id, videoId } = await params;
  const v = video(videoId);
  if (!v || v.project_id !== id) notFound();
  const p = project(v.project_id)!;
  const refs = (x: { ref_ids: string }) => JSON.parse(x.ref_ids) as string[];
  const usage = productUsage(p.id, v.id);
  const newestProducts = [...products(p.id)].reverse();
  return (
    <Editor
      key={v.id}
      videoId={v.id}
      projectId={p.id}
      projectName={p.name}
      title={v.title}
      draft={DraftSchema.parse(JSON.parse(v.draft))}
      assets={assets(p.id)}
      characters={characters(p.id).map((c) => ({ ...toCharacterInfo(c), refIds: refs(c) }))}
      products={newestProducts.map((x) => ({ ...toProductInfo(x), link: x.link, refIds: refs(x), usedVideoCount: usage[x.id] ?? 0 }))}
      renders={renders(v.id).map(({ timeline, ...r }) => r)}
      aiConnected={hasKey()}
      searchConnected={searchStatus().connected}
      recentLooks={recentLooks(p.id, v.id)}
      recentRefOutfitIds={recentRefOutfitIds(p.id)}
    />
  );
}
