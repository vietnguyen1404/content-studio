'use client';
import { ExternalLink, Package, Plus, Search, X } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { mediaUrl } from '@/app/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { Asset } from '@/lib/db';
import { cn } from '@/lib/utils';
import type { Prod } from './editor';

const MAX_PRODUCTS = 10;
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
const matchesProduct = (p: Prod, q: string) => !q || fold(`${p.name} ${p.brand} ${p.price}`).includes(q);

export function ProductPicker({ projectId, products, selectedIds, assets, onChange }: {
  projectId: string;
  products: Prod[];
  selectedIds: string[];
  assets: Record<string, Asset>;
  onChange: (productIds: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'unused' | 'all'>('unused');

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const chosen = useMemo(
    () => selectedIds.map((id) => byId.get(id)).filter((p): p is Prod => !!p),
    [selectedIds, byId],
  );
  const selectedSet = useMemo(() => new Set(chosen.map((p) => p.id)), [chosen]);
  const unusedCount = useMemo(() => products.filter((p) => p.usedVideoCount === 0).length, [products]);
  const usedCount = products.length - unusedCount;

  const q = fold(query.trim());

  const visible = useMemo(
    () => products.filter((p) => (scope === 'all' || p.usedVideoCount === 0 || selectedSet.has(p.id)) && matchesProduct(p, q)),
    [products, scope, selectedSet, q],
  );
  const hiddenMatches = useMemo(() => {
    if (scope === 'all' || !q) return 0;
    return products.filter((p) => p.usedVideoCount > 0 && !selectedSet.has(p.id) && matchesProduct(p, q)).length;
  }, [products, scope, selectedSet, q]);

  function openDialog() {
    setQuery('');
    setScope('unused');
    setOpen(true);
  }

  function toggle(id: string, checked: boolean) {
    const valid = selectedIds.filter((x) => byId.has(x));
    if (checked) {
      if (valid.includes(id) || valid.length >= MAX_PRODUCTS) return;
      onChange([...valid, id]);
    } else {
      onChange(valid.filter((x) => x !== id));
    }
  }

  const thumbOf = (p: Prod) => p.refIds.map((id) => assets[id]?.thumb_path).find(Boolean);

  return (
    <fieldset className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <legend className="flex items-center gap-2 text-sm font-medium">
          Sản phẩm trong video
          {chosen.length > 0 && <Badge variant="secondary">{chosen.length}</Badge>}
        </legend>
        {products.length > 0 && chosen.length > 0 && (
          <Button type="button" variant="outline" size="sm" onClick={openDialog}>
            <Plus /> Đổi / thêm
          </Button>
        )}
      </div>

      {products.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed bg-muted/30 px-3.5 py-3 text-sm">
          <p className="text-muted-foreground">Chưa có sản phẩm nào trong kênh. Thêm sản phẩm để AI nói đúng thông tin.</p>
          <Button asChild variant="outline" size="sm">
            <Link href={`/channels/${projectId}/products`}><Plus /> Thêm sản phẩm</Link>
          </Button>
        </div>
      ) : chosen.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed bg-muted/30 px-3.5 py-3 text-sm">
          <p className="text-muted-foreground">
            {unusedCount > 0
              ? `Chưa chọn sản phẩm · có ${unusedCount} sản phẩm mới chưa làm video.`
              : 'Chưa chọn sản phẩm (không bắt buộc).'}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={openDialog}>
            <Plus /> Chọn sản phẩm
          </Button>
        </div>
      ) : (
        <div className={cn('grid gap-2', chosen.length > 1 && 'sm:grid-cols-2')}>
          {chosen.map((p) => {
            const thumb = thumbOf(p);
            return (
              <div key={p.id} className="flex items-center gap-2.5 rounded-lg border border-primary/40 bg-accent/40 p-2.5">
                <ProductThumb thumb={thumb} />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="line-clamp-2 text-sm font-medium leading-snug" title={p.name}>{p.name}</p>
                  {(p.brand || p.price) && (
                    <p className="truncate text-xs text-muted-foreground">
                      {[p.brand, p.price].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  {p.link && (
                    <Button asChild variant="ghost" size="icon-sm" aria-label={`Mở trang sản phẩm ${p.name}`} title="Mở link sản phẩm">
                      <a href={p.link} target="_blank" rel="noreferrer"><ExternalLink /></a>
                    </Button>
                  )}
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Bỏ ${p.name} khỏi video`} title="Bỏ khỏi video"
                    onClick={() => toggle(p.id, false)}>
                    <X />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[85vh] flex-col gap-3 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Chọn sản phẩm cho video</DialogTitle>
            <DialogDescription>
              Chỉ hiển thị sản phẩm muốn làm trong video; sản phẩm đã làm ở các video trước được ẩn mặc định.
            </DialogDescription>
          </DialogHeader>

          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm theo tên, brand hoặc giá…" className="pl-9 pr-8" aria-label="Tìm sản phẩm" />
            {query && (
              <button type="button" aria-label="Xóa từ khóa" onClick={() => setQuery('')}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground">
                <X className="size-3.5" />
              </button>
            )}
          </div>

          {usedCount > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button type="button" size="xs" variant={scope === 'unused' ? 'secondary' : 'ghost'} onClick={() => setScope('unused')}>
                Chưa làm video ({unusedCount})
              </Button>
              <Button type="button" size="xs" variant={scope === 'all' ? 'secondary' : 'ghost'} onClick={() => setScope('all')}>
                Tất cả ({products.length})
              </Button>
            </div>
          )}

          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
            {visible.length === 0 ? (
              <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed bg-muted/30 px-4 py-8 text-center">
                <Package className="size-8 text-muted-foreground" />
                {q ? (
                  <>
                    <p className="text-sm text-muted-foreground">
                      {scope === 'unused' && hiddenMatches > 0
                        ? `Không có sản phẩm chưa làm nào khớp “${query.trim()}”.`
                        : `Không tìm thấy sản phẩm khớp “${query.trim()}”.`}
                    </p>
                    {scope === 'unused' && hiddenMatches > 0 && (
                      <Button type="button" variant="outline" size="sm" onClick={() => setScope('all')}>
                        Xem {hiddenMatches} sản phẩm đã làm trước đó
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    <p className="max-w-xs text-sm text-muted-foreground">
                      Tất cả {products.length} sản phẩm trong kênh đều đã được làm ở các video trước.
                    </p>
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button type="button" variant="outline" size="sm" onClick={() => setScope('all')}>
                        Xem sản phẩm đã làm trước đó
                      </Button>
                      <Button asChild size="sm">
                        <Link href={`/channels/${projectId}/products`}><Plus /> Thêm sản phẩm mới</Link>
                      </Button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <>
                {visible.map((p) => {
                  const checked = selectedSet.has(p.id);
                  const disabled = !checked && chosen.length >= MAX_PRODUCTS;
                  const thumb = thumbOf(p);
                  return (
                    <div key={p.id} className={cn(
                      'flex items-center gap-2 rounded-lg border p-2 transition-colors',
                      checked && 'border-primary bg-accent/60',
                      disabled && 'opacity-60',
                    )}>
                      <Label className={cn('flex min-w-0 flex-1 items-center gap-3 font-normal', disabled ? 'cursor-not-allowed' : 'cursor-pointer')}>
                        <Checkbox checked={checked} disabled={disabled} onCheckedChange={(c) => toggle(p.id, !!c)} />
                        <ProductThumb thumb={thumb} />
                        <span className="min-w-0 flex-1 space-y-0.5">
                          <span className="line-clamp-2 text-sm leading-snug font-medium" title={p.name}>{p.name}</span>
                          {(p.brand || p.price) && (
                            <span className="block truncate text-xs text-muted-foreground">
                              {[p.brand, p.price].filter(Boolean).join(' · ')}
                            </span>
                          )}
                          {p.usedVideoCount > 0 && (
                            <Badge variant="outline" className="mt-0.5 text-[11px] font-normal text-muted-foreground">
                              Đã làm {p.usedVideoCount} video trước đó
                            </Badge>
                          )}
                        </span>
                      </Label>
                      {p.link && (
                        <Button asChild variant="ghost" size="icon-sm" aria-label={`Mở trang sản phẩm ${p.name}`} title="Mở link sản phẩm">
                          <a href={p.link} target="_blank" rel="noreferrer"><ExternalLink /></a>
                        </Button>
                      )}
                    </div>
                  );
                })}
                {hiddenMatches > 0 && (
                  <p className="pt-1 text-center text-xs text-muted-foreground">
                    Còn {hiddenMatches} sản phẩm đã làm trước đó khớp từ khóa.{' '}
                    <button type="button" className="font-medium text-primary underline" onClick={() => setScope('all')}>
                      Hiện tất cả
                    </button>
                  </p>
                )}
              </>
            )}
          </div>

          <DialogFooter className="shrink-0 sm:items-center sm:justify-between">
            <Button asChild variant="ghost" size="sm" className="justify-center px-2 text-muted-foreground sm:justify-start">
              <Link href={`/channels/${projectId}/products`}><Plus /> Thêm sản phẩm mới</Link>
            </Button>
            <div className="flex items-center justify-end gap-3">
              <span className="text-xs text-muted-foreground">
                {chosen.length > 0 ? `Đã chọn ${chosen.length}/${MAX_PRODUCTS}` : 'Chưa chọn'}
              </span>
              <Button type="button" onClick={() => setOpen(false)}>Xong</Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </fieldset>
  );
}

function ProductThumb({ thumb }: { thumb?: string | null }) {
  return (
    <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted">
      {thumb
        // eslint-disable-next-line @next/next/no-img-element -- ảnh nhỏ phục vụ từ máy
        ? <img src={mediaUrl(thumb)} alt="" className="h-full w-full object-cover" />
        : <Package className="size-5 text-muted-foreground" />}
    </span>
  );
}
