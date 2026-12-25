'use client';
import { ArrowLeft, ExternalLink, ImagePlus, Plus, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { api, seconds, uploadFile } from '@/app/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import type { Asset, Render } from '@/lib/db';
import { blankScene, type Draft, EXT_KIND, extError, extOf, FPS, imageSeconds, isFixedTiming, mediaDefaults, newScene, type RefOutfitMode, STYLE_RANGE, totalFrames } from '@/lib/draft';
import { buildTextClips } from '@/lib/overlay';
import type { OutfitImageItem } from '@/lib/outfit-query';
import { type CharacterInfo, fixedSeconds, type ProductInfo, type RestyleResult } from '@/lib/script';
import { cn } from '@/lib/utils';
import { ExportCard, MusicCard, PublishCard } from './panels';
import { SceneCard } from './scene-card';
import { ScriptCard } from './script-card';

export type RenderInfo = Omit<Render, 'timeline'>;
export type Char = CharacterInfo & { refIds: string[] };
export type Prod = ProductInfo & { refIds: string[]; link: string; usedVideoCount: number };
type Props = {
  videoId: string; projectId: string; projectName: string; title: string; draft: Draft; assets: Asset[];
  characters: Char[]; products: Prod[]; renders: RenderInfo[]; aiConnected: boolean;
  searchConnected: boolean; recentRefOutfitIds: string[]; recentLooks: string[];
};
export const FLOW_URL = 'https://labs.google/fx/tools/flow';

export function Editor(props: Props) {
  const [title, setTitle] = useState(props.title);
  const [draft, setDraft] = useState(props.draft);
  const [assets, setAssets] = useState(() => Object.fromEntries(props.assets.map((a) => [a.id, a])));
  const [productsState, setProductsState] = useState(props.products);
  const [recentIds, setRecentIds] = useState(props.recentRefOutfitIds);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [upload, setUpload] = useState<{ done: number; total: number; name: string } | null>(null);

  // Tự lưu: giữ bản mới nhất trong ref để các lần thêm tệp liên tiếp không ghi đè nhau.
  const latest = useRef({ title: props.title, draft: props.draft });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  function change(next: { title?: string; draft?: Draft }) {
    latest.current = { ...latest.current, ...next };
    if (next.title !== undefined) setTitle(next.title);
    if (next.draft) setDraft(next.draft);
    setSaveState('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save().catch(() => {}), 600); // lỗi đã hiện ở trạng thái lưu
  }
  async function save() {
    clearTimeout(timer.current);
    const { title, draft } = latest.current;
    try {
      await api(`/api/videos/${props.videoId}`, 'PATCH', { title: title.trim() || undefined, draft });
      setSaveState('saved');
    } catch {
      setSaveState('error');
      throw new Error('Chưa lưu được thay đổi. Hãy thử lại.');
    }
  }
  const brandOf = (productIds: string[]) => productsState.find((p) => p.id === productIds[0])?.brand;
  const patchDraft = (p: Partial<Draft>) => {
    let next: Draft = { ...latest.current.draft, ...p };
    const affectsText = 'scenes' in p || 'ctaText' in p || 'style' in p || 'productIds' in p;
    if (!('textClips' in p) && next.textAuto && affectsText) {
      next = { ...next, textClips: buildTextClips(next, brandOf(next.productIds)) };
    }
    change({ draft: next });
  };

  /**
   * Thêm tệp. `target`: cảnh nhận tệp đầu tiên (thả vào ô của cảnh). Các tệp còn lại lần lượt điền vào cảnh chưa có ảnh,
   * hết cảnh trống thì tạo cảnh mới. Tệp nhạc thành nhạc nền.
   */
  async function addFiles(files: File[], target?: string) {
    const skip = (f: File) => f.name.startsWith('.') || f.name === 'Thumbs.db';
    const sorted = files.filter((f) => !skip(f)).sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }));
    for (const f of sorted) { const e = extError(f.name); if (e) toast.error(e); }
    const ok = sorted.filter((f) => !extError(f.name));
    const visual = ok.filter((f) => EXT_KIND[extOf(f.name)] !== 'audio').length;
    const imageSec = imageSeconds(visual, totalFrames(latest.current.draft.scenes) / FPS);
    for (const [i, file] of ok.entries()) {
      setUpload({ done: i, total: ok.length, name: file.name });
      try {
        const a = await uploadFile(props.projectId, file);
        setAssets((m) => ({ ...m, [a.id]: a }));
        const d = latest.current.draft;
        if (a.kind === 'audio') {
          patchDraft({ music: { assetId: a.id, volume: d.music?.volume ?? 0.8 } });
          continue;
        }
        const info = { id: a.id, kind: a.kind, width: a.width, height: a.height, durationMs: a.duration_ms };
        const idx = target ? d.scenes.findIndex((s) => s.id === target) : d.scenes.findIndex((s) => !s.assetId);
        target = undefined;
        if (idx < 0) patchDraft({ scenes: [...d.scenes, newScene(info, d.scenes.length, imageSec)] });
        // Cảnh có kịch bản: giữ nhịp kịch bản khi clip Flow dài hơn (khi xuất, app bỏ đoạn khởi động đầu clip).
        else patchDraft({ scenes: d.scenes.map((s, j) => (j === idx ? { ...s, assetId: a.id, ...mediaDefaults(info, j), ...((isFixedTiming(d.style) || (s.videoPrompt && s.durationFrames < (a.duration_ms ?? 0) / 1000 * FPS)) && { durationFrames: s.durationFrames }) } : s)) });
      } catch (e) {
        toast.error((e as Error).message);
      }
    }
    setUpload(null);
  }

  async function restyleScene(sceneId: string, note?: string) {
    const d = latest.current.draft;
    const idx = d.scenes.findIndex((x) => x.id === sceneId);
    if (idx < 0) return;
    const target = d.scenes[idx];
    const brief = (s: typeof target) => ({ text: s.text, stylingSummary: s.stylingSummary, stylingNote: s.stylingNote, tag: s.tag });
    const res = await api<RestyleResult>(`/api/videos/${props.videoId}/scenes/restyle`, 'POST', {
      topic: d.topic,
      style: d.style,
      setting: d.setting,
      productIds: d.productIds,
      current: brief(target),
      others: d.scenes.filter((x) => x.id !== sceneId && x.purpose === 'content').map(brief),
      note: note?.trim() || undefined,
    });
    patchDraft({
      scenes: latest.current.draft.scenes.map((x) => (x.id === sceneId ? {
        ...x,
        text: res.onScreenText,
        tag: res.tag ?? x.tag,
        stylingNote: res.stylingNote,
        stylingSummary: res.stylingSummary,
        palette: res.palette ?? [],
        ...(res.videoPrompt && { videoPrompt: res.videoPrompt }),
      } : x)),
    });
    toast.success(`Đã gợi ý outfit mới cho Cảnh ${idx + 1}.`);
  }

  async function describeOutfit(sceneId: string, refOutfitId: string, mode: RefOutfitMode) {
    const d = latest.current.draft;
    const idx = d.scenes.findIndex((x) => x.id === sceneId);
    if (idx < 0) return;
    const res = await api<RestyleResult>(`/api/videos/${props.videoId}/scenes/describe-outfit`, 'POST', {
      refOutfitId,
      mode,
      topic: d.topic,
      setting: d.setting,
      productId: d.productIds[0] ?? null,
    });
    patchDraft({
      scenes: latest.current.draft.scenes.map((x) => (x.id === sceneId ? {
        ...x,
        text: res.onScreenText,
        tag: res.tag ?? x.tag,
        stylingNote: res.stylingNote,
        stylingSummary: res.stylingSummary,
        palette: res.palette ?? [],
        ...(res.videoPrompt && { videoPrompt: res.videoPrompt }),
      } : x)),
    });
    toast.success(`Đã đọc ảnh mẫu và cập nhật chữ cho Cảnh ${idx + 1}.`);
  }

  async function uploadRefOutfit(sceneId: string, file: File) {
    const a = await uploadFile(props.projectId, file);
    if (a.kind !== 'image') throw new Error(`"${file.name}" không phải ảnh.`);
    setAssets((m) => ({ ...m, [a.id]: a }));
    setRecentIds((prev) => [a.id, ...prev.filter((id) => id !== a.id)].slice(0, 24));
    const cur = latest.current.draft.scenes.find((x) => x.id === sceneId);
    const mode: RefOutfitMode = cur?.refOutfitMode ?? 'shop';
    patchDraft({
      scenes: latest.current.draft.scenes.map((x) => (x.id === sceneId ? { ...x, refOutfitId: a.id } : x)),
    });
    if (!props.aiConnected) {
      toast.success('Đã thêm ảnh outfit mẫu.');
      return;
    }
    try {
      await describeOutfit(sceneId, a.id, mode);
    } catch (e) {
      toast.error(`Đã thêm ảnh mẫu nhưng AI chưa đọc được: ${(e as Error).message}`);
    }
  }

  async function pickRemoteOutfit(sceneId: string, item: OutfitImageItem, mode: RefOutfitMode, addToProduct = false) {
    const primaryProductId = latest.current.draft.productIds[0] ?? null;
    const res = await api<{ asset: Asset; addedToProduct: boolean }>(`/api/videos/${props.videoId}/scenes/pick-outfit`, 'POST', {
      imageUrl: item.imageUrl,
      thumbUrl: item.thumbUrl,
      mode,
      addToProduct: addToProduct && !!primaryProductId,
      productId: primaryProductId,
    });
    const a = res.asset;
    setAssets((m) => ({ ...m, [a.id]: a }));
    setRecentIds((prev) => [a.id, ...prev.filter((id) => id !== a.id)].slice(0, 24));
    if (res.addedToProduct && primaryProductId) {
      setProductsState((list) =>
        list.map((p) => (p.id === primaryProductId && !p.refIds.includes(a.id) ? { ...p, refIds: [...p.refIds, a.id] } : p)),
      );
    }
    patchDraft({
      scenes: latest.current.draft.scenes.map((x) => (x.id === sceneId ? { ...x, refOutfitId: a.id, refOutfitMode: mode } : x)),
    });
    if (!props.aiConnected) {
      toast.success(res.addedToProduct ? 'Đã chọn ảnh mẫu và lưu thêm vào ảnh sản phẩm.' : 'Đã chọn ảnh outfit mẫu.');
      return;
    }
    try {
      await describeOutfit(sceneId, a.id, mode);
    } catch (e) {
      toast.error(`Đã lưu ảnh outfit mẫu nhưng AI chưa đọc được: ${(e as Error).message}`);
    }
  }

  async function pickLocalOutfit(sceneId: string, assetId: string, mode: RefOutfitMode) {
    setRecentIds((prev) => [assetId, ...prev.filter((id) => id !== assetId)].slice(0, 24));
    patchDraft({
      scenes: latest.current.draft.scenes.map((x) => (x.id === sceneId ? { ...x, refOutfitId: assetId, refOutfitMode: mode } : x)),
    });
    if (!props.aiConnected) {
      toast.success('Đã chọn ảnh outfit mẫu.');
      return;
    }
    try {
      await describeOutfit(sceneId, assetId, mode);
    } catch (e) {
      toast.error(`Đã chọn ảnh outfit mẫu nhưng AI chưa đọc được: ${(e as Error).message}`);
    }
  }

  const frames = totalFrames(draft.scenes);
  const sec = frames / FPS;
  const [minSec, maxSec] = STYLE_RANGE[draft.style];
  const filled = draft.scenes.filter((s) => s.assetId).length;
  const character = props.characters.find((c) => c.id === draft.characterId);
  const byId = new Map(productsState.map((p) => [p.id, p]));
  const chosen = draft.productIds.map((id) => byId.get(id)).filter((p): p is Prod => !!p);
  const fixed = isFixedTiming(draft.style);
  const expectedSecs = fixed ? fixedSeconds(draft.style, draft.scenes.map((s) => s.purpose)) : [];
  const timingDrifted = fixed && draft.scenes.some((s, i) => Math.abs(s.durationFrames - Math.round((expectedSecs[i] ?? 0) * FPS)) > 1);
  const usedRefByScene: Record<string, number> = {};
  draft.scenes.forEach((s, idx) => { if (s.refOutfitId && usedRefByScene[s.refOutfitId] === undefined) usedRefByScene[s.refOutfitId] = idx; });
  const recentOutfits = recentIds.map((id) => assets[id]).filter((a): a is Asset => !!a && a.kind === 'image');

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link href={`/channels/${props.projectId}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Tất cả video
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Tên video</span>
            <input value={title} maxLength={200} onChange={(e) => change({ title: e.target.value })}
              className="w-full rounded-lg border border-transparent bg-transparent px-2 py-1 text-2xl font-bold tracking-tight outline-none hover:border-border focus:border-ring focus:bg-card" />
          </label>
          <span role="status" className={cn('text-sm', saveState === 'error' ? 'text-destructive' : 'text-muted-foreground')}>
            {{ saved: '✓ Đã lưu', saving: 'Đang lưu…', error: '⚠ Chưa lưu được, sẽ thử lại khi bạn sửa tiếp' }[saveState]}
          </span>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <ScriptCard projectId={props.projectId} videoId={props.videoId} channel={props.projectName} draft={draft} aiConnected={props.aiConnected}
            characters={props.characters} products={productsState} assets={assets} recentLooks={props.recentLooks}
            onChange={patchDraft} onTitle={(t) => change({ title: t })} getDraft={() => latest.current.draft} />

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Step n={2} /> Cảnh
                {draft.scenes.length > 0 && <Badge variant={filled === draft.scenes.length ? 'default' : 'secondary'}>{filled}/{draft.scenes.length} có clip</Badge>}
              </CardTitle>
              <CardDescription className={cn(sec > 0 && (sec < minSec || sec > maxSec) && 'text-amber-700')}>
                Tổng {seconds(frames)} · nên {minSec}–{maxSec} giây cho kiểu này
              </CardDescription>
              <CardAction>
                <Button variant="outline" asChild>
                  <a href={FLOW_URL} target="_blank" rel="noreferrer">Mở Google Flow <ExternalLink /></a>
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="space-y-4">
              <BulkDrop onFiles={(f) => addFiles(f)} disabled={!!upload} hasEmpty={filled < draft.scenes.length} />
              {upload && (
                <div role="status" className="space-y-2 rounded-lg bg-muted p-3 text-sm">
                  <p>Đang thêm {upload.done + 1}/{upload.total}: {upload.name}</p>
                  <Progress value={(upload.done / upload.total) * 100} />
                </div>
              )}
              <ol className="space-y-4">
                {draft.scenes.map((s, i) => (
                  <SceneCard key={s.id} index={i} scene={s} asset={s.assetId ? assets[s.assetId] : undefined} assets={assets}
                    projectId={props.projectId} character={character} products={chosen} style={draft.style} setting={draft.setting} outdoor={draft.outdoor} topic={draft.topic}
                    hookOptions={s.purpose === 'hook' ? draft.hookOptions : []} busy={!!upload}
                    searchConnected={props.searchConnected}
                    recentOutfits={recentOutfits}
                    usedRefByScene={usedRefByScene}
                    onRestyle={props.aiConnected && fixed && s.purpose === 'content' ? (note) => restyleScene(s.id, note) : undefined}
                    onUploadRefOutfit={fixed && s.purpose === 'content' ? (f) => uploadRefOutfit(s.id, f) : undefined}
                    onDescribeOutfit={props.aiConnected && fixed && s.purpose === 'content' ? (refId, mode) => describeOutfit(s.id, refId, mode) : undefined}
                    onPickRemoteOutfit={fixed && s.purpose === 'content' ? (item, mode, addToProduct) => pickRemoteOutfit(s.id, item, mode, addToProduct) : undefined}
                    onPickLocalOutfit={fixed && s.purpose === 'content' ? (assetId, mode) => pickLocalOutfit(s.id, assetId, mode) : undefined}
                    onChange={(p) => patchDraft({ scenes: latest.current.draft.scenes.map((x) => (x.id === s.id ? { ...x, ...p } : x)) })}
                    onRemove={() => {
                      const cur = latest.current.draft;
                      const remaining = cur.scenes.filter((x) => x.id !== s.id);
                      if (isFixedTiming(cur.style) && remaining.length > 0 && !timingDrifted) {
                        const secs = fixedSeconds(cur.style, remaining.map((x) => x.purpose));
                        patchDraft({ scenes: remaining.map((x, idx) => ({ ...x, durationFrames: Math.round(secs[idx] * FPS) })) });
                      } else {
                        patchDraft({ scenes: remaining });
                      }
                    }}
                    onFiles={(f) => addFiles(f, s.id)} />
                ))}
              </ol>
              {draft.scenes.length > 0 && (
                <div className="space-y-1.5 rounded-lg border bg-muted/30 p-3">
                  <Label htmlFor="cta-text" className="text-xs font-medium">Câu mời bình luận ở 1,5 giây cuối (đè lên cảnh cuối, không tốn clip Flow)</Label>
                  <Input id="cta-text" value={draft.ctaText} maxLength={80} className="bg-background text-sm"
                    placeholder="Ví dụ: Tất niên: team váy hay team quần?"
                    onChange={(e) => patchDraft({ ctaText: e.target.value })} />
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button variant="ghost" onClick={() => patchDraft({ scenes: [...latest.current.draft.scenes, blankScene()] })}>
                  <Plus /> Thêm cảnh trống
                </Button>
                {draft.scenes.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>
                      {draft.textClips.length > 0
                        ? `${draft.textClips.length} lớp chữ${draft.textAuto ? ' (tự động từ kịch bản)' : ' (đã chỉnh tay)'}`
                        : 'Chưa có lớp chữ'}
                    </span>
                    {(!draft.textAuto || timingDrifted) && (
                      <Button type="button" variant="outline" size="sm" onClick={() => {
                        const cur = latest.current.draft;
                        const secs = isFixedTiming(cur.style) ? fixedSeconds(cur.style, cur.scenes.map((s) => s.purpose)) : null;
                        const nextScenes = secs
                          ? cur.scenes.map((s, i) => ({ ...s, durationFrames: Math.round(secs[i] * FPS) }))
                          : cur.scenes;
                        const synced = { ...cur, scenes: nextScenes };
                        const clips = buildTextClips(synced, brandOf(synced.productIds));
                        patchDraft({ scenes: nextScenes, textClips: clips, textAuto: true });
                        toast.success(secs
                          ? `Đã đồng bộ nhịp chuẩn (${seconds(totalFrames(nextScenes))}) và tạo lại ${clips.length} lớp chữ.`
                          : `Đã tạo lại ${clips.length} lớp chữ từ kịch bản.`);
                      }}>
                        <Sparkles /> {fixed ? 'Đồng bộ nhịp & chữ chuẩn' : 'Tạo chữ tự động'}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-20 lg:self-start">
          <MusicCard music={draft.music} asset={draft.music ? assets[draft.music.assetId] : undefined} busy={!!upload}
            onChange={(music) => patchDraft({ music })} onFiles={(f) => addFiles(f)} />
          <ExportCard projectId={props.projectId} videoId={props.videoId} title={title} initial={props.renders} save={save}
            textCount={draft.textClips.length}
            canStart={draft.scenes.length > 0 && filled === draft.scenes.length && !upload}
            hint={draft.scenes.length === 0 ? 'Viết kịch bản hoặc thả clip vào trước.' : filled < draft.scenes.length ? `Còn ${draft.scenes.length - filled} cảnh chưa có clip.` : ''} />
          <PublishCard draft={draft} products={chosen} onChange={patchDraft} />
        </aside>
      </div>
    </div>
  );
}

export function Step({ n }: { n: number }) {
  return <span className="flex size-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{n}</span>;
}

function BulkDrop({ onFiles, disabled, hasEmpty }: { onFiles: (f: File[]) => void; disabled: boolean; hasEmpty: boolean }) {
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (disabled) return;
        // Phải lấy entry ngay trong sự kiện drop; sau await trình duyệt xóa dữ liệu kéo thả.
        const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry()).filter((x): x is FileSystemEntry => !!x);
        filesFromEntries(entries).then(onFiles);
      }}
      className={cn('flex flex-col items-center gap-3 rounded-xl border-2 border-dashed p-6 text-center transition-colors',
        over ? 'border-primary bg-accent' : 'border-border bg-muted/40')}>
      <ImagePlus className="size-7 text-muted-foreground" />
      <div>
        <p className="font-medium">Thả clip (hoặc cả thư mục) tải từ Flow vào đây</p>
        <p className="text-sm text-muted-foreground">
          {hasEmpty ? 'App điền lần lượt vào các cảnh còn trống, theo thứ tự tên tệp (01, 02, …).' : 'Mỗi tệp thành một cảnh mới. Tệp nhạc thành nhạc nền.'}
        </p>
      </div>
      <div className="flex gap-2">
        <PickButton label="Chọn tệp" disabled={disabled} onFiles={onFiles} />
        <PickButton label="Chọn thư mục" folder disabled={disabled} onFiles={onFiles} />
      </div>
    </div>
  );
}

export function PickButton({ label, folder, disabled, onFiles, accept = 'image/*,video/*,audio/*' }: {
  label: string; folder?: boolean; disabled?: boolean; onFiles: (f: File[]) => void; accept?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button type="button" variant={folder ? 'outline' : 'default'} disabled={disabled} onClick={() => ref.current?.click()}>{label}</Button>
      <input ref={ref} type="file" multiple={!accept.startsWith('audio')} className="hidden"
        {...(folder ? { webkitdirectory: '' } : { accept })}
        onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
    </>
  );
}

async function filesFromEntries(entries: FileSystemEntry[]): Promise<File[]> {
  const out: File[] = [];
  const walk = async (e: FileSystemEntry): Promise<void> => {
    if (e.isFile) {
      out.push(await new Promise<File>((res, rej) => (e as FileSystemFileEntry).file(res, rej)));
    } else if (e.isDirectory) {
      const reader = (e as FileSystemDirectoryEntry).createReader();
      for (;;) { // readEntries trả về từng đợt, rỗng là hết
        const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) break;
        for (const c of batch) await walk(c);
      }
    }
  };
  for (const e of entries) await walk(e);
  return out;
}
