'use client';
import { Copy, ExternalLink, ImagePlus, Loader2, MessageSquareText, Sparkles, X } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { api, copy, mediaUrl } from '@/app/client';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { Asset } from '@/lib/db';
import { type Draft, isFixedTiming, isMotionDance, maxLookRefs, STYLE_LABELS, STYLES, type Style } from '@/lib/draft';
import { pinterestUrl } from '@/lib/outfit-query';
import {
  applyScript, buildScriptPrompt,
  parseScript, type Script,
} from '@/lib/script';
import { type Char, type Prod, Step } from './editor';
import { ProductPicker } from './product-picker';

const NONE = 'none';
const LENGTHS = [12, 15, 18];

export function ScriptCard({ projectId, videoId, channel, draft, aiConnected, characters, products, assets, recentLooks, onChange, onTitle, onUploadOutfit, getDraft }: {
  projectId: string; videoId: string; channel: string; draft: Draft; aiConnected: boolean; characters: Char[]; products: Prod[]; assets: Record<string, Asset>; recentLooks: string[];
  onChange: (p: Partial<Draft>) => void; onTitle: (t: string) => void; onUploadOutfit: (file: File) => Promise<Asset>; getDraft: () => Draft;
}) {
  const motion = isMotionDance(draft);
  const [seconds, setSeconds] = useState(() => (isFixedTiming(draft.style) ? 10 : 15));
  const [writing, setWriting] = useState(false);
  const [confirm, setConfirm] = useState<null | (() => void)>(null);
  const [pasted, setPasted] = useState('');

  const characterId = draft.characterId ?? characters[0]?.id ?? null;
  const character = characters.find((c) => c.id === characterId);
  const byId = new Map(products.map((p) => [p.id, p]));
  const chosen = draft.productIds.map((id) => byId.get(id)).filter((p): p is Prod => !!p);
  const readyTopic = draft.topic.trim().length >= 3;
  const brand = chosen[0]?.brand;
  const productRefIds = chosen[0]?.refIds ?? [];
  const lookRefIds = draft.lookRefIds.slice(0, maxLookRefs(draft.style));

  function apply(s: Script) {
    const go = () => {
      onChange({
        ...applyScript({ ...getDraft(), multiScene: false }, s, { brand, productRefIds }),
        multiScene: false,
        characterId,
      });
      onTitle(s.title);
      toast.success(`Đã tạo xong kịch bản ${s.scenes.length} cảnh.`);
    };
    if (getDraft().scenes.length) setConfirm(() => go);
    else go();
  }

  /** Thay mọi cảnh hiện có bằng một cảnh nhảy trống (editor tự tạo cảnh khi nhận `style`). */
  function resetToDance() {
    const go = () => onChange({ style: 'dance', scenes: [], textClips: [], textAuto: true, ctaText: '', hookOptions: [] });
    if (getDraft().scenes.length) setConfirm(() => go);
    else go();
  }

  async function write() {
    setWriting(true);
    try {
      apply(await api<Script>(`/api/videos/${videoId}/script`, 'POST', {
        topic: draft.topic, style: draft.style, setting: draft.setting, multiScene: false, seconds, characterId, productIds: draft.productIds, lookRefIds,
      }));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setWriting(false);
    }
  }

  function applyPasted() {
    const r = parseScript(pasted);
    if ('error' in r) return toast.error(r.error);
    apply(r.script);
    setPasted('');
  }

  const chatPrompt = () => buildScriptPrompt({
    topic: draft.topic, style: draft.style, setting: draft.setting, multiScene: false, seconds, channel, character, products: chosen, recentLooks, forChat: true,
    productImage: productRefIds.length > 0, lookRefs: lookRefIds.length,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Step n={1} /> {motion ? 'Chọn outfit cho video nhảy' : 'Viết kịch bản'}</CardTitle>
        <CardDescription>
          {motion ? 'Chọn sản phẩm hoặc ảnh outfit mẫu là xong. Động tác lấy từ video dance mẫu nên không cần kịch bản.' : 'Nhập chủ đề và chọn sản phẩm — AI tự lo toàn bộ hook phản biện giữ chân, 3 bản phối nâng tầm, chữ trên màn hình và khóa nguyên nền phòng nhân vật.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!motion && <div className="space-y-2">
          <Label htmlFor="topic">Chủ đề / Bài toán trang phục</Label>
          <Textarea id="topic" rows={2} value={draft.topic} maxLength={500} className="text-base"
            placeholder="Ví dụ: áo babydoll trắng mặc sao không giống bầu, hoặc blazer nâu mặc đi tất niên"
            onChange={(e) => onChange({ topic: e.target.value })} />
        </div>}

        <ProductPicker projectId={projectId} products={products} selectedIds={draft.productIds} assets={assets}
          onChange={(productIds) => onChange({ productIds })} />

        <div className={isFixedTiming(draft.style) || motion ? 'grid gap-3 sm:grid-cols-2' : 'grid gap-3 sm:grid-cols-3'}>
          <div className="space-y-1.5">
            <Label>Kiểu video</Label>
            <Select value={draft.style} onValueChange={(v) => {
              const next = v as Style;
              onChange({ style: next, multiScene: false });
              if (isFixedTiming(next)) setSeconds(10);
              else if (!LENGTHS.includes(seconds)) setSeconds(15);
            }}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{STYLES.map((s) => <SelectItem key={s} value={s}>{STYLE_LABELS[s]}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Nhân vật</Label>
            <Select value={characterId ?? NONE} onValueChange={(v) => onChange({ characterId: v === NONE ? null : v })}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {characters.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                <SelectItem value={NONE}>Không có nhân vật</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {!isFixedTiming(draft.style) && !motion && (
            <div className="space-y-1.5">
              <Label>Độ dài</Label>
              <Select value={String(seconds)} onValueChange={(v) => setSeconds(Number(v))}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {LENGTHS.map((s) => (
                    <SelectItem key={s} value={String(s)}>
                      Khoảng {s} giây
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {draft.style === 'dance' && (
          <Label className="flex items-start gap-2 text-xs font-normal text-muted-foreground">
            <Checkbox checked={draft.motionRef} onCheckedChange={(c) => onChange({ motionRef: !!c })} />
            <span>Nhảy theo video dance mẫu: một clip liền, giữ nguyên động tác, dài theo đoạn mẫu bạn chọn. Bỏ chọn để AI tự viết 4–5 cảnh.</span>
          </Label>
        )}

        <LookRefs style={draft.style} keyword={chosen[0]?.name || draft.topic} ids={lookRefIds} assets={assets} onUpload={onUploadOutfit}
          onAdd={(id) => onChange({ lookRefIds: [...getDraft().lookRefIds, id].slice(0, 3) })}
          onRemove={(i) => onChange({ lookRefIds: getDraft().lookRefIds.filter((_, j) => j !== i) })} />

        {motion ? (!draft.scenes.length || draft.scenes.some((s) => s.videoPrompt.trim())) && (
          <Button size="lg" className="h-11 w-full text-base" onClick={resetToDance}>
            {draft.scenes.length ? 'Thay các cảnh hiện có bằng một cảnh nhảy' : 'Tạo cảnh nhảy'}
          </Button>
        ) : aiConnected ? (
          <Button size="lg" className="h-11 w-full text-base" disabled={!readyTopic || writing} onClick={write}>
            {writing ? <><Loader2 className="animate-spin" /> Đang thiết kế kịch bản &amp; bản phối… (30–60 giây)</> : <><Sparkles /> {draft.scenes.length ? 'Viết lại kịch bản' : 'Viết kịch bản bằng AI'}</>}
          </Button>
        ) : (
          <Alert>
            <Sparkles />
            <AlertTitle>Chưa kết nối Gemini</AlertTitle>
            <AlertDescription>
              <p>Kết nối một lần (khoảng 1 phút) để app tự viết kịch bản và phối outfit.</p>
              <Button asChild size="sm" className="mt-2"><Link href="/settings">Kết nối Gemini</Link></Button>
            </AlertDescription>
          </Alert>
        )}

        <details className="group rounded-lg border" open={(!aiConnected && !motion) || !!draft.setting.trim() || draft.outdoor}>
          <summary className="flex cursor-pointer items-center gap-2 px-3.5 py-2.5 text-xs font-medium text-muted-foreground hover:text-foreground">
            <MessageSquareText className="size-3.5" /> {motion ? 'Tùy chọn thêm (đổi không gian)' : 'Tùy chọn thêm (đổi không gian ngoài trời / dùng chatbot copy-dán)'}
          </summary>
          <div className="space-y-4 border-t px-4 py-3.5 text-sm">
            <div className="space-y-2">
              <Label htmlFor="setting" className="text-xs">Không gian riêng {motion ? '(để trống để dùng phòng căn hộ cao cấp có đèn LED Minh Anh)' : <>(mặc định để trống để giữ nguyên nền Ảnh ở nhà &amp; Ảnh Master)</>}</Label>
              <Input id="setting" value={draft.setting} maxLength={300} onChange={(e) => onChange({ setting: e.target.value })}
                placeholder={motion ? 'Bỏ trống = căn hộ cao cấp có đèn LED Minh Anh' : 'Bỏ trống = giữ phòng gốc của nhân vật'} />
              {isFixedTiming(draft.style) && (
                <Label className="flex items-start gap-2 text-xs font-normal text-muted-foreground">
                  <Checkbox checked={draft.outdoor} onCheckedChange={(c) => onChange({ outdoor: !!c, multiScene: false })} />
                  <span>
                    Review ở ngoài trời (thay nền ảnh ghép bằng địa điểm trên).
                    {draft.outdoor && !draft.setting.trim() && <span className="block text-destructive">Hãy nhập địa điểm ở ô trên, nếu không nền vẫn giữ theo ảnh Master.</span>}
                  </span>
                </Label>
              )}
            </div>

            {!motion && <div className="space-y-2 border-t pt-3">
              <p className="text-xs font-medium text-muted-foreground">Hoặc viết kịch bản qua Gemini / ChatGPT bên ngoài:</p>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" disabled={!readyTopic}
                  onClick={() => copy(chatPrompt(), 'lệnh cho AI')}>
                  <Copy /> 1. Copy lệnh
                </Button>
                <a href="https://gemini.google.com/app" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primary underline">
                  2. Mở Gemini <ExternalLink className="size-3" />
                </a>
              </div>
              {productRefIds.length + lookRefIds.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Nhớ đính kèm ảnh vào chatbot đúng thứ tự: {[...(productRefIds.length ? ['ảnh sản phẩm'] : []), ...lookRefIds.map((_, i) => `outfit mẫu ${i + 1}`)].join(' → ')}.
                </p>
              )}
              <Textarea id="pasted" rows={3} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="3. Dán JSON câu trả lời vào đây…" className="font-mono text-xs" />
              <Button size="sm" disabled={!pasted.trim()} onClick={applyPasted}>Áp kịch bản đã dán</Button>
            </div>}
          </div>
        </details>
      </CardContent>

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Thay kịch bản hiện tại?</AlertDialogTitle>
            <AlertDialogDescription>Các cảnh hiện có, kể cả ảnh đã thả vào, sẽ được thay bằng cảnh mới. Ảnh vẫn nằm trong thư viện của kênh.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Giữ kịch bản cũ</AlertDialogCancel>
            <AlertDialogAction onClick={() => { confirm?.(); setConfirm(null); }}>Thay</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

/** Ảnh outfit chọn trước khi viết kịch bản: AI nhìn ảnh để viết, ảnh tự gắn vào bản phối cùng thứ tự. */
function LookRefs({ style, keyword, ids, assets, onUpload, onAdd, onRemove }: {
  style: Style; keyword: string; ids: string[]; assets: Record<string, Asset>;
  onUpload: (file: File) => Promise<Asset>; onAdd: (id: string) => void; onRemove: (index: number) => void;
}) {
  const [busy, setBusy] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const max = maxLookRefs(style);

  async function add(files: File[]) {
    setBusy(true);
    try {
      for (const f of files.slice(0, max - ids.length)) onAdd((await onUpload(f)).id);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label>Ảnh outfit mẫu (không bắt buộc)</Label>
        <Button asChild variant="outline" size="sm">
          <a href={pinterestUrl(keyword)} target="_blank" rel="noreferrer">Mẫu Pinterest <ExternalLink /></a>
        </Button>
      </div>
      <div className="flex flex-wrap gap-2.5">
        {ids.map((id, i) => (
          <div key={`${id}-${i}`} className="relative w-20 space-y-1">
            <div className="aspect-[3/4] overflow-hidden rounded-md border bg-muted">
              {assets[id]?.thumb_path && (
                // eslint-disable-next-line @next/next/no-img-element -- ảnh nhỏ phục vụ từ máy
                <img src={mediaUrl(assets[id].thumb_path)} alt={`Outfit mẫu ${i + 1}`} className="h-full w-full object-cover" />
              )}
            </div>
            <button type="button" aria-label={`Bỏ outfit mẫu ${i + 1}`} disabled={busy} onClick={() => onRemove(i)}
              className="absolute -top-1.5 -right-1.5 rounded-full bg-black/75 p-0.5 text-white hover:bg-black">
              <X className="size-3" />
            </button>
            <p className="text-center text-[11px] text-muted-foreground">{style === 'looks' ? `Style 0${i + 1}` : 'Outfit'}</p>
          </div>
        ))}
        {ids.length < max && (
          <button type="button" disabled={busy} onClick={() => pick.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); add([...e.dataTransfer.files]); }}
            className="flex aspect-[3/4] w-20 flex-col items-center justify-center gap-1 rounded-md border border-dashed text-[11px] text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:opacity-60">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
            {busy ? 'Đang tải…' : 'Thêm ảnh'}
          </button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {max > 1 ? 'Chọn 3 ảnh một lượt, theo thứ tự Style 01–03. ' : ''}Dùng ảnh toàn thân, một người mặc trọn bộ. Để trống thì AI tự phối.
      </p>
      <input ref={pick} type="file" accept="image/*" multiple={max > 1} className="hidden"
        onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ''; }} />
    </div>
  );
}
