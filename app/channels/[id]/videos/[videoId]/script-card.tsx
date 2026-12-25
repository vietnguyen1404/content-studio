'use client';
import { Copy, ExternalLink, Loader2, MessageSquareText, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { api, copy } from '@/app/client';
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
import { type Draft, isFixedTiming, STYLE_LABELS, STYLES, type Style } from '@/lib/draft';
import {
  applyScript, buildScriptPrompt, lookCountFor, LOOKS_TOTAL,
  parseScript, type Script, SHOWCASE_TOTAL,
} from '@/lib/script';
import { type Char, type Prod, Step } from './editor';
import { ProductPicker } from './product-picker';

const NONE = 'none';
const LENGTHS = [12, 15, 18];

export function ScriptCard({ projectId, videoId, channel, draft, aiConnected, characters, products, assets, recentLooks, onChange, onTitle, getDraft }: {
  projectId: string; videoId: string; channel: string; draft: Draft; aiConnected: boolean; characters: Char[]; products: Prod[]; assets: Record<string, Asset>; recentLooks: string[];
  onChange: (p: Partial<Draft>) => void; onTitle: (t: string) => void; getDraft: () => Draft;
}) {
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

  function apply(s: Script) {
    const go = () => {
      onChange({
        ...applyScript(getDraft(), s, { brand }),
        characterId,
      });
      onTitle(s.title);
      toast.success(`Đã có kịch bản ${s.scenes.length} cảnh theo concept riêng của kênh.`);
    };
    if (getDraft().scenes.length) setConfirm(() => go);
    else go();
  }

  async function write() {
    setWriting(true);
    try {
      apply(await api<Script>(`/api/videos/${videoId}/script`, 'POST', {
        topic: draft.topic, style: draft.style, setting: draft.setting, seconds, characterId, productIds: draft.productIds,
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
    topic: draft.topic, style: draft.style, setting: draft.setting, seconds, channel, character, products: chosen, recentLooks, forChat: true,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Step n={1} /> Kịch bản Stylist Độc Bản</CardTitle>
        <CardDescription>
          Concept riêng <b>Sunlit Fitting Atelier</b>: so sánh cách mặc cơ bản chưa tôn dáng với các bản phối nâng tầm trong phòng thay đồ nắng ấm — phát huy tối đa độ sang của hình ảnh AI, không sao chép kênh khác.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="topic">Bài toán trang phục / chủ đề video</Label>
          <Textarea id="topic" rows={2} value={draft.topic} maxLength={500} className="text-base"
            placeholder="Ví dụ: áo babydoll trắng mặc sao không bị giống bầu, hoặc set gấm Tết miền Nam"
            onChange={(e) => onChange({ topic: e.target.value })} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Kiểu video</Label>
            <Select value={draft.style} onValueChange={(v) => {
              const next = v as Style;
              onChange({ style: next });
              if (isFixedTiming(next)) setSeconds(10);
              else if (!LENGTHS.includes(seconds)) setSeconds(15);
            }}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{STYLES.map((s) => <SelectItem key={s} value={s}>{STYLE_LABELS[s]}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="setting">Không gian chữ ký</Label>
            <Input id="setting" value={draft.setting} maxLength={300} onChange={(e) => onChange({ setting: e.target.value })}
              placeholder="Bỏ trống để dùng Phòng thay đồ nắng ấm (Sunlit Atelier)" />
            {isFixedTiming(draft.style) && (
              <Label className="flex items-start gap-2 text-xs font-normal text-muted-foreground">
                <Checkbox checked={draft.outdoor} onCheckedChange={(c) => onChange({ outdoor: !!c })} />
                <span>
                  Review ở ngoài: ảnh ghép đồ thay nền bằng không gian trên. Không tick thì giữ nguyên nền ảnh Master.
                  {draft.outdoor && !draft.setting.trim() && <span className="block text-destructive">Hãy nhập địa điểm ở ô trên, nếu không nền vẫn giữ theo ảnh Master.</span>}
                </span>
              </Label>
            )}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Nhân vật</Label>
            <Select value={characterId ?? NONE} onValueChange={(v) => onChange({ characterId: v === NONE ? null : v })}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {characters.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                <SelectItem value={NONE}>Không có nhân vật</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Độ dài</Label>
            {draft.style === 'showcase' ? (
              <div className="flex h-9 items-center rounded-md border bg-muted/50 px-3 text-sm text-muted-foreground">
                Cố định 3 cảnh Flow · khoảng {SHOWCASE_TOTAL.toLocaleString('vi-VN')} giây
              </div>
            ) : draft.style === 'looks' ? (
              <div className="flex h-9 items-center rounded-md border bg-muted/50 px-3 text-sm text-muted-foreground">
                Cố định {lookCountFor(10)} bản phối (4 cảnh Flow) · khoảng {LOOKS_TOTAL.toLocaleString('vi-VN')} giây
              </div>
            ) : (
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
            )}
          </div>
        </div>
        <ProductPicker projectId={projectId} products={products} selectedIds={draft.productIds} assets={assets}
          onChange={(productIds) => onChange({ productIds })} />

        {aiConnected ? (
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

        <details className="group rounded-lg border" open={!aiConnected}>
          <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-sm font-medium">
            <MessageSquareText className="size-4" /> {aiConnected ? 'Hoặc dùng chatbot (copy/dán)' : 'Hoặc dùng chatbot ngay, không cần kết nối'}
          </summary>
          <div className="space-y-3 border-t px-4 py-4 text-sm">
            <ol className="list-decimal space-y-3 pl-5">
              <li className="space-y-2">
                <p>Copy lệnh cho AI:</p>
                <Button variant="outline" size="sm" disabled={!readyTopic}
                  onClick={() => copy(chatPrompt(), 'lệnh cho AI')}>
                  <Copy /> Copy lệnh
                </Button>
              </li>
              <li>
                Dán vào{' '}
                <a href="https://gemini.google.com/app" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary underline">
                  Gemini <ExternalLink className="size-3" />
                </a>{' '}
                hoặc ChatGPT, rồi copy toàn bộ câu trả lời.
              </li>
              <li className="space-y-2">
                <Label htmlFor="pasted">Dán câu trả lời vào đây:</Label>
                <Textarea id="pasted" rows={4} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="{ … }" className="font-mono text-xs" />
                <Button size="sm" disabled={!pasted.trim()} onClick={applyPasted}>Dùng kết quả này</Button>
              </li>
            </ol>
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
