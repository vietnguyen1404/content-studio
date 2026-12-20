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
type Preset = { label: string; query: string };
type CategoryGroup = { id: string; label: string; items: Preset[] };

const SORT_LABELS: Record<Sort, string> = {
  BEST_SELLERS: 'Bán chạy nhất',
  RECOMMENDED: 'Phù hợp nhất',
  HIGH_COMMISSION_RATE: 'Hoa hồng cao nhất',
  NEWLY_RELEASED: 'Mới lên kệ',
};

const CATEGORY_GROUPS: CategoryGroup[] = [
  {
    id: 'tops',
    label: 'Áo nữ',
    items: [
      { label: 'Áo blazer', query: 'áo blazer nữ' },
      { label: 'Áo sơ mi', query: 'áo sơ mi nữ' },
      { label: 'Áo thun / Baby tee', query: 'áo thun nữ' },
      { label: 'Áo croptop', query: 'áo croptop nữ' },
      { label: 'Áo len / Cardigan', query: 'áo len cardigan nữ' },
      { label: 'Áo khoác / Tweed', query: 'áo khoác nữ' },
    ],
  },
  {
    id: 'dresses',
    label: 'Váy & Đầm',
    items: [
      { label: 'Chân váy', query: 'chân váy nữ' },
      { label: 'Đầm / Váy liền', query: 'đầm nữ' },
      { label: 'Váy công sở', query: 'váy công sở nữ' },
      { label: 'Đầm dự tiệc', query: 'đầm dự tiệc nữ' },
      { label: 'Áo dài cách tân', query: 'áo dài nữ' },
    ],
  },
  {
    id: 'bottoms',
    label: 'Quần & Set đồ',
    items: [
      { label: 'Quần ống rộng', query: 'quần ống rộng nữ' },
      { label: 'Quần jean', query: 'quần jean nữ' },
      { label: 'Quần tây', query: 'quần tây nữ' },
      { label: 'Set đồ nữ', query: 'set đồ nữ' },
      { label: 'Jumpsuit / Yếm', query: 'jumpsuit nữ' },
    ],
  },
  {
    id: 'shoes-bags',
    label: 'Giày & Túi',
    items: [
      { label: 'Giày cao gót', query: 'giày cao gót nữ' },
      { label: 'Giày bệt / Mary Jane', query: 'giày mary jane nữ' },
      { label: 'Túi xách nữ', query: 'túi xách nữ' },
    ],
  },
];
const ALL_PRESETS = CATEGORY_GROUPS.flatMap((g) => g.items);
const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

export function HotProducts({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [group, setGroup] = useState<string>('all');
  const [keyword, setKeyword] = useState('');
  const [sort, setSort] = useState<Sort>('BEST_SELLERS');
  const [onlyOutfit, setOnlyOutfit] = useState(true);
  const [items, setItems] = useState<Item[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [searched, setSearched] = useState('');
  const [loading, setLoading] = useState(false);
  const [using, setUsing] = useState<string | null>(null);

  async function search(kw: string, more = false, nextSort: Sort = sort) {
    if (!kw.trim()) return;
    setKeyword(kw);
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        keyword: kw,
        sort: nextSort,
        ...(onlyOutfit ? { womenOnly: '1' } : {}),
        ...(more && next ? { page: next } : {}),
      });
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

  const visiblePresets = group === 'all' ? ALL_PRESETS : (CATEGORY_GROUPS.find((g) => g.id === group)?.items ?? ALL_PRESETS);
  const shown = onlyOutfit ? items.filter((p) => p.outfit) : items;
  return (
    <div className="space-y-5">
      <Card className="gap-4 p-4">
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); search(keyword); }}>
          <Label htmlFor="kw" className="sr-only">Từ khóa</Label>
          <Input id="kw" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Từ khóa, ví dụ: áo blazer nữ" className="h-10 min-w-56 flex-1" />
          <Select value={sort} onValueChange={(v) => { const s = v as Sort; setSort(s); if (searched) search(searched, false, s); }}>
            <SelectTrigger className="h-10! w-48" aria-label="Sắp xếp"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(Object.entries(SORT_LABELS) as [Sort, string][]).map(([k, label]) => (
                <SelectItem key={k} value={k}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button type="submit" className="h-10 px-4" disabled={loading || !keyword.trim()}>
            {loading ? <Loader2 className="animate-spin" /> : <Search />} Tìm
          </Button>
        </form>
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button type="button" size="xs" variant={group === 'all' ? 'secondary' : 'ghost'} onClick={() => setGroup('all')}>
              Tất cả ({ALL_PRESETS.length})
            </Button>
            {CATEGORY_GROUPS.map((g) => (
              <Button key={g.id} type="button" size="xs" variant={group === g.id ? 'secondary' : 'ghost'} onClick={() => setGroup(g.id)}>
                {g.label}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {visiblePresets.map((p) => (
              <Button key={p.query} type="button" variant={searched === p.query ? 'default' : 'outline'} size="sm" disabled={loading} onClick={() => search(p.query)}>
                <Flame /> {p.label}
              </Button>
            ))}
          </div>
        </div>
        <Label className="flex items-center gap-2 text-sm font-normal">
          <Checkbox checked={onlyOutfit} onCheckedChange={(c) => setOnlyOutfit(!!c)} />
          Chỉ hiện đồ nữ đã bán được và có hoa hồng (tự lọc đồ nam &amp; gia dụng)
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
