'use client';
import { Check, ExternalLink, ImagePlus, Loader2, RefreshCw, Search, Settings, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { mediaUrl } from '@/app/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { Asset } from '@/lib/db';
import type { RefOutfitMode, Scene } from '@/lib/draft';
import {
  buildOutfitQuery,
  OUTFIT_VIBE_CHIPS,
  type OutfitImageItem,
  type OutfitSearchMode,
  type ProductVisualProfile,
} from '@/lib/outfit-query';
import { outfitSearchUrls } from '@/lib/script';
import { cn } from '@/lib/utils';
import type { Prod } from './editor';

type SearchApiResult = {
  items: OutfitImageItem[];
  cached: boolean;
  provider: 'serpapi' | 'serper' | 'cache';
  query: string;
  detected?: ProductVisualProfile | null;
};

type PickerTab = 'pinterest' | 'product' | 'recent';

type SearchOutcome =
  | { ok: true; data: SearchApiResult }
  | { ok: false; error: string; needsConfig: boolean };

async function queryOutfitApi(opts: {
  mode: OutfitSearchMode;
  q?: string;
  productId?: string;
  tag?: string;
  topic?: string;
  auto?: boolean;
  refresh?: boolean;
  signal?: AbortSignal;
}): Promise<SearchOutcome> {
  const qs = new URLSearchParams({ mode: opts.mode });
  if (opts.q?.trim()) qs.set('q', opts.q.trim());
  if (opts.productId) qs.set('productId', opts.productId);
  if (opts.tag) qs.set('tag', opts.tag);
  if (opts.topic) qs.set('topic', opts.topic);
  if (opts.auto) qs.set('auto', '1');
  if (opts.refresh) qs.set('refresh', '1');
  try {
    const res = await fetch(`/api/outfit-search?${qs}`, { signal: opts.signal });
    const data = await res.json().catch(() => ({})) as SearchApiResult & { error?: string; needsConfig?: boolean };
    if (!res.ok) return { ok: false, error: data.error || 'Không tìm được ảnh lúc này.', needsConfig: !!data.needsConfig };
    return { ok: true, data };
  } catch {
    return { ok: false, error: 'Không kết nối được tới máy chủ tìm ảnh. Hãy thử lại.', needsConfig: false };
  }
}

export function OutfitPickerDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sceneIndex: number;
  scene: Scene;
  product?: Prod;
  topic: string;
  searchConnected: boolean;
  recentOutfits: Asset[];
  usedRefByScene: Record<string, number>;
  onPickRemote: (item: OutfitImageItem, mode: RefOutfitMode, addToProduct?: boolean) => Promise<void>;
  onPickLocal: (assetId: string, mode: RefOutfitMode) => Promise<void>;
}) {
  const contextKey = `${props.product?.id ?? ''}|${props.product?.name ?? ''}|${props.scene.tag}|${props.topic}`;
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      {props.open && <OutfitPickerBody key={contextKey} {...props} />}
    </Dialog>
  );
}

