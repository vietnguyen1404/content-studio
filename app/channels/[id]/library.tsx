'use client';
import { ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { api, mediaUrl, uploadFile } from '@/app/client';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

type Field = { key: string; label: string; hint?: string; multiline?: boolean; placeholder?: string };
export type LibConfig = { table: 'character' | 'product'; noun: string; fields: Field[]; refsLabel: string; refsHint: string; empty: string };
type Item = { id: string; refIds: string[] } & Record<string, unknown>;
type Thumb = { id: string; thumb_path: string | null; file_name: string };

export const CHARACTER: LibConfig = {
  table: 'character', noun: 'nhân vật', empty: 'Chưa có nhân vật. Video vẫn làm được nếu ảnh chỉ có cảnh vật và sản phẩm.',
  refsLabel: 'Ảnh gốc của nhân vật',
  refsHint: '3–5 ảnh rõ mặt: chính diện, nghiêng, toàn thân. Khi tạo ảnh ở Google Flow, đính kèm các ảnh này để giữ đúng khuôn mặt.',
  fields: [
    { key: 'name', label: 'Tên' },
    {
      key: 'description', label: 'Mô tả cố định', multiline: true,
      hint: 'Ngoại hình không đổi qua mọi video: tuổi, khuôn mặt, tóc, dáng người, phong cách. AI dùng để viết kịch bản; nếu chưa cài nhân vật trong Flow, app còn thêm vào mọi prompt ảnh. Viết tiếng Anh cho ảnh ổn định hơn.',
      placeholder: 'Ví dụ: a fictional woman in her mid-20s, shoulder-length dark brown hair…',
    },
  ],
};

export const PRODUCT: LibConfig = {
  table: 'product', noun: 'sản phẩm', empty: 'Chưa có sản phẩm. Thêm sản phẩm để kịch bản nói đúng thông tin và prompt dùng ảnh thật.',
  refsLabel: 'Ảnh thật của sản phẩm',
  refsHint: 'Ảnh chụp sản phẩm thật (từ shop hoặc tự chụp). Đính kèm khi tạo ảnh ở Flow để AI giữ đúng màu, họa tiết, kiểu dáng.',
  fields: [
    { key: 'name', label: 'Tên sản phẩm' },
    { key: 'link', label: 'Link affiliate', placeholder: 'https://…' },
    { key: 'price', label: 'Giá', placeholder: 'Ví dụ: 459.000đ (kiểm tra ngày 11/12)' },
    { key: 'facts', label: 'Điểm được nói', multiline: true, hint: 'Mỗi dòng một ý, chỉ ghi điều bạn đã kiểm chứng. AI chỉ được nói những điều này.', placeholder: 'Màu be, dáng suông\nCó 2 túi trước' },
    { key: 'avoid', label: 'Không được nói', multiline: true, hint: 'Mỗi dòng một ý. Ví dụ: không nói "chống nhăn", không hứa giảm giá.' },
  ],
};

export function Library({ projectId, config, items, images }: { projectId: string; config: LibConfig; items: Item[]; images: Thumb[] }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [thumbs, setThumbs] = useState(() => Object.fromEntries(images.map((a) => [a.id, a])));
  async function add() {
    try {
      await api(`/api/library/${config.table}`, 'POST', { projectId, name });
      setName('');
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  return (
    <div className="space-y-6">
      <form className="flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <Label htmlFor="new-item" className="sr-only">Tên {config.noun} mới</Label>
        <Input id="new-item" value={name} onChange={(e) => setName(e.target.value)} placeholder={`Tên ${config.noun} mới`} maxLength={100} className="h-10" />
        <Button type="submit" className="h-10" disabled={!name.trim()}><Plus /> Thêm</Button>
      </form>
      {items.length === 0 && <p className="text-muted-foreground">{config.empty}</p>}
      <div className="grid gap-4 xl:grid-cols-2">
        {items.map((item) => (
          <ItemCard key={item.id} projectId={projectId} config={config} item={item} thumbs={thumbs}
            onUploaded={(a) => setThumbs((t) => ({ ...t, [a.id]: a }))} />
        ))}
      </div>
    </div>
  );
}

function ItemCard({ projectId, config, item, thumbs, onUploaded }: {
  projectId: string; config: LibConfig; item: Item; thumbs: Record<string, Thumb>; onUploaded: (a: Thumb) => void;
}) {
  const router = useRouter();
  const [values, setValues] = useState(() => Object.fromEntries(config.fields.map((f) => [f.key, String(item[f.key] ?? '')])));
  const [refIds, setRefIds] = useState(item.refIds);
  const [inFlow, setInFlow] = useState(item.in_flow === 1);
  const [state, setState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [uploading, setUploading] = useState(false);
  const pending = useRef<Record<string, unknown>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const url = `/api/library/${config.table}/${item.id}`;

  function save(patch: Record<string, unknown>) {
    pending.current = { ...pending.current, ...patch };
    setState('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const body = pending.current;
      pending.current = {};
      try {
        await api(url, 'PATCH', body);
        setState('saved');
      } catch (e) {
        setState('error');
        toast.error((e as Error).message);
      }
    }, 600);
  }
  async function addImages(files: File[]) {
    setUploading(true);
    let next = refIds;
    for (const f of files) {
      try {
        const a = await uploadFile(projectId, f);
        if (a.kind !== 'image') throw new Error(`"${f.name}" không phải ảnh.`);
        onUploaded(a);
        next = [...next, a.id];
        setRefIds(next);
        save({ refIds: next });
      } catch (e) {
        toast.error((e as Error).message);
      }
    }
    setUploading(false);
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <p className="truncate text-lg font-semibold">{values.name || 'Chưa đặt tên'}</p>
        <div className="flex items-center gap-2">
          <span className={cn('text-xs', state === 'error' ? 'text-destructive' : 'text-muted-foreground')}>
            {{ saved: 'Đã lưu', saving: 'Đang lưu…', error: 'Chưa lưu được' }[state]}
          </span>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={`Xóa ${config.noun}`}><Trash2 /></Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Xóa {config.noun} “{values.name}”?</AlertDialogTitle>
                <AlertDialogDescription>Các video đã làm vẫn giữ nguyên. Ảnh vẫn nằm trong thư viện của kênh.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Hủy</AlertDialogCancel>
                <AlertDialogAction onClick={async () => { await api(url, 'DELETE'); router.refresh(); }}>Xóa</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {config.fields.map((f) => {
          const id = `${item.id}-${f.key}`;
          const props = {
            id, value: values[f.key], placeholder: f.placeholder,
            onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
              setValues((v) => ({ ...v, [f.key]: e.target.value }));
              if (f.key !== 'name' || e.target.value.trim()) save({ [f.key]: e.target.value });
            },
          };
          return (
            <div key={f.key} className="space-y-1.5">
              <Label htmlFor={id}>{f.label}</Label>
              {f.multiline ? <Textarea {...props} rows={3} /> : <Input {...props} />}
              {f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>}
            </div>
          );
        })}
        {config.table === 'character' && (
          <Label className="flex items-start gap-2 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent">
            <Checkbox className="mt-0.5" checked={inFlow} onCheckedChange={(c) => { setInFlow(!!c); save({ inFlow: !!c }); }} />
            <span className="space-y-0.5">
              <span className="block font-medium">Đã cài nhân vật này trong Google Flow</span>
              <span className="block text-xs text-muted-foreground">
                Prompt ảnh chỉ ghi tên nhân vật; không kèm mô tả và ảnh gốc. Bạn chọn nhân vật trong Flow khi tạo ảnh.
              </span>
            </span>
          </Label>
        )}
        {!inFlow && <div className="space-y-2">
          <Label>{config.refsLabel}</Label>
          <p className="text-xs text-muted-foreground">{config.refsHint}</p>
          <div className="flex flex-wrap gap-2"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); addImages([...e.dataTransfer.files]); }}>
            {refIds.map((rid) => (
              <div key={rid} className="group relative size-24 overflow-hidden rounded-lg border bg-muted">
                {thumbs[rid]?.thumb_path && (
                  // eslint-disable-next-line @next/next/no-img-element -- ảnh nhỏ phục vụ từ máy
                  <img src={mediaUrl(thumbs[rid].thumb_path!)} alt={thumbs[rid].file_name} className="h-full w-full object-cover" />
                )}
                <button type="button" aria-label="Bỏ ảnh này"
                  onClick={() => { const next = refIds.filter((x) => x !== rid); setRefIds(next); save({ refIds: next }); }}
                  className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100">
                  <X className="size-3" />
                </button>
              </div>
            ))}
            <label className={cn('flex size-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed text-xs text-muted-foreground hover:border-primary hover:text-primary',
              uploading && 'pointer-events-none opacity-60')}>
              <ImagePlus className="size-5" />
              {uploading ? 'Đang thêm…' : 'Thêm ảnh'}
              <input type="file" accept="image/*" multiple className="sr-only"
                onChange={(e) => { addImages([...(e.target.files ?? [])]); e.target.value = ''; }} />
            </label>
          </div>
        </div>}
      </CardContent>
    </Card>
  );
}
