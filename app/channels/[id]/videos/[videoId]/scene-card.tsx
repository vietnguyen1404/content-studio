'use client';
import { Copy, Download, ImagePlus, Minus, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { copy, mediaUrl, seconds } from '@/app/client';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { Asset } from '@/lib/db';
import { FIT_LABELS, FITS, FPS, MOTION_LABELS, MOTIONS, PURPOSE_LABELS, type Scene, type Style } from '@/lib/draft';
import { fullVideoPrompt } from '@/lib/script';
import { cn } from '@/lib/utils';
import type { Char, Prod } from './editor';

export function SceneCard({ index, scene, asset, assets, character, products, style, busy, onChange, onRemove, onFiles }: {
  index: number; scene: Scene; asset?: Asset; assets: Record<string, Asset>; character?: Char; products: Prod[]; style: Style; busy: boolean;
  onChange: (p: Partial<Scene>) => void; onRemove: () => void; onFiles: (f: File[]) => void;
}) {
  const [over, setOver] = useState(false);
  const [ask, setAsk] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const clip = asset?.kind === 'video';
  const sec = scene.durationFrames / FPS;
  const setSec = (v: number) => onChange({ durationFrames: Math.round(Math.min(60, Math.max(0.5, v)) * FPS) });
  const refs = [
    ...(character && !character.inFlow ? character.refIds : []), // đã cài trong Flow thì không cần tải ảnh nhân vật
    ...(scene.showsProduct ? products.flatMap((p) => p.refIds) : []),
  ].map((id) => assets[id]).filter(Boolean);
  const hasPrompts = !!scene.videoPrompt;

  return (
    <li className="rounded-xl border bg-card p-4 shadow-xs">
      <div className="flex gap-4">
        {/* Ô ảnh: thả vào hoặc bấm để chọn */}
        <div
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy) onFiles([...e.dataTransfer.files]); }}
          className="w-28 shrink-0 space-y-2 sm:w-32">
          <button type="button" disabled={busy} onClick={() => pick.current?.click()}
            aria-label={asset ? `Đổi clip cảnh ${index + 1}` : `Thêm clip cho cảnh ${index + 1}`}
            className={cn('relative flex aspect-[9/16] w-full flex-col items-center justify-center gap-1 overflow-hidden rounded-lg border-2 text-xs transition-colors',
              asset ? 'border-transparent' : 'border-dashed text-muted-foreground hover:border-primary hover:text-primary',
              over && 'border-primary bg-accent')}>
            {asset?.thumb_path ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element -- ảnh nhỏ phục vụ từ máy */}
                <img src={mediaUrl(asset.thumb_path)} alt={asset.file_name} className="absolute inset-0 h-full w-full object-cover" />
                {clip && <Badge className="absolute bottom-1 left-1">▶ Clip</Badge>}
              </>
            ) : (
              <>
                <ImagePlus className="size-6" />
                <span className="px-2 text-center">Thả clip vào đây</span>
              </>
            )}
          </button>
          {asset && (
            <Button variant="outline" size="sm" className="w-full" disabled={busy} onClick={() => pick.current?.click()}>
              <RefreshCw /> Đổi
            </Button>
          )}
          <input ref={pick} type="file" accept="image/*,video/*" className="hidden"
            onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
        </div>

        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-semibold">Cảnh {index + 1}</Badge>
            <Badge variant="secondary">{PURPOSE_LABELS[scene.purpose]}</Badge>
            <div className="ml-auto flex items-center gap-1" role="group" aria-label={`Thời lượng cảnh ${index + 1}`}>
              <Button variant="outline" size="icon-sm" aria-label="Ngắn hơn" onClick={() => setSec(sec - 0.5)}><Minus /></Button>
              <span className="w-16 text-center text-sm tabular-nums">{seconds(scene.durationFrames)}</span>
              <Button variant="outline" size="icon-sm" aria-label="Dài hơn" onClick={() => setSec(sec + 0.5)}><Plus /></Button>
            </div>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="Xóa cảnh"
                  onClick={() => (scene.text || scene.videoPrompt || asset ? setAsk(true) : onRemove())}><Trash2 /></Button>
              </TooltipTrigger>
              <TooltipContent>Xóa cảnh</TooltipContent>
            </Tooltip>
            <AlertDialog open={ask} onOpenChange={setAsk}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Xóa cảnh {index + 1}?</AlertDialogTitle>
                  <AlertDialogDescription>Chữ và prompt của cảnh này sẽ mất. Clip vẫn nằm trong thư viện của kênh.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Giữ lại</AlertDialogCancel>
                  <AlertDialogAction onClick={onRemove}>Xóa cảnh</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`text-${scene.id}`} className="text-xs text-muted-foreground">Chữ trên màn hình</Label>
            <Textarea id={`text-${scene.id}`} rows={2} maxLength={300} value={scene.text} className="text-base"
              placeholder="Có thể bỏ trống. Đặt từ trong *dấu sao* để tô vàng" onChange={(e) => onChange({ text: e.target.value })} />
          </div>

          {asset && (
            <div className="flex flex-wrap gap-2">
              {!clip && (
                <Select value={scene.motion} onValueChange={(v) => onChange({ motion: v as Scene['motion'] })}>
                  <SelectTrigger size="sm" aria-label="Chuyển động"><SelectValue /></SelectTrigger>
                  <SelectContent>{MOTIONS.map((m) => <SelectItem key={m} value={m}>{MOTION_LABELS[m]}</SelectItem>)}</SelectContent>
                </Select>
              )}
              <Select value={scene.fit} onValueChange={(v) => onChange({ fit: v as Scene['fit'] })}>
                <SelectTrigger size="sm" aria-label="Cách đặt vào khung"><SelectValue /></SelectTrigger>
                <SelectContent>{FITS.map((f) => <SelectItem key={f} value={f}>{FIT_LABELS[f]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}

          {hasPrompts && (
            <details className="rounded-lg bg-muted/60" open={!asset}>
              <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Tạo clip cho cảnh này ở Google Flow</summary>
              <div className="space-y-4 px-3 pb-3">
                {refs.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium">1. Đính kèm các ảnh này trong Flow (bấm để tải về)</p>
                    <div className="flex flex-wrap gap-2">
                      {refs.map((a) => (
                        <a key={a.id} href={`${mediaUrl(a.path)}?download=${encodeURIComponent(a.file_name)}`} title={`Tải ${a.file_name}`}
                          className="group relative size-14 overflow-hidden rounded-md border bg-background">
                          {/* eslint-disable-next-line @next/next/no-img-element -- ảnh nhỏ phục vụ từ máy */}
                          {a.thumb_path && <img src={mediaUrl(a.thumb_path)} alt={a.file_name} className="h-full w-full object-cover" />}
                          <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-white opacity-0 group-hover:opacity-100">
                            <Download className="size-4" />
                          </span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
                <PromptBlock label={`${refs.length ? 2 : 1}. Prompt video`} note={[
                  !asset && `Trong Flow chọn độ dài clip ${flowSeconds(sec)} giây (cảnh này cần ${seconds(scene.durationFrames)}).`,
                  character?.inFlow && `Chọn nhân vật ${character.name} đã cài trong Flow.`,
                  'Khi copy, app tự thêm yêu cầu người thật, video dọc 9:16' + (scene.showsProduct && products.length > 0 ? ' và mặc đúng sản phẩm.' : '.'),
                  'Tạo xong, tải clip về rồi thả vào ô bên trái.',
                ].filter(Boolean).join(' ')}
                  value={scene.videoPrompt} onChange={(v) => onChange({ videoPrompt: v })}
                  onCopy={() => copy(fullVideoPrompt(scene, character, products, style), 'prompt video')} />
              </div>
            </details>
          )}
        </div>
      </div>
    </li>
  );
}

/** Độ dài clip Flow cho chọn (4/6/8 giây): lấy mức nhỏ nhất đủ dài cho cảnh, tối đa 8. */
const flowSeconds = (sec: number) => [4, 6, 8].find((s) => s >= sec) ?? 8;

function PromptBlock({ label, note, value, onChange, onCopy }: {
  label: string; note?: string; value: string; onChange: (v: string) => void; onCopy: () => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium">{label}</p>
        <Button size="sm" onClick={onCopy}><Copy /> Copy</Button>
      </div>
      <Textarea rows={3} value={value} onChange={(e) => onChange(e.target.value)} className="bg-background text-sm" aria-label={label} />
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}