function OutfitPickerBody({
  onOpenChange,
  sceneIndex,
  scene,
  product,
  topic,
  searchConnected,
  recentOutfits,
  usedRefByScene,
  onPickRemote,
  onPickLocal,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sceneIndex: number;
  scene: Scene;
  product?: Prod;
  topic: string;
  searchConnected: boolean;
  recentOutfits: Asset[];
  usedRefByScene: Record<string, number>;
  onPickRemote: (item: OutfitImageItem, mode: RefOutfitMode, addToProduct?: boolean) => Promise<void>;
  onPickLocal: (assetId: string, mode: RefOutfitMode) => Promise<void>;
}) {
  const initialPinterest = buildOutfitQuery({
    mode: 'pinterest',
    productName: product?.name,
    visualSpec: product?.visualSpec,
    brand: product?.brand,
    tag: scene.tag,
    topic,
  });
  const initialProduct = buildOutfitQuery({
    mode: 'product',
    productName: product?.name,
    brand: product?.brand,
    tag: scene.tag,
    topic,
  });

  const [tab, setTab] = useState<PickerTab>('pinterest');
  const [pinterestQuery, setPinterestQuery] = useState(initialPinterest);
  const [productQuery, setProductQuery] = useState(initialProduct);
  const [detected, setDetected] = useState<ProductVisualProfile | null>(null);
  const [results, setResults] = useState<Partial<Record<OutfitSearchMode, SearchApiResult>>>({});
  const [loading, setLoading] = useState<OutfitSearchMode | null>(searchConnected ? 'pinterest' : null);
  const [error, setError] = useState<string | null>(null);
  const [needsConfig, setNeedsConfig] = useState(!searchConnected);
  const [pickingId, setPickingId] = useState<string | null>(null);
  const [recentMode, setRecentMode] = useState<RefOutfitMode>('inspo');

  const applyOutcome = useCallback((mode: OutfitSearchMode, outcome: SearchOutcome, syncQuery = false) => {
    if (outcome.ok) {
      setNeedsConfig(false);
      setError(null);
      setResults((prev) => ({ ...prev, [mode]: outcome.data }));
      if (outcome.data.detected) setDetected(outcome.data.detected);
      if (syncQuery && outcome.data.query) {
        if (mode === 'pinterest') setPinterestQuery(outcome.data.query);
        else setProductQuery(outcome.data.query);
      }
    } else {
      if (outcome.needsConfig) setNeedsConfig(true);
      setError(outcome.error);
    }
    setLoading((cur) => (cur === mode ? null : cur));
  }, []);

  const runSearch = useCallback((mode: OutfitSearchMode, q: string, refresh = false) => {
    if (!q.trim()) return;
    setLoading(mode);
    setError(null);
    void queryOutfitApi({ mode, q, refresh }).then((outcome) => applyOutcome(mode, outcome, false));
  }, [applyOutcome]);

  // Tự nhận diện màu/kiểu từ ảnh sản phẩm (nếu có) và tìm ảnh Pinterest ngay khi mở hộp thoại.
  useEffect(() => {
    if (!searchConnected) return;
    const ctrl = new AbortController();
    void queryOutfitApi({
      mode: 'pinterest',
      q: product?.id ? undefined : initialPinterest,
      productId: product?.id,
      tag: scene.tag,
      topic,
      auto: !!product?.id,
      signal: ctrl.signal,
    }).then((outcome) => {
      if (!ctrl.signal.aborted) applyOutcome('pinterest', outcome, true);
    });
    return () => ctrl.abort();
  }, [applyOutcome, initialPinterest, product?.id, scene.tag, searchConnected, topic]);

  function handleTabChange(next: string) {
    const t = next as PickerTab;
    setTab(t);
    setError(null);
    if (t === 'recent' || !searchConnected) return;
    if (!results[t]) {
      if (t === 'product' && product?.id) {
        setLoading('product');
        void queryOutfitApi({ mode: 'product', productId: product.id, topic, auto: true })
          .then((outcome) => applyOutcome('product', outcome, true));
      } else {
        const q = t === 'pinterest' ? pinterestQuery : productQuery;
        runSearch(t, q);
      }
    }
  }

  function applyVibe(chip: (typeof OUTFIT_VIBE_CHIPS)[number]) {
    const q = buildOutfitQuery({
      mode: 'pinterest',
      productName: product?.name,
      visualSpec: detected?.visualSpec || product?.visualSpec,
      enGarment: detected?.enGarment,
      viGarment: detected?.viGarment,
      topic,
      vibeEn: chip.en,
      vibeVi: chip.vi,
    });
    setPinterestQuery(q);
    runSearch('pinterest', q);
  }

  function applyVietnameseSearch() {
    const q = buildOutfitQuery({
      mode: 'pinterest',
      productName: product?.name,
      viGarment: detected?.viGarment,
      topic,
      preferVietnamese: true,
    });
    setPinterestQuery(q);
    runSearch('pinterest', q);
  }

  async function selectRemote(item: OutfitImageItem, mode: RefOutfitMode, addToProduct = false) {
    if (pickingId) return;
    setPickingId(item.id);
    try {
      await onPickRemote(item, mode, addToProduct);
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPickingId(null);
    }
  }

  async function selectLocal(assetId: string) {
    if (pickingId) return;
    setPickingId(assetId);
    try {
      await onPickLocal(assetId, recentMode);
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPickingId(null);
    }
  }

  const fallbackLinks = outfitSearchUrls(detected?.viGarment || product?.name || topic);
  const activeSearchMode: OutfitSearchMode | null = tab === 'recent' ? null : tab;
  const activeQuery = tab === 'pinterest' ? pinterestQuery : productQuery;
  const activeResult = activeSearchMode ? results[activeSearchMode] : undefined;

  return (
    <DialogContent className="flex max-h-[88vh] flex-col gap-3 overflow-hidden sm:max-w-4xl">
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-center gap-2">
          <Sparkles className="size-4 text-primary" />
          Chọn ảnh outfit cho Cảnh {sceneIndex + 1}
          {scene.tag && <Badge variant="secondary">{scene.tag}</Badge>}
        </DialogTitle>
        <DialogDescription>
          App tự đọc ảnh sản phẩm để tìm ảnh phối đồ khớp đúng kiểu &amp; màu trên Pinterest — chọn 1 click để gắn vào cảnh.
        </DialogDescription>
      </DialogHeader>

      <Tabs value={tab} onValueChange={handleTabChange} className="flex min-h-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="pinterest">Gợi ý Pinterest</TabsTrigger>
            <TabsTrigger value="product">Ảnh sản phẩm / Shop</TabsTrigger>
            <TabsTrigger value="recent">
              Đã dùng gần đây{recentOutfits.length > 0 ? ` (${recentOutfits.length})` : ''}
            </TabsTrigger>
          </TabsList>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <a href={fallbackLinks.pinterest} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 hover:text-primary hover:underline">
              Mở Pinterest <ExternalLink className="size-3" />
            </a>
            <span>·</span>
            <a href={fallbackLinks.google} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 hover:text-primary hover:underline">
              Google Ảnh <ExternalLink className="size-3" />
            </a>
          </div>
        </div>

        {activeSearchMode && (
          <div className="space-y-2">
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                runSearch(activeSearchMode, activeQuery);
              }}>
              <Input
                value={activeQuery}
                onChange={(e) => (tab === 'pinterest' ? setPinterestQuery(e.target.value) : setProductQuery(e.target.value))}
                placeholder={tab === 'pinterest' ? 'VD: cream knit polo shirt korean outfit women' : 'VD: áo polo len kem'}
                className="h-9 flex-1 text-sm"
                disabled={loading !== null}
              />
              <Button type="submit" size="sm" className="h-9 px-3.5" disabled={loading !== null || !activeQuery.trim()}>
                {loading === activeSearchMode ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
                Tìm
              </Button>
              {activeResult && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 px-2.5"
                  title="Tìm mới từ mạng (bỏ cache cũ)"
                  disabled={loading !== null || !activeQuery.trim()}
                  onClick={() => runSearch(activeSearchMode, activeQuery, true)}>
                  <RefreshCw className={cn('size-4', loading === activeSearchMode && 'animate-spin')} />
                </Button>
              )}
            </form>

            {tab === 'pinterest' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-muted-foreground">Kiểu phối nhanh:</span>
                {OUTFIT_VIBE_CHIPS.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    disabled={loading !== null}
                    onClick={() => applyVibe(chip)}
                    className="rounded-full border bg-background px-2.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:opacity-50">
                    {chip.label}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={loading !== null}
                  onClick={applyVietnameseSearch}
                  className="rounded-full border border-primary/40 bg-primary/5 px-2.5 py-0.5 text-[11px] font-medium text-primary transition-colors hover:bg-primary/10 disabled:opacity-50">
                  Tìm tiếng Việt
                </button>
              </div>
            )}

            {(activeResult || detected) && !loading && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span className="flex flex-wrap items-center gap-1.5">
                  {detected && (
                    <Badge variant="secondary" className="h-5 gap-1 text-[10px] font-normal">
                      <Sparkles className="size-2.5" /> Ảnh SP: {detected.enGarment}
                    </Badge>
                  )}
                  {activeResult && (
                    <span>
                      Tìm thấy <b>{activeResult.items.length}</b> ảnh cho “{activeResult.query}”
                    </span>
                  )}
                </span>
                {activeResult && (
                  <Badge variant="outline" className="h-5 text-[10px] font-normal">
                    {activeResult.cached
                      ? 'Lấy từ cache trong máy (0 lượt API)'
                      : `Nguồn: ${activeResult.provider === 'serpapi' ? 'SerpApi' : 'Serper'} · đã lưu cache 7 ngày`}
                  </Badge>
                )}
              </div>
            )}
          </div>
        )}

        <TabsContent value="pinterest" className="min-h-0 flex-1 overflow-y-auto pr-1">
          <SearchResultBody
            mode="pinterest"
            loading={loading === 'pinterest'}
            error={error}
            needsConfig={needsConfig}
            items={results.pinterest?.items}
            pickingId={pickingId}
            hasProduct={!!product}
            onSelect={selectRemote}
            onRetry={() => runSearch('pinterest', pinterestQuery)}
          />
        </TabsContent>

        <TabsContent value="product" className="min-h-0 flex-1 overflow-y-auto pr-1">
          <SearchResultBody
            mode="product"
            loading={loading === 'product'}
            error={error}
            needsConfig={needsConfig}
            items={results.product?.items}
            pickingId={pickingId}
            hasProduct={!!product}
            onSelect={selectRemote}
            onRetry={() => runSearch('product', productQuery)}
          />
        </TabsContent>

        <TabsContent value="recent" className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs">
            <span className="text-muted-foreground">Chọn lại ảnh đã lưu trên máy (miễn phí 0 lượt tìm).</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setRecentMode('inspo')}
                className={cn(
                  'rounded px-2 py-0.5 text-[11px] transition-colors',
                  recentMode === 'inspo' ? 'bg-background font-medium text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground',
                )}>
                Chế độ Pinterest (3 ảnh)
              </button>
              <button
                type="button"
                onClick={() => setRecentMode('shop')}
                className={cn(
                  'rounded px-2 py-0.5 text-[11px] transition-colors',
                  recentMode === 'shop' ? 'bg-background font-medium text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground',
                )}>
                Chế độ mẫu shop (2 ảnh)
              </button>
            </div>
          </div>

          {recentOutfits.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">
              <ImagePlus className="size-7 opacity-50" />
              <p>Chưa có ảnh outfit nào được lưu trong kênh này.</p>
              <p className="text-xs">Hãy chọn ảnh từ tab Gợi ý Pinterest hoặc thả ảnh mẫu trực tiếp vào cảnh.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {recentOutfits.map((a) => {
                const usedIn = usedRefByScene[a.id];
                const isCurrent = scene.refOutfitId === a.id;
                const busy = pickingId === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    disabled={pickingId !== null}
                    onClick={() => selectLocal(a.id)}
                    className={cn(
                      'group relative overflow-hidden rounded-lg border bg-muted text-left transition-all hover:border-primary hover:shadow-sm disabled:opacity-60',
                      isCurrent && 'ring-2 ring-primary',
                    )}>
                    <div className="aspect-[3/4] w-full overflow-hidden">
                      {a.thumb_path && (
                        // eslint-disable-next-line @next/next/no-img-element -- ảnh nhỏ phục vụ từ máy
                        <img src={mediaUrl(a.thumb_path)} alt={a.file_name} className="h-full w-full object-cover transition-transform group-hover:scale-103" />
                      )}
                    </div>
                    {usedIn !== undefined && (
                      <Badge variant={isCurrent ? 'default' : 'secondary'} className="absolute top-1.5 left-1.5 text-[10px]">
                        {isCurrent ? 'Đang chọn' : `Cảnh ${usedIn + 1}`}
                      </Badge>
                    )}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-2 pt-6 text-white">
                      <span className="inline-flex items-center gap-1 text-xs font-medium">
                        {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                        {busy ? 'Đang áp dụng…' : 'Chọn ảnh này'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </DialogContent>
  );
}

function SearchResultBody({
  mode,
  loading,
  error,
  needsConfig,
  items,
  pickingId,
  hasProduct,
  onSelect,
  onRetry,
}: {
  mode: OutfitSearchMode;
  loading: boolean;
  error: string | null;
  needsConfig: boolean;
  items?: OutfitImageItem[];
  pickingId: string | null;
  hasProduct: boolean;
  onSelect: (item: OutfitImageItem, refMode: RefOutfitMode, addToProduct?: boolean) => void;
  onRetry: () => void;
}) {
  if (needsConfig) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed bg-muted/30 px-6 py-10 text-center">
        <Settings className="size-8 text-primary" />
        <div className="max-w-md space-y-1">
          <p className="text-sm font-semibold">Kết nối SerpApi miễn phí để xem ảnh Pinterest ngay tại đây</p>
          <p className="text-xs text-muted-foreground">
            SerpApi miễn phí <b>250 lượt tìm/tháng</b> (tự làm mới mỗi tháng, không cần thẻ tín dụng). App tự cache 7 ngày nên mỗi video chỉ tốn khoảng 1 lượt.
          </p>
        </div>
        <Button asChild size="sm">
          <Link href="/settings">
            <Settings className="size-4" /> Mở Cài đặt AI để dán key (1 phút)
          </Link>
        </Button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="aspect-[3/4] w-full rounded-lg" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed py-10 text-center">
        <p className="max-w-md text-sm text-destructive">{error}</p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>Thử lại</Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/settings">Kiểm tra key ở Cài đặt</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (!items || items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">
        <Search className="size-6 opacity-50" />
        <p>Chưa thấy ảnh phù hợp. Hãy thử rút gọn từ khóa hoặc bấm một chip kiểu phối ở trên.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 pb-2 sm:grid-cols-3 md:grid-cols-4">
      {items.map((item) => (
        <OutfitCard
          key={item.id}
          item={item}
          mode={mode}
          busy={pickingId === item.id}
          disabled={pickingId !== null}
          hasProduct={hasProduct}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}

function OutfitCard({
  item,
  mode,
  busy,
  disabled,
  hasProduct,
  onSelect,
}: {
  item: OutfitImageItem;
  mode: OutfitSearchMode;
  busy: boolean;
  disabled: boolean;
  hasProduct: boolean;
  onSelect: (item: OutfitImageItem, refMode: RefOutfitMode, addToProduct?: boolean) => void;
}) {
  const [src, setSrc] = useState(item.thumbUrl || item.imageUrl);
  const [broken, setBroken] = useState(false);

  if (broken) return null;

  return (
    <div className="group relative flex flex-col overflow-hidden rounded-lg border bg-card transition-all hover:border-primary hover:shadow-sm">
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-muted">
        {/* eslint-disable-next-line @next/next/no-img-element -- ảnh xem trước ngoài từ Pinterest/Google */}
        <img
          src={src}
          alt={item.title || 'Outfit gợi ý'}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => {
            if (src !== item.imageUrl) setSrc(item.imageUrl);
            else setBroken(true);
          }}
          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-103"
        />
        {item.sourceUrl && (
          <a
            href={item.sourceUrl}
            target="_blank"
            rel="noreferrer"
            title={`Xem gốc trên ${item.source}`}
            onClick={(e) => e.stopPropagation()}
            className="absolute top-1.5 right-1.5 rounded-full bg-black/65 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100 hover:bg-black">
            <ExternalLink className="size-3" />
          </a>
        )}
        {busy && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/60 text-xs font-medium text-white">
            <Loader2 className="size-5 animate-spin" />
            <span>Đang tải &amp; đọc ảnh…</span>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-1.5 p-2">
        {item.title && <p className="line-clamp-1 text-[11px] text-muted-foreground" title={item.title}>{item.title}</p>}
        {mode === 'pinterest' ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={disabled}
            className="h-7 w-full text-xs hover:bg-primary hover:text-primary-foreground"
            onClick={() => onSelect(item, 'inspo', false)}>
            Chọn outfit này
          </Button>
        ) : (
          <div className="flex flex-col gap-1">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={disabled}
              className="h-7 w-full text-[11px] hover:bg-primary hover:text-primary-foreground"
              onClick={() => onSelect(item, 'shop', false)}>
              Dùng làm mẫu shop (2 ảnh)
            </Button>
            {hasProduct && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={disabled}
                className="h-6 w-full text-[11px]"
                onClick={() => onSelect(item, 'shop', true)}>
                + Lưu ảnh SP &amp; dùng mẫu
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
