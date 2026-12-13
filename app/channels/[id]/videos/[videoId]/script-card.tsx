'use client';
import { Copy, ExternalLink, Loader2, MessageSquareText, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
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
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import type { Asset } from '@/lib/db';
import { type Draft, STYLE_LABELS, STYLES, type Style } from '@/lib/draft';
import { applyScript, buildScriptPrompt, parseScript, type Script } from '@/lib/script';
import { type Char, type Prod, Step } from './editor';

const NONE = 'none';
const LENGTHS = [12, 16, 20, 25, 30, 35]; // 12 và 16 giây: ít giây clip hơn nên tốn ít credit Flow hơn

export function ScriptCard({ videoId, channel, draft, aiConnected, characters, products, assets, onChange, onTitle, getDraft }: {
  videoId: string; channel: string; draft: Draft; aiConnected: boolean; characters: Char[]; products: Prod[]; assets: Record<string, Asset>;
  onChange: (p: Partial<Draft>) => void; onTitle: (t: string) => void; getDraft: () => Draft;
}) {
  const [seconds, setSeconds] = useState(30);
  const [writing, setWriting] = useState(false);
  const [confirm, setConfirm] = useState<null | (() => void)>(null);
  const [pasted, setPasted] = useState('');
  const characterId = draft.characterId ?? characters[0]?.id ?? null; // mặc định nhân vật đầu tiên của kênh
  const character = characters.find((c) => c.id === characterId);
  const chosen = products.filter((p) => draft.productIds.includes(p.id));
  const ready = draft.topic.trim().length >= 3;

  function apply(s: Script) {
    const go = () => {
      onChange({ ...applyScript(getDraft(), s), characterId });
      onTitle(s.title);
      toast.success(`Đã có kịch bản ${s.scenes.length} cảnh. Giờ tạo clip cho từng cảnh ở Google Flow.`);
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
    topic: draft.topic, style: draft.style, setting: draft.setting, seconds, channel, character, products: chosen, forChat: true,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Step n={1} /> Kịch bản</CardTitle>
        <CardDescription>Gõ chủ đề, AI viết kịch bản, chia cảnh thành từng clip, viết prompt video và caption.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="topic">Video nói về gì?</Label>
          <Textarea id="topic" rows={2} value={draft.topic} maxLength={500} className="text-base"
            placeholder="Ví dụ: khoe áo blazer màu be, phối đi làm"
            onChange={(e) => onChange({ topic: e.target.value })} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Kiểu video</Label>
            <Select value={draft.style} onValueChange={(v) => onChange({ style: v as Style })}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{STYLES.map((s) => <SelectItem key={s} value={s}>{STYLE_LABELS[s]}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="setting">Bối cảnh</Label>
            <Input id="setting" value={draft.setting} maxLength={300} onChange={(e) => onChange({ setting: e.target.value })}
              placeholder="Bỏ trống để AI tự chọn. Ví dụ: phố Hội An buổi sáng" />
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
            <Select value={String(seconds)} onValueChange={(v) => setSeconds(Number(v))}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {LENGTHS.map((s) => <SelectItem key={s} value={String(s)}>Khoảng {s} giây</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Sản phẩm trong video</legend>
          {products.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có sản phẩm. Thêm ở thẻ <b>Sản phẩm</b> của kênh để AI nói đúng thông tin.</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {products.map((p) => {
                const thumb = p.refIds.map((id) => assets[id]?.thumb_path).find(Boolean);
                return (
                  <div key={p.id} className="flex items-center gap-2 rounded-lg border p-2 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent">
                    <Label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 font-normal">
                      <Checkbox checked={draft.productIds.includes(p.id)}
                        onCheckedChange={(c) => onChange({ productIds: c ? [...draft.productIds, p.id] : draft.productIds.filter((x) => x !== p.id) })} />
                      <span className="size-14 shrink-0 overflow-hidden rounded-md border bg-muted">
                        {/* eslint-disable-next-line @next/next/no-img-element -- ảnh nhỏ phục vụ từ máy */}
                        {thumb && <img src={mediaUrl(thumb)} alt="" className="h-full w-full object-cover" />}
                      </span>
                      <span className="min-w-0 space-y-0.5">
                        <span className="line-clamp-2 text-sm" title={p.name}>{p.name}</span>
                        {p.price && <span className="block truncate text-xs text-muted-foreground">{p.price}</span>}
                      </span>
                    </Label>
                    {p.link && (
                      <Button asChild variant="ghost" size="icon-sm" aria-label={`Mở trang sản phẩm ${p.name}`}>
                        <a href={p.link} target="_blank" rel="noreferrer"><ExternalLink /></a>
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </fieldset>

        {aiConnected ? (
          <Button size="lg" className="h-11 w-full text-base" disabled={!ready || writing} onClick={write}>
            {writing ? <><Loader2 className="animate-spin" /> Đang viết… (khoảng 30–60 giây)</> : <><Sparkles /> {draft.scenes.length ? 'Viết lại kịch bản' : 'Viết kịch bản bằng AI'}</>}
          </Button>
        ) : (
          <Alert>
            <Sparkles />
            <AlertTitle>Chưa kết nối Gemini</AlertTitle>
            <AlertDescription>
              <p>Kết nối một lần (khoảng 1 phút) để app tự viết kịch bản.</p>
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
                <Button variant="outline" size="sm" disabled={!ready} onClick={() => copy(chatPrompt(), 'lệnh cho AI')}><Copy /> Copy lệnh</Button>
              </li>
              <li>
                Dán vào{' '}
                <a href="https://gemini.google.com/app" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary underline">
                  Gemini <ExternalLink className="size-3" />
                </a>{' '}hoặc ChatGPT, rồi copy toàn bộ câu trả lời.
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
