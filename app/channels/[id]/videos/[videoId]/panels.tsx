'use client';
import { Copy, Download, Film, Music, SlidersHorizontal, Sparkles, Square } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { api, copy, mediaUrl } from '@/app/client';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Slider } from '@/components/ui/slider';
import { Textarea } from '@/components/ui/textarea';
import type { Asset } from '@/lib/db';
import { type Draft, isMotionDance } from '@/lib/draft';
import { type Prod, PickButton, type RenderInfo, Step } from './editor';
import { cn } from '@/lib/utils';

export function MusicCard({ music, asset, busy, onChange, onFiles }: {
  music: Draft['music']; asset?: Asset; busy: boolean; onChange: (m: Draft['music']) => void; onFiles: (f: File[]) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Step n={3} /> Nhạc nền</CardTitle>
        <CardDescription>Không bắt buộc.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {music && asset ? (
          <>
            <p className="flex items-center gap-2 truncate text-sm font-medium"><Music className="size-4 shrink-0" /> {asset.file_name}</p>
            <audio controls src={mediaUrl(asset.path)} className="w-full" />
            <div className="space-y-2">
              <Label>Âm lượng: {Math.round(music.volume * 100)}%</Label>
              <Slider value={[Math.round(music.volume * 100)]} max={100} step={5} aria-label="Âm lượng nhạc"
                onValueChange={([v]) => onChange({ ...music, volume: v / 100 })} />
            </div>
            <Button variant="outline" size="sm" onClick={() => onChange(null)}>Bỏ nhạc</Button>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">Chưa ghép nhạc: video xuất ra không có tiếng, bạn thêm nhạc trend khi đăng.</p>
            <PickButton label="Chọn tệp nhạc" accept="audio/*,.mp3,.m4a,.wav" disabled={busy} onFiles={onFiles} />
          </>
        )}
        <p className="text-xs text-muted-foreground">Video gắn giỏ hàng TikTok: nên thêm nhạc trong TikTok (thư viện nhạc thương mại) để tránh bị tắt tiếng.</p>
      </CardContent>
    </Card>
  );
}

const busy = (r?: RenderInfo) => r?.status === 'queued' || r?.status === 'processing';

