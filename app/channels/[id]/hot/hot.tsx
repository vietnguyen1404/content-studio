'use client';
import { ExternalLink, Flame, Loader2, Search, Wand2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/app/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { HotProduct, Sort } from '@/lib/accesstrade';
import { cn } from '@/lib/utils';

type Item = HotProduct & { outfit: boolean };
const PRESETS = ['áo blazer', 'chân váy', 'đầm', 'áo croptop', 'quần ống rộng', 'set đồ nữ', 'áo sơ mi nữ', 'áo khoác nữ'];
const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

export function HotProducts({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [keyword, setKeyword] = useState('');
  const [sort, setSort] = useState<Sort>('BEST_SELLERS');
  const [onlyOutfit, setOnlyOutfit] = useState(true);
  const [items, setItems] = useState<Item[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [searched, setSearched] = useState('');
  const [loading, setLoading] = useState(false);
  const [using, setUsing] = useState<string | null>(null);

  async function search(kw: string, more = false) {
    if (!kw.trim()) return;
    setKeyword(kw);
    setLoading(true);
    try {
      const qs = new URLSearchParams({ keyword: kw, sort, ...(more && next ? { page: next } : {}) });
      const r = await api<{ products: Item[]; next: string | null }>(`/api/hot?${qs}`);
      setItems((old) => (more ? [...old, ...r.products] : r.products));
      setNext(r.next);
      setSearched(kw);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  async function use(p: Item) {
    setUsing(p.id);
    try {
      const r = await api<{ videoId: string; warnings: string[] }>('/api/hot/use', 'POST', { projectId, productId: p.id });
      r.warnings.forEach((w) => toast.warning(w));
      router.push(`/channels/${projectId}/videos/${r.videoId}`);
    } catch (e) {
      toast.error((e as Error).message);
      setUsing(null);
    }
  }

  const shown = onlyOutfit ? items.filter((p) => p.outfit) : items;
  return (
    <div className="space-y-5">
      <Card className="gap-4 p-4">
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); search(keyword); }}>
          <Label htmlFor="kw" className="sr-only">Từ khóa</Label>
          <Input id="kw" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Từ khóa, ví dụ: áo blazer" className="h-10 min-w-56 flex-1" />
          <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
            <SelectTrigger className="h-10! w-48" aria-label="Sắp xếp"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="BEST_SELLERS">Bán chạy nhất</SelectItem>
              <SelectItem value="HIGH_COMMISSION_RATE">Hoa hồng cao nhất</SelectItem>
            </SelectContent>
          </Select>
          <Button type="submit" className="h-10 px-4" disabled={loading || !keyword.trim()}>
            {loading ? <Loader2 className="animate-spin" /> : <Search />} Tìm
          </Button>
        </form>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((k) => (
            <Button key={k} variant={searched === k ? 'default' : 'outline'} size="sm" disabled={loading} onClick={() => search(k)}>
              <Flame /> {k}
            </Button>
          ))}
        </div>
        <Label className="flex items-center gap-2 text-sm font-normal">
          <Checkbox checked={onlyOutfit} onCheckedChange={(c) => setOnlyOutfit(!!c)} />
          Chỉ hiện outfit nữ đã bán được và có hoa hồng
          {onlyOutfit && items.length > shown.length && <span className="text-muted-foreground">(đã ẩn {items.length - shown.length})</span>}
        </Label>
      </Card>

      {!searched && !loading && <p className="text-muted-foreground">Chọn một từ khóa ở trên để xem sản phẩm đang bán chạy.</p>}
      {searched && !loading && shown.length === 0 && <p className="text-muted-foreground">Không có sản phẩm phù hợp. Thử từ khóa khác hoặc bỏ lọc.</p>}

      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
        {shown.map((p) => (
          <li key={p.id}>
            <Card className={cn('h-full gap-0 overflow-hidden py-0', !p.outfit && 'opacity-70')}>
              <div className="relative aspect-square bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element -- ảnh từ CDN của TikTok Shop */}
                {p.image && <img src={p.image} alt="" loading="lazy" className="h-full w-full object-cover" />}
                <Badge className="absolute left-2 top-2">Đã bán {p.sold.toLocaleString('vi-VN')}</Badge>
              </div>
              <div className="flex flex-1 flex-col gap-2 p-3">
                <p className="line-clamp-2 text-sm font-medium" title={p.title}>{p.title}</p>
                <p className="font-semibold">{vnd(p.price)}</p>
                <p className="text-xs text-muted-foreground">
                  Hoa hồng {p.commissionPct.toLocaleString('vi-VN')}%{p.commissionVnd > 0 && ` ≈ ${vnd(p.commissionVnd)}/đơn`}
                </p>
                <p className="truncate text-xs text-muted-foreground">{p.shop}</p>
                <div className="mt-auto flex gap-1.5 pt-1">
                  <Button size="sm" className="flex-1" disabled={!!using} onClick={() => use(p)}>
                    {using === p.id ? <Loader2 className="animate-spin" /> : <Wand2 />} Làm video
                  </Button>
                  <Button size="icon-sm" variant="outline" asChild>
                    <a href={p.url} target="_blank" rel="noreferrer" aria-label="Xem trên TikTok Shop"><ExternalLink /></a>
                  </Button>
                </div>
              </div>
            </Card>
          </li>
        ))}
      </ul>
      {next && searched && (
        <div className="text-center">
          <Button variant="outline" disabled={loading} onClick={() => search(searched, true)}>
            {loading && <Loader2 className="animate-spin" />} Xem thêm
          </Button>
        </div>
      )}
    </div>
  );
}
