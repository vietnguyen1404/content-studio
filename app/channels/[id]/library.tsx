'use client';
import { Copy, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { api, copy, mediaUrl, uploadFile } from '@/app/client';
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
import { DANCE_ROOM_EN, homePhotoPrompt, masterPhotoPrompt } from '@/lib/script';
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
    { key: 'brand', label: 'Tên brand / shop', placeholder: 'Ví dụ: SHIRI HOUSE', hint: 'Hiện ở nhãn cạnh hông cho kiểu Showcase 1 set/brand.' },
    { key: 'link', label: 'Link affiliate', placeholder: 'https://…' },
    { key: 'price', label: 'Giá', placeholder: 'Ví dụ: 459.000đ (kiểm tra ngày 11/12)' },
    {
      key: 'visual_spec', label: 'Mô tả hình ảnh gốc (tiếng Anh)', multiline: true,
      hint: 'Màu chuẩn, chất vải, dáng cổ, số cúc, chiều dài, mặt sau (nếu có)… giúp AI ghép đồ và tạo clip giữ đúng hàng thật.',
      placeholder: 'Ví dụ: deep burgundy fine-knit cardigan, V-neck, 5 matching small buttons, hip length, ribbed cuffs',
    },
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
  const [masterId, setMasterId] = useState<string | null>((item.master_id as string | null) ?? null);
  const [homeId, setHomeId] = useState<string | null>((item.home_id as string | null) ?? null);
  const [danceMasterId, setDanceMasterId] = useState<string | null>((item.dance_master_id as string | null) ?? null);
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
  async function setSinglePhoto(field: 'masterId' | 'homeId' | 'danceMasterId', file?: File) {
    if (!file) return;
    setUploading(true);
    try {
      const a = await uploadFile(projectId, file);
      if (a.kind !== 'image') throw new Error(`"${file.name}" không phải ảnh.`);
      onUploaded(a);
      if (field === 'masterId') setMasterId(a.id);
      else if (field === 'homeId') setHomeId(a.id);
      else setDanceMasterId(a.id);
      save({ [field]: a.id });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setUploading(false);
    }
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
                Prompt ảnh chỉ ghi tên nhân vật; không kèm mô tả và ảnh gốc (trừ ảnh Master và Ở nhà vẫn kèm mô tả). Bạn chọn nhân vật trong Flow khi tạo ảnh.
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
        {config.table === 'character' && (
          <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">Bộ ảnh nền Sunlit Atelier dùng lại (tạo 1 lần trong Google Flow)</p>
              <p className="text-xs text-muted-foreground">
                Chữ ký không gian riêng của kênh: phòng thay đồ sáng đèn, rèm voan trắng, đèn LED tên Minh Anh bên phải, sàn gỗ sáng. Tạo một lần rồi tái sử dụng xuyên suốt mọi video.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <ReusablePhotoSlot
                label="Ảnh Master (nền ghép bản phối)"
                hint="Áo phông trắng trơn + quần suông trung tính trong phòng thay đồ rèm trắng. Làm Image 1 khi ghép các bản phối."
                asset={masterId ? thumbs[masterId] : undefined}
                uploading={uploading}
                onCopyPrompt={() => copy(masterPhotoPrompt({ id: item.id, name: values.name || 'Character', description: values.description || '', inFlow }), 'prompt ảnh master')}
                onPick={(f) => setSinglePhoto('masterId', f)}
                onClear={() => { setMasterId(null); save({ masterId: null }); }}
              />
              <ReusablePhotoSlot
                label="Ảnh ở nhà Model Off-Duty (cảnh mở đầu)"
                hint="Áo hai dây croptop gân kem + quần short len tăm cạp cao ôm dáng khoe eo thon & chân dài, tóc kẹp lơi, chân trần — hút mắt ngay 2 giây đầu."
                asset={homeId ? thumbs[homeId] : undefined}
                uploading={uploading}
                onCopyPrompt={() => copy(homePhotoPrompt({ id: item.id, name: values.name || 'Character', description: values.description || '', inFlow }), 'prompt ảnh mở đầu Model Off-Duty')}
                onPick={(f) => setSinglePhoto('homeId', f)}
                onClear={() => { setHomeId(null); save({ homeId: null }); }}
              />
              <ReusablePhotoSlot
                label="Ảnh Master Dance (chỉ dùng cho video nhảy)"
                hint="Đồ cơ bản dễ thay, đứng trong căn hộ cao cấp có đèn LED Minh Anh. Khi ghép outfit cho video nhảy, nền của ảnh này được giữ nguyên."
                asset={danceMasterId ? thumbs[danceMasterId] : undefined}
                uploading={uploading}
                onCopyPrompt={() => copy(masterPhotoPrompt({ id: item.id, name: values.name || 'Character', description: values.description || '', inFlow }, DANCE_ROOM_EN), 'prompt ảnh master dance')}
                onPick={(f) => setSinglePhoto('danceMasterId', f)}
                onClear={() => { setDanceMasterId(null); save({ danceMasterId: null }); }}
              />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ReusablePhotoSlot({ label, hint, asset, uploading, onCopyPrompt, onPick, onClear }: {
  label: string; hint: string; asset?: Thumb; uploading: boolean;
  onCopyPrompt: () => void; onPick: (f?: File) => void; onClear: () => void;
}) {
  return (
    <div className="flex gap-3 rounded-lg border bg-background p-2.5">
      {asset ? (
        <div className="group relative aspect-[9/16] w-16 shrink-0 overflow-hidden rounded-md border bg-muted">
          {asset.thumb_path && (
            // eslint-disable-next-line @next/next/no-img-element -- ảnh nhỏ phục vụ từ máy
            <img src={mediaUrl(asset.thumb_path)} alt={asset.file_name} className="h-full w-full object-cover" />
          )}
          <button type="button" aria-label={`Bỏ ${label}`} onClick={onClear}
            className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100">
            <X className="size-3" />
          </button>
        </div>
      ) : (
        <label className={cn('flex aspect-[9/16] w-16 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed text-center text-[11px] text-muted-foreground hover:border-primary hover:text-primary',
          uploading && 'pointer-events-none opacity-60')}>
          <ImagePlus className="size-4" />
          <span>Tải ảnh</span>
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      )}
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="text-xs font-medium">{label}</p>
        <p className="text-[11px] leading-snug text-muted-foreground">{hint}</p>
        <div className="flex flex-wrap gap-1.5">
          <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={onCopyPrompt}>
            <Copy className="size-3" /> Copy prompt
          </Button>
          {asset && (
            <label className="inline-flex h-7 cursor-pointer items-center rounded-md border px-2 text-xs hover:bg-accent">
              Đổi
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
          )}
        </div>
      </div>
    </div>
  );
}