export function ExportCard({ projectId, videoId, title, initial, save, canStart, hint, textCount }: {
  projectId: string; videoId: string; title: string; initial: RenderInfo[]; save: () => Promise<void>; canStart: boolean; hint: string; textCount: number;
}) {
  const [renders, setRenders] = useState(initial);
  const [latest, ...older] = renders;
  const activeId = renders.find(busy)?.id;
  useEffect(() => {
    if (!activeId) return;
    const t = setInterval(async () => {
      try {
        const r = await api<RenderInfo>(`/api/renders/${activeId}`);
        setRenders((list) => list.map((x) => (x.id === r.id ? r : x)));
        if (r.status === 'done') toast.success(r.enhanced_from ? 'Đã làm nét xong video' : 'Đã xuất xong video');
      } catch { /* thử lại ở lần sau */ }
    }, 1000);
    return () => clearInterval(t);
  }, [activeId]);

  async function start(enhancedFrom: string | null = null) {
    try {
      if (!enhancedFrom) await save();
      const { id } = await api<{ id: string }>(enhancedFrom ? `/api/renders/${enhancedFrom}/enhance` : `/api/videos/${videoId}/render`, 'POST');
      setRenders((list) => [{ id, enhanced_from: enhancedFrom, video_id: videoId, status: 'queued', progress: 0, output_path: null, error: null, created_at: new Date().toISOString(), finished_at: null }, ...list]);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  const download = (r: RenderInfo) => `${mediaUrl(r.output_path!)}?download=${encodeURIComponent(`${title.trim() || 'video'}.mp4`)}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Step n={4} /> Xuất video</CardTitle>
        <CardDescription>MP4 dọc 1080×1920, đăng được TikTok, Reels, Shorts.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {busy(latest) ? (
          <div role="status" className="space-y-2">
            <p className="text-sm">{latest.status === 'queued' ? 'Đang chờ…' : latest.enhanced_from ? 'Đang làm nét…' : `Đang xuất… ${latest.progress}%`}</p>
            <Progress value={latest.progress} />
            <Button variant="outline" size="sm" onClick={() => api(`/api/renders/${latest.id}`, 'DELETE').catch(() => {})}><Square /> Dừng</Button>
          </div>
        ) : (
          <>
            <Button size="lg" className="h-11 w-full text-base" disabled={!canStart} onClick={() => start()}>
              <Film /> {latest?.status === 'done' ? 'Xuất lại video' : 'Xuất video'}
            </Button>
            {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
            {textCount > 0 && <p className="text-xs text-muted-foreground">Tự động in {textCount} lớp chữ lên video khi xuất. Có thể chỉnh lại ở nút Edit sau khi xuất.</p>}
          </>
        )}
        {latest?.status === 'failed' && <Alert variant="destructive"><AlertDescription className="break-words">{latest.error}</AlertDescription></Alert>}
        {latest?.status === 'canceled' && <p className="text-sm text-muted-foreground">Đã dừng lần xuất gần nhất.</p>}
        {latest?.status === 'done' && (
          <div className="space-y-2">
            <video key={`${latest.id}-${latest.output_path}`} controls playsInline src={mediaUrl(latest.output_path!)} className="mx-auto aspect-[9/16] max-h-[60vh] rounded-lg bg-black" />
            <div className="grid grid-cols-2 gap-2">
              <Button asChild variant="default" className="w-full">
                <Link href={`/channels/${projectId}/videos/${videoId}/edit?render=${latest.id}`}>
                  <SlidersHorizontal /> Edit {textCount > 0 ? `(${textCount} chữ)` : 'video'}
                </Link>
              </Button>
              <Button asChild variant="secondary" className="w-full">
                <a href={download(latest)}><Download /> Tải MP4</a>
              </Button>
            </div>
            {latest.enhanced_from ? (
              <p className="text-xs text-muted-foreground">Đây là bản đã làm nét. Bản gốc nằm trong “Các lần xuất trước”.</p>
            ) : (
              <Button variant="outline" className="w-full" onClick={() => start(latest.id)}><Sparkles /> Làm nét video</Button>
            )}
          </div>
        )}
        {older.some((r) => r.status === 'done') && (
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">Các lần xuất trước</summary>
            <ul className="mt-2 space-y-1">
              {older.filter((r) => r.status === 'done').map((r) => (
                <li key={r.id}><a href={download(r)} className="underline">{new Date(r.created_at).toLocaleString('vi-VN')}{r.enhanced_from && ' (làm nét)'}</a></li>
              ))}
            </ul>
          </details>
        )}
      </CardContent>
    </Card>
  );
}

export function PublishCard({ draft, products, onChange }: { draft: Draft; products: Prod[]; onChange: (p: Partial<Draft>) => void }) {
  const tags = draft.hashtags.map((h) => `#${h}`).join(' ');
  const parse = (v: string) => v.split(/[\s,]+/).map((h) => h.replace(/^#+/, '')).filter(Boolean);
  // Giữ chữ đang gõ (kể cả dấu cách cuối); chỉ đồng bộ lại khi hashtag đổi từ nơi khác (AI viết lại).
  const [tagText, setTagText] = useState(tags);
  if (parse(tagText).join(' ') !== draft.hashtags.join(' ')) setTagText(tags);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Step n={5} /> Đăng bài</CardTitle>
        <CardDescription>{isMotionDance(draft) ? 'Video nhảy không qua kịch bản AI, bạn tự viết caption.' : 'AI viết sẵn khi viết kịch bản. Sửa tùy ý.'}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="caption">Caption</Label>
            <Button variant="ghost" size="sm" onClick={() => copy(draft.caption, 'caption')} disabled={!draft.caption}><Copy /> Copy</Button>
          </div>
          <Textarea id="caption" rows={3} maxLength={2200} value={draft.caption} onChange={(e) => onChange({ caption: e.target.value })}
            placeholder="VD: Nôn Tết chưaaaa 🧧" />
          {draft.captionOptions.length > 1 && (
            <div className="space-y-1 pt-1">
              <p className="text-[11px] text-muted-foreground">Đổi nhanh kiểu caption:</p>
              <div className="flex flex-col gap-1">
                {draft.captionOptions.map((opt) => {
                  const active = draft.caption.trim() === opt.trim();
                  return (
                    <button key={opt} type="button" onClick={() => onChange({ caption: opt })}
                      className={cn('rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors',
                        active
                          ? 'border-primary bg-primary/10 font-medium text-primary'
                          : 'border-border bg-background text-muted-foreground hover:border-primary/60 hover:text-foreground')}>
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="hashtags">Hashtag</Label>
            <Button variant="ghost" size="sm" onClick={() => copy(tags, 'hashtag')} disabled={!tags}><Copy /> Copy</Button>
          </div>
          <Input id="hashtags" value={tagText} placeholder="#phoido #blazer"
            onChange={(e) => { setTagText(e.target.value); onChange({ hashtags: parse(e.target.value) }); }} />
        </div>
        <Button variant="outline" className="w-full" disabled={!draft.caption && !tags} onClick={() => copy(`${draft.caption}\n\n${tags}`.trim(), 'caption và hashtag')}>
          <Copy /> Copy cả caption và hashtag
        </Button>
        {products.filter((p) => p.link).map((p) => (
          <Button key={p.id} variant="ghost" size="sm" className="w-full justify-start" onClick={() => copy(p.link, `link ${p.name}`)}>
            <Copy /> Link: {p.name}
          </Button>
        ))}
        <Alert>
          <AlertDescription className="text-xs">
            Khi đăng: bật nhãn <b>nội dung do AI tạo</b>, và nhãn <b>nội dung quảng cáo/thương mại</b> nếu gắn link sản phẩm.
          </AlertDescription>
        </Alert>
      </CardContent>
    </Card>
  );
}
