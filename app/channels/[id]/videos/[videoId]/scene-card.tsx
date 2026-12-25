'use client';
import { Camera, Copy, Download, ExternalLink, ImagePlus, Images, Loader2, Minus, Plus, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { copy, mediaUrl, seconds } from '@/app/client';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { Asset } from '@/lib/db';
import { FIT_LABELS, FITS, FPS, isFixedTiming, MOTION_LABELS, MOTIONS, PURPOSE_LABELS, type RefOutfitMode, type Scene, type Style, VIDEO_ZOOM_LABELS, VIDEO_ZOOMS, type VideoZoom } from '@/lib/draft';
import type { OutfitImageItem } from '@/lib/outfit-query';
import { buildDescribeOutfitPrompt, buildHookVideoPrompt, detectHookMotion, flowSeconds, fullOutfitTransferPrompt, fullTryOnPrompt, fullVideoPrompt, HOOK_MOTION_PRESETS, type HookMotionId, outfitSearchUrls, parseRestyle } from '@/lib/script';
import { cn } from '@/lib/utils';
import type { Char, Prod } from './editor';
import { OutfitPickerDialog } from './outfit-picker';

export function SceneCard({ index, scene, asset, assets, projectId, character, products, style, setting, outdoor, topic = '', hookOptions = [], busy, searchConnected = false, recentOutfits = [], usedRefByScene = {}, onRestyle, onUploadRefOutfit, onDescribeOutfit, onPickRemoteOutfit, onPickLocalOutfit, onChange, onRemove, onFiles }: {
  index: number; scene: Scene; asset?: Asset; assets: Record<string, Asset>; projectId: string;
  character?: Char; products: Prod[]; style: Style; setting: string; outdoor: boolean; topic?: string; hookOptions?: string[]; busy: boolean;
  searchConnected?: boolean;
  recentOutfits?: Asset[];
  usedRefByScene?: Record<string, number>;
  onRestyle?: (note?: string) => Promise<void>;
  onUploadRefOutfit?: (file: File) => Promise<void>;
  onDescribeOutfit?: (refOutfitId: string, mode: RefOutfitMode) => Promise<void>;
  onPickRemoteOutfit?: (item: OutfitImageItem, mode: RefOutfitMode, addToProduct?: boolean) => Promise<void>;
  onPickLocalOutfit?: (assetId: string, mode: RefOutfitMode) => Promise<void>;
  onChange: (p: Partial<Scene>) => void; onRemove: () => void; onFiles: (f: File[]) => void;
}) {
  const [over, setOver] = useState(false);
  const [ask, setAsk] = useState(false);
  const [restyleOpen, setRestyleOpen] = useState(false);
  const [restyleNote, setRestyleNote] = useState('');
  const [restyling, setRestyling] = useState(false);
  const [refBusy, setRefBusy] = useState(false);
  const [refOver, setRefOver] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [showSubText, setShowSubText] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const pickRef = useRef<HTMLInputElement>(null);

  async function runRestyle() {
    if (!onRestyle || restyling) return;
    setRestyling(true);
    try {
      await onRestyle(restyleNote);
      setRestyleNote('');
      setRestyleOpen(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setRestyling(false);
    }
  }

  async function handleRefUpload(file?: File) {
    if (!file || !onUploadRefOutfit || refBusy) return;
    setRefBusy(true);
    try {
      await onUploadRefOutfit(file);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setRefBusy(false);
    }
  }

  async function runDescribe(refId: string, mode: RefOutfitMode) {
    if (!onDescribeOutfit || refBusy) return;
    setRefBusy(true);
    try {
      await onDescribeOutfit(refId, mode);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setRefBusy(false);
    }
  }

  /** Dán câu trả lời của Gemini/ChatGPT khi không dùng key trong app: cập nhật giống nút "AI đọc ảnh viết chữ". */
  function applyDescribed(answer: string) {
    const parsed = parseRestyle(answer);
    if ('error' in parsed) return void toast.error(parsed.error);
    const r = parsed.result;
    onChange({
      text: r.onScreenText || scene.text, tag: r.tag ?? scene.tag, stylingNote: r.stylingNote, stylingSummary: r.stylingSummary,
      palette: r.palette ?? [], ...(r.videoPrompt && { videoPrompt: r.videoPrompt }),
    });
    toast.success(`Đã cập nhật chữ và prompt Cảnh ${index + 1} theo ảnh mẫu.`);
  }

  const clip = asset?.kind === 'video';
  const sec = scene.durationFrames / FPS;
  const setSec = (v: number) => onChange({ durationFrames: Math.round(Math.min(60, Math.max(0.5, v)) * FPS) });
  const fixed = isFixedTiming(style);
  const isRealPhoto = scene.mediaSource === 'real_photo';
  const primaryProduct = products[0];
  const masterAsset = character?.masterId ? assets[character.masterId] : undefined;
  const homeAsset = character?.homeId ? assets[character.homeId] : undefined;
  const refOutfitAsset = scene.refOutfitId ? assets[scene.refOutfitId] : undefined;
  const productRefs = (primaryProduct?.refIds ?? []).map((id) => assets[id]).filter(Boolean);
  const refs = [
    ...(character && !character.inFlow ? character.refIds : []), // đã cài trong Flow thì không cần tải ảnh nhân vật
    ...(scene.showsProduct ? products.flatMap((p) => p.refIds) : []),
  ].map((id) => assets[id]).filter(Boolean);
  const hasPrompts = !!scene.videoPrompt;
  const isContentLook = fixed && !isRealPhoto && scene.purpose === 'content';
  const isPureHomeHook = fixed && !isRealPhoto && scene.purpose === 'hook' && (style === 'showcase' || !scene.showsProduct);
  const showTryOn = fixed && !isRealPhoto && scene.purpose !== 'product' && (isContentLook || (!isPureHomeHook && scene.showsProduct && !!primaryProduct));
  const baseAsset = scene.purpose === 'hook' ? (homeAsset ?? masterAsset) : masterAsset;
  const useTransfer = isContentLook && !!refOutfitAsset;
  const refMode: RefOutfitMode = scene.refOutfitMode ?? 'shop';
  const describeMode: RefOutfitMode = productRefs.length > 0 ? refMode : 'shop'; // chưa có ảnh sản phẩm thì chỉ đọc ảnh mẫu, giống API
  const searchLinks = outfitSearchUrls(primaryProduct?.name || topic);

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
          {(asset || scene.assetId) && (
            <div className="flex gap-1.5">
              <Button variant="outline" size="sm" className="min-w-0 flex-1 px-2" disabled={busy} onClick={() => pick.current?.click()}>
                <RefreshCw className="size-3.5" /> Đổi
              </Button>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button type="button" variant="outline" size="icon-sm" disabled={busy}
                    aria-label={`Xóa ${clip ? 'video' : 'ảnh'} khỏi cảnh ${index + 1}`}
                    className="shrink-0 text-muted-foreground hover:border-destructive/50 hover:text-destructive"
                    onClick={() => {
                      onChange({ assetId: null });
                      toast.success(`Đã xóa ${clip ? 'video' : 'ảnh'} khỏi Cảnh ${index + 1}.`);
                    }}>
                    <X className="size-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Xóa {clip ? 'video' : 'ảnh'} khỏi cảnh (giữ lại prompt)</TooltipContent>
              </Tooltip>
            </div>
          )}
          <input ref={pick} type="file" accept="image/*,video/*" className="hidden"
            onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
        </div>

        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-semibold">Cảnh {index + 1}</Badge>
            <Badge variant="secondary">{PURPOSE_LABELS[scene.purpose]}</Badge>
            {isRealPhoto && <Badge variant="outline" className="gap-1"><Camera className="size-3" /> Ảnh/clip thật</Badge>}
            <div className="ml-auto flex items-center gap-1" role="group" aria-label={`Thời lượng cảnh ${index + 1}`}>
              <Button variant="outline" size="icon-sm" aria-label="Ngắn hơn" onClick={() => setSec(sec - 0.5)}><Minus /></Button>
              <span className="w-16 text-center text-sm tabular-nums">{seconds(scene.durationFrames)}</span>
              <Button variant="outline" size="icon-sm" aria-label="Dài hơn" onClick={() => setSec(sec + 0.5)}><Plus /></Button>
            </div>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="Xóa cảnh"
                  onClick={() => (scene.videoPrompt || asset ? setAsk(true) : onRemove())}><Trash2 /></Button>
              </TooltipTrigger>
              <TooltipContent>Xóa cảnh</TooltipContent>
            </Tooltip>
            <AlertDialog open={ask} onOpenChange={setAsk}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Xóa cảnh {index + 1}?</AlertDialogTitle>
                  <AlertDialogDescription>Prompt của cảnh này sẽ mất. Clip vẫn nằm trong thư viện của kênh.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Giữ lại</AlertDialogCancel>
                  <AlertDialogAction onClick={onRemove}>Xóa cảnh</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>

          {asset && (
            <div className="flex flex-wrap gap-2">
              {clip ? (
                <Select value={scene.videoZoom ?? 'auto'} onValueChange={(v) => onChange({ videoZoom: v as VideoZoom })}>
                  <SelectTrigger size="sm" aria-label="Hiệu ứng zoom"><SelectValue /></SelectTrigger>
                  <SelectContent>{VIDEO_ZOOMS.map((z) => <SelectItem key={z} value={z}>{VIDEO_ZOOM_LABELS[z]}</SelectItem>)}</SelectContent>
                </Select>
              ) : (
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

          <div className={cn('grid gap-2', fixed && scene.purpose === 'content' && 'sm:grid-cols-[minmax(0,1fr)_150px]')}>
            <div className="space-y-1">
              <Label htmlFor={`scene-text-${scene.id}`} className="text-xs text-muted-foreground">
                {scene.purpose === 'hook' ? 'Chữ mở đầu (đặt từ nổi bật trong *dấu sao*)' : 'Chữ trên màn hình'}
              </Label>
              <Input id={`scene-text-${scene.id}`} value={scene.text} maxLength={300} className="h-8 text-sm"
                placeholder="Để trống nếu không hiện chữ ở cảnh này"
                onChange={(e) => onChange({ text: e.target.value })} />
              {scene.purpose === 'hook' && hookOptions.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] text-muted-foreground">Đổi hook:</span>
                  {hookOptions.map((opt) => {
                    const active = scene.text.trim() === opt.trim();
                    return (
                      <button key={opt} type="button" onClick={() => onChange({ text: opt })}
                        className={cn('rounded-full border px-2.5 py-0.5 text-left text-xs transition-colors',
                          active ? 'border-primary bg-primary/10 font-medium text-primary' : 'border-border bg-background text-muted-foreground hover:border-primary/60 hover:text-foreground')}>
                        {opt.replace(/\*/g, '')}
                      </button>
                    );
                  })}
                </div>
              )}
              {fixed && scene.purpose === 'hook' && sec >= 3.5 && (
                showSubText || scene.subText ? (
                  <div className="flex items-center gap-1.5 pt-1">
                    <Input id={`scene-subtext-${scene.id}`} value={scene.subText} maxLength={120} className="h-7 flex-1 text-xs"
                      placeholder="Chữ bồi nửa sau hook (~1,8s, không bắt buộc). VD: Đúng, nhưng chưa đủ"
                      onChange={(e) => onChange({ subText: e.target.value })} />
                    <Button type="button" variant="ghost" size="icon-sm" aria-label="Bỏ chữ bồi"
                      className="size-7 shrink-0 text-muted-foreground hover:text-destructive"
                      onClick={() => { onChange({ subText: '' }); setShowSubText(false); }}>
                      <X className="size-3.5" />
                    </Button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setShowSubText(true)}
                    className="pt-0.5 text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
                    + Thêm chữ bồi nửa sau hook (không bắt buộc)
                  </button>
                )
              )}
            </div>
            {fixed && scene.purpose === 'content' && (
              <div className="space-y-1">
                <Label htmlFor={`scene-tag-${scene.id}`} className="text-xs text-muted-foreground">Nhãn cạnh hông</Label>
                <Input id={`scene-tag-${scene.id}`} value={scene.tag} maxLength={40} className="h-8 text-sm"
                  placeholder="VD: XUÂN, TẾT…"
                  onChange={(e) => onChange({ tag: e.target.value })} />
              </div>
            )}
          </div>

          {(scene.stylingSummary || scene.palette.length > 0 || onRestyle || (isContentLook && onPickRemoteOutfit)) && (
            <div className="space-y-2 rounded-lg border bg-muted/30 px-2.5 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                {scene.palette.length > 0 && (
                  <span className="flex shrink-0 items-center gap-1" title={`Bảng màu: ${scene.palette.join(', ')}`}>
                    {scene.palette.map((hex, idx) => (
                      <span key={`${hex}-${idx}`} className="size-3.5 rounded-full border border-black/15 shadow-2xs" style={{ backgroundColor: hex }} />
                    ))}
                  </span>
                )}
                <p className="min-w-0 flex-1 text-foreground/90">
                  {scene.stylingSummary || 'Chưa có tóm tắt outfit cho cảnh này.'}
                </p>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  {isContentLook && onPickRemoteOutfit && (
                    <Button type="button" variant={refOutfitAsset ? 'secondary' : 'outline'} size="sm" disabled={refBusy}
                      className="h-7 shrink-0 px-2 text-xs"
                      onClick={() => setPickerOpen(true)}>
                      <Images className="size-3.5" /> {refOutfitAsset ? 'Đổi ảnh Pinterest' : 'Chọn ảnh Pinterest'}
                    </Button>
                  )}
                  {onRestyle && (
                    <Button type="button" variant="outline" size="sm" disabled={restyling}
                      className="h-7 shrink-0 px-2 text-xs"
                      onClick={() => setRestyleOpen((v) => !v)}>
                      {restyling ? <><Loader2 className="size-3.5 animate-spin" /> Đang phối lại…</> : <><Sparkles className="size-3.5" /> Đổi outfit</>}
                    </Button>
                  )}
                </div>
              </div>
              {restyleOpen && onRestyle && (
                <form className="flex flex-wrap items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); runRestyle(); }}>
                  <Input value={restyleNote} maxLength={200} disabled={restyling} className="h-8 min-w-[200px] flex-1 bg-background text-xs"
                    placeholder="Muốn kiểu gì? VD: sang hơn, váy lụa + boots cao cổ… (để trống để AI tự chọn)"
                    onChange={(e) => setRestyleNote(e.target.value)} />
                  <Button type="submit" size="sm" disabled={restyling} className="h-8 px-3 text-xs">
                    {restyling ? <Loader2 className="size-3.5 animate-spin" /> : 'Phối lại'}
                  </Button>
                </form>
              )}
            </div>
          )}

          {isRealPhoto && !asset && (
            <div className="rounded-lg border border-dashed bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              Cảnh cận chất vải thật: thả trực tiếp <b>ảnh hoặc clip quay cận sản phẩm</b> vào ô bên trái để không tốn credit Flow và giữ đúng chất liệu thật.
            </div>
          )}

          {hasPrompts && (
            <details className="rounded-lg bg-muted/60" open={!asset && !isRealPhoto}>
              <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
                {isRealPhoto ? 'Hoặc tạo clip cảnh này ở Google Flow (không bắt buộc)' : 'Tạo clip cho cảnh này ở Google Flow'}
              </summary>
              <div className="space-y-4 px-3 pb-3">
                {isPureHomeHook && (
                  <div className="space-y-1.5 rounded-md border bg-background/70 p-2.5">
                    <p className="text-xs font-medium">1. Ảnh khung đầu (Start Frame) — dùng lại Ảnh ở nhà Model Off-Duty (croptop + quần short ôm khoe dáng)</p>
                    {homeAsset ? (
                      <div className="flex items-center gap-2.5">
                        <ThumbDownload asset={homeAsset} />
                        <p className="text-xs text-muted-foreground">Tải ảnh này rồi đưa thẳng vào mục <b>Frames to Video</b> của Flow.</p>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Chưa lưu Ảnh ở nhà Model Off-Duty. Vào mục{' '}
                        <Link href={`/channels/${projectId}/characters`} className="font-medium text-primary underline">Nhân vật</Link>{' '}
                        để tạo một lần và tái sử dụng cho mọi video.
                      </p>
                    )}
                  </div>
                )}

                {showTryOn && (
                  <div className="space-y-2.5 rounded-md border bg-background/70 p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-medium">
                        {scene.purpose === 'hook'
                          ? '1. Ghép món chính theo kiểu Model Off-Duty (ghép quần short ôm khoe chân / áo hai dây croptop, tóc kẹp lơi)'
                          : useTransfer
                          ? `1. Chép nguyên outfit từ ảnh mẫu sang nhân vật (${refMode === 'shop' ? '2 ảnh' : '3 ảnh'})`
                          : '1. Tạo ảnh khung đầu cho bản phối (thả ảnh mẫu Shop/Pinterest hoặc ghép bằng chữ)'}
                      </p>
                      {useTransfer ? (
                        <Button size="sm" variant="default" className="h-7 px-2.5 text-xs"
                          onClick={() => copy(fullOutfitTransferPrompt(refMode, primaryProduct, { outdoorSetting: outdoor ? setting : '' }), `prompt chép outfit (${refMode === 'shop' ? '2 ảnh' : '3 ảnh'})`)}>
                          <Copy className="size-3.5" /> Copy prompt chép outfit ({refMode === 'shop' ? '2 ảnh' : '3 ảnh'})
                        </Button>
                      ) : primaryProduct ? (
                        <Button size="sm" variant="secondary" className="h-7 px-2.5 text-xs"
                          onClick={() => copy(fullTryOnPrompt(primaryProduct, scene.stylingNote.trim() || scene.stylingSummary.trim(), { outdoorSetting: outdoor ? setting : '', atHome: scene.purpose === 'hook' }), 'prompt ghép đồ')}>
                          <Copy className="size-3.5" /> Copy prompt ghép đồ
                        </Button>
                      ) : null}
                    </div>

                    {isContentLook && refOutfitAsset && (
                      <div className="flex flex-wrap items-center gap-1.5 rounded-md bg-muted/60 p-1.5 text-[11px]">
                        <button type="button"
                          onClick={() => onChange({ refOutfitMode: 'shop' })}
                          className={cn('rounded px-2 py-1 transition-colors',
                            refMode === 'shop' ? 'bg-background font-medium text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground')}>
                          Ảnh mẫu của shop (2 ảnh)
                        </button>
                        <button type="button"
                          onClick={() => onChange({ refOutfitMode: 'inspo' })}
                          className={cn('rounded px-2 py-1 transition-colors',
                            refMode === 'inspo' ? 'bg-background font-medium text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground')}>
                          Ảnh Pinterest / shop khác (3 ảnh)
                        </button>
                        {onDescribeOutfit && (
                          <Button type="button" variant="outline" size="sm" disabled={refBusy}
                            className="ml-auto h-6 px-2 text-[11px]"
                            onClick={() => runDescribe(refOutfitAsset.id, refMode)}>
                            {refBusy ? <><Loader2 className="size-3 animate-spin" /> Đang đọc ảnh…</> : <><Sparkles className="size-3" /> AI đọc ảnh viết chữ</>}
                          </Button>
                        )}
                        <div className="flex w-full flex-wrap items-center gap-1.5">
                          <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-[11px]"
                            onClick={() => copy(buildDescribeOutfitPrompt({ topic, mode: describeMode, setting, product: primaryProduct }), 'lệnh đọc ảnh mẫu')}>
                            <Copy className="size-3" /> Copy lệnh đọc ảnh
                          </Button>
                          <Input value="" onChange={() => {}} className="h-7 min-w-40 flex-1 bg-background text-[11px]"
                            aria-label={`Dán kết quả đọc ảnh mẫu cảnh ${index + 1}`}
                            placeholder="Dán câu trả lời của Gemini/ChatGPT vào đây"
                            onPaste={(e) => { e.preventDefault(); applyDescribed(e.clipboardData.getData('text')); }} />
                          <p className="w-full text-muted-foreground">
                            Không dùng key trong app: dán lệnh vào Gemini/ChatGPT kèm {describeMode === 'inspo' ? 'ảnh sản phẩm trước, ảnh mẫu sau' : 'ảnh mẫu'}, rồi dán câu trả lời vào ô trên.
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-start gap-3">
                      <div className="space-y-1">
                        <p className="text-[11px] text-muted-foreground">Image 1 ({scene.purpose === 'hook' ? 'Ảnh Base mở đầu' : 'Ảnh Master'})</p>
                        {baseAsset ? (
                          <ThumbDownload asset={baseAsset} />
                        ) : (
                          <Link href={`/channels/${projectId}/characters`}
                            className="inline-flex h-14 items-center rounded-md border border-dashed px-2 text-[11px] text-primary underline">
                            Thêm ảnh ở mục Nhân vật
                          </Link>
                        )}
                      </div>

                      {(!useTransfer || refMode === 'inspo') && primaryProduct && (
                        <div className="space-y-1">
                          <p className="text-[11px] text-muted-foreground">Image 2 ({primaryProduct.name})</p>
                          {productRefs.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {productRefs.map((a) => <ThumbDownload key={a.id} asset={a} />)}
                            </div>
                          ) : (
                            <Link href={`/channels/${projectId}/products`}
                              className="inline-flex h-14 items-center rounded-md border border-dashed px-2 text-[11px] text-primary underline">
                              Thêm ảnh sản phẩm
                            </Link>
                          )}
                        </div>
                      )}

                      {isContentLook && (
                        <div className="space-y-1">
                          <p className="text-[11px] text-muted-foreground">
                            {useTransfer
                              ? (refMode === 'shop' ? 'Image 2 (Ảnh mẫu shop)' : 'Image 3 (Ảnh mẫu Pinterest)')
                              : 'Ảnh outfit mẫu (Shop / Pinterest)'}
                          </p>
                          <div className="flex items-center gap-1.5">
                            {refOutfitAsset ? (
                              <div className="relative">
                                <ThumbDownload asset={refOutfitAsset} />
                                <button type="button" aria-label="Bỏ ảnh outfit mẫu"
                                  onClick={() => onChange({ refOutfitId: null })}
                                  className="absolute -top-1.5 -right-1.5 rounded-full bg-black/75 p-0.5 text-white hover:bg-black">
                                  <X className="size-3" />
                                </button>
                              </div>
                            ) : (
                              <div
                                onDragOver={(e) => { e.preventDefault(); setRefOver(true); }}
                                onDragLeave={() => setRefOver(false)}
                                onDrop={(e) => { e.preventDefault(); setRefOver(false); handleRefUpload(e.dataTransfer.files[0]); }}
                                onClick={() => !refBusy && pickRef.current?.click()}
                                role="button" tabIndex={0}
                                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') pickRef.current?.click(); }}
                                className={cn('flex h-14 cursor-pointer flex-col items-center justify-center rounded-md border border-dashed px-2.5 text-center text-[11px] text-muted-foreground transition-colors hover:border-primary hover:text-primary',
                                  refOver && 'border-primary bg-accent text-primary',
                                  refBusy && 'pointer-events-none opacity-60')}>
                                {refBusy ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
                                <span>{refBusy ? 'Đang tải…' : 'Thả ảnh mẫu'}</span>
                              </div>
                            )}
                            {refOutfitAsset && (
                              <div className="flex flex-col gap-1">
                                {onPickRemoteOutfit && (
                                  <Button type="button" variant="outline" size="sm" disabled={refBusy} className="h-7 px-2 text-[11px]"
                                    onClick={() => setPickerOpen(true)}>
                                    <Images className="size-3" /> Đổi Pinterest
                                  </Button>
                                )}
                                <Button type="button" variant="ghost" size="sm" disabled={refBusy} className="h-6 px-2 text-[11px]"
                                  onClick={() => pickRef.current?.click()}>
                                  Tải ảnh máy
                                </Button>
                              </div>
                            )}
                            <input ref={pickRef} type="file" accept="image/*" className="hidden"
                              onChange={(e) => { handleRefUpload(e.target.files?.[0]); e.target.value = ''; }} />
                          </div>
                        </div>
                      )}
                    </div>

                    {isContentLook && !refOutfitAsset && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                        {onPickRemoteOutfit && (
                          <Button type="button" variant="secondary" size="sm" disabled={refBusy}
                            className="h-7 px-2.5 text-xs"
                            onClick={() => setPickerOpen(true)}>
                            <Images className="size-3.5" /> Gợi ý ảnh Pinterest / Sản phẩm
                          </Button>
                        )}
                        <span className="hidden sm:inline">hoặc mở ngoài:</span>
                        <a href={searchLinks.pinterest} target="_blank" rel="noreferrer"
                          className="inline-flex items-center gap-0.5 font-medium text-primary underline">
                          Pinterest <ExternalLink className="size-3" />
                        </a>
                        <a href={searchLinks.google} target="_blank" rel="noreferrer"
                          className="inline-flex items-center gap-0.5 font-medium text-primary underline">
                          Google Ảnh <ExternalLink className="size-3" />
                        </a>
                        {productRefs.length > 0 && (
                          <button type="button" disabled={refBusy}
                            onClick={() => {
                              const id = productRefs[0].id;
                              onChange({ refOutfitId: id, refOutfitMode: 'shop' });
                              if (onDescribeOutfit) runDescribe(id, 'shop');
                            }}
                            className="ml-auto font-medium text-primary underline disabled:opacity-50">
                            Dùng luôn ảnh sản phẩm làm ảnh mẫu shop
                          </button>
                        )}
                      </div>
                    )}

                    {!useTransfer && (
                      <div className="space-y-1">
                        <Label htmlFor={`styling-${scene.id}`} className="text-[11px] text-muted-foreground">
                          Ghi chú phối kèm cho ảnh ghép (tiếng Anh: quần/váy, giày, túi, kiểu tóc)
                        </Label>
                        <Input id={`styling-${scene.id}`} value={scene.stylingNote} maxLength={1000} className="h-8 bg-background text-xs"
                          placeholder="Ví dụ: paired with cream pleated skirt, burgundy Mary Jane shoes, half-up hair"
                          onChange={(e) => onChange({ stylingNote: e.target.value })} />
                      </div>
                    )}
                  </div>
                )}

                {!fixed && refs.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium">1. Đính kèm các ảnh này trong Flow (bấm để tải về)</p>
                    <div className="flex flex-wrap gap-2">
                      {refs.map((a) => <ThumbDownload key={a.id} asset={a} />)}
                    </div>
                  </div>
                )}

                {fixed && scene.purpose === 'product' && productRefs.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium">1. Ảnh sản phẩm để đính kèm làm Start Frame</p>
                    <div className="flex flex-wrap gap-2">
                      {productRefs.map((a) => <ThumbDownload key={a.id} asset={a} />)}
                    </div>
                  </div>
                )}

                {fixed && scene.purpose === 'hook' && !isRealPhoto && (() => {
                  const activeHook = scene.hookMotion ?? detectHookMotion(scene.videoPrompt);
                  const visiblePresets = HOOK_MOTION_PRESETS.filter((p) => !p.looksOnly || style === 'looks');
                  const activePreset = visiblePresets.find((p) => p.id === activeHook);
                  return (
                    <div className="space-y-1.5 rounded-md border bg-background/70 p-2.5">
                      <p className="text-xs font-medium">Chuyển động mở đầu phong cách Stylist (1 hành động vật lý mượt)</p>
                      <div className="flex flex-wrap gap-1.5">
                        {visiblePresets.map((p) => {
                          const active = activeHook === p.id;
                          return (
                            <Tooltip key={p.id}>
                              <TooltipTrigger asChild>
                                <Button type="button" variant={active ? 'default' : 'outline'} size="sm" aria-pressed={active}
                                  className="h-7 px-2.5 text-xs"
                                  onClick={() => {
                                    const prompt = buildHookVideoPrompt(p.id as HookMotionId, {
                                      style,
                                      setting,
                                      productName: primaryProduct?.name,
                                      stylingNote: scene.stylingNote,
                                      seconds: sec,
                                    });
                                    onChange({ videoPrompt: prompt, hookMotion: p.id });
                                    toast.success(`Đã đổi chuyển động mở đầu sang "${p.label}".`);
                                  }}>
                                  {p.label}
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>{p.hint}</TooltipContent>
                            </Tooltip>
                          );
                        })}
                      </div>
                      {activePreset && (
                        <p className="text-[11px] text-muted-foreground">
                          Đang chọn: <span className="font-medium text-foreground">{activePreset.label}</span> — {activePreset.hint}
                        </p>
                      )}
                    </div>
                  );
                })()}

                <PromptBlock label={`${fixed || refs.length ? 2 : 1}. Prompt video${fixed ? ' (chế độ Frames to Video)' : ''}`} note={[
                  !asset && (sec < flowSeconds(sec)
                    ? `Trong Flow chọn clip ${flowSeconds(sec)} giây — app tự cắt bỏ 0,5–0,8s khởi động đơ ở đầu và lấy đoạn chuyển động mượt (${seconds(scene.durationFrames)}).`
                    : `Trong Flow chọn độ dài clip ${flowSeconds(sec)} giây (cảnh này cần ${seconds(scene.durationFrames)}).`),
                  character?.inFlow && scene.purpose !== 'product' && `Chọn nhân vật ${character.name} đã cài trong Flow (kèm Start Frame để giữ chuẩn khuôn mặt).`,
                  'Khi copy, app tự thêm khóa khung hình Sunlit Atelier, quán tính vật lý vải/tóc, tỉ lệ 9:16' + (!isPureHomeHook && scene.showsProduct && products.length > 0 ? ' và bảo toàn chi tiết sản phẩm.' : '.'),
                  'Tạo xong, tải clip về rồi thả vào ô bên trái.',
                ].filter(Boolean).join(' ')}
                  value={scene.videoPrompt} onChange={(v) => onChange({ videoPrompt: v })}
                  onCopy={() => copy(fullVideoPrompt(scene, character, products, style, setting), 'prompt video')} />
              </div>
            </details>
          )}
        </div>
      </div>

      {isContentLook && onPickRemoteOutfit && onPickLocalOutfit && (
        <OutfitPickerDialog
          open={pickerOpen}
          onOpenChange={setPickerOpen}
          sceneIndex={index}
          scene={scene}
          product={primaryProduct}
          topic={topic}
          searchConnected={searchConnected}
          recentOutfits={recentOutfits}
          usedRefByScene={usedRefByScene}
          onPickRemote={onPickRemoteOutfit}
          onPickLocal={onPickLocalOutfit}
        />
      )}
    </li>
  );
}

function ThumbDownload({ asset }: { asset: Asset }) {
  return (
    <a href={`${mediaUrl(asset.path)}?download=${encodeURIComponent(asset.file_name)}`} title={`Tải ${asset.file_name}`}
      className="group relative block size-14 overflow-hidden rounded-md border bg-background">
      {/* eslint-disable-next-line @next/next/no-img-element -- ảnh nhỏ phục vụ từ máy */}
      {asset.thumb_path && <img src={mediaUrl(asset.thumb_path)} alt={asset.file_name} className="h-full w-full object-cover" />}
      <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-white opacity-0 group-hover:opacity-100">
        <Download className="size-4" />
      </span>
    </a>
  );
}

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
