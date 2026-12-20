'use client';
import { CheckCircle2, ExternalLink, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/app/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { KeySource, SearchProvider, SerpApiQuota } from '@/lib/image-search';

type Props = {
  serpapi: KeySource;
  serper: KeySource;
  quota: SerpApiQuota | null;
};

export function ImageSearchForm({ serpapi, serper, quota: initialQuota }: Props) {
  const router = useRouter();
  const [serpapiKey, setSerpapiKey] = useState('');
  const [serperKey, setSerperKey] = useState('');
  const [busy, setBusy] = useState<SearchProvider | null>(null);
  const [quota, setQuota] = useState<SerpApiQuota | null>(initialQuota);

  async function connect(provider: SearchProvider, apiKey: string) {
    setBusy(provider);
    try {
      const res = await api<{ quota?: SerpApiQuota | null }>('/api/settings/image-search', 'POST', { provider, apiKey });
      if (provider === 'serpapi') {
        setSerpapiKey('');
        setQuota(res.quota ?? null);
        toast.success('Đã kết nối SerpApi (tìm ảnh Pinterest & sản phẩm)');
      } else {
        setSerperKey('');
        toast.success('Đã kết nối Serper.dev');
      }
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function disconnect(provider: SearchProvider) {
    await api('/api/settings/image-search', 'DELETE', { provider });
    if (provider === 'serpapi') setQuota(null);
    toast.success(provider === 'serpapi' ? 'Đã ngắt kết nối SerpApi' : 'Đã ngắt kết nối Serper');
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Search className="size-5" /> Tìm ảnh Pinterest &amp; Sản phẩm</CardTitle>
        <CardDescription>
          Tự tìm ảnh phối đồ Pinterest và ảnh mẫu sản phẩm ngay trong từng cảnh video (có cache 7 ngày trong máy để tiết kiệm lượt).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-3 rounded-lg border p-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold">SerpApi</p>
            <Badge variant="secondary">Khuyên dùng · 250 lượt/tháng miễn phí mãi mãi</Badge>
          </div>
          {serpapi === 'env' ? (
            <div className="space-y-1 rounded-lg bg-emerald-50 p-3 text-emerald-900">
              <p className="flex items-center gap-2 text-sm font-medium">
                <CheckCircle2 className="size-4" /> Đã kết nối bằng key trong file .env
                {quota && <span className="font-normal text-emerald-800">· Còn {quota.searchesLeft}/{quota.searchesPerMonth} lượt tháng này</span>}
              </p>
              <p className="text-xs">Muốn đổi key: sửa dòng <code>SERPAPI_API_KEY</code> trong file <code>.env</code> rồi khởi động lại app.</p>
            </div>
          ) : serpapi === 'app' ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-50 p-3 text-emerald-900">
              <p className="flex items-center gap-2 text-sm font-medium">
                <CheckCircle2 className="size-4" /> Đã kết nối
                {quota && <span className="font-normal text-emerald-800">· Còn {quota.searchesLeft}/{quota.searchesPerMonth} lượt tháng này</span>}
              </p>
              <Button variant="outline" size="sm" onClick={() => disconnect('serpapi')}>Ngắt kết nối</Button>
            </div>
          ) : (
            <>
              <ol className="list-decimal space-y-1.5 pl-5 text-sm">
                <li>
                  Đăng ký tài khoản miễn phí tại{' '}
                  <a href="https://serpapi.com/users/sign_up" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary underline">
                    SerpApi <ExternalLink className="size-3" />
                  </a>{' '}
                  (không cần thẻ tín dụng, tự làm mới 250 lượt mỗi tháng).
                </li>
                <li>
                  Mở mục{' '}
                  <a href="https://serpapi.com/manage-api-key" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary underline">
                    Manage API Key <ExternalLink className="size-3" />
                  </a>{' '}
                  và copy <b>Your Private API Key</b>.
                </li>
                <li>Dán vào ô dưới đây (hoặc lưu vào <code>.env</code> với tên <code>SERPAPI_API_KEY=...</code>).</li>
              </ol>
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); connect('serpapi', serpapiKey); }}>
                <Label htmlFor="serpapi-key" className="sr-only">SerpApi API key</Label>
                <Input id="serpapi-key" type="password" autoComplete="off" value={serpapiKey}
                  onChange={(e) => setSerpapiKey(e.target.value)} placeholder="Dán SerpApi key vào đây" className="h-10" />
                <Button type="submit" size="lg" className="h-10 px-5" disabled={busy !== null || serpapiKey.trim().length < 10}>
                  {busy === 'serpapi' ? 'Đang kiểm tra…' : 'Kết nối'}
                </Button>
              </form>
            </>
          )}
        </div>

        <details className="rounded-lg border p-4" open={!!serper}>
          <summary className="cursor-pointer text-sm font-medium">
            Dự phòng: Serper.dev (2.500 lượt miễn phí 1 lần, không cần thẻ)
            {serper && <span className="ml-2 text-xs font-normal text-emerald-700">✓ Đã kết nối</span>}
          </summary>
          <div className="mt-3 space-y-3">
            {serper === 'env' ? (
              <div className="space-y-1 rounded-lg bg-emerald-50 p-3 text-emerald-900">
                <p className="flex items-center gap-2 text-sm font-medium"><CheckCircle2 className="size-4" /> Đã kết nối bằng <code>SERPER_API_KEY</code> trong file .env</p>
              </div>
            ) : serper === 'app' ? (
              <div className="flex items-center justify-between gap-3 rounded-lg bg-emerald-50 p-3 text-emerald-900">
                <p className="flex items-center gap-2 text-sm font-medium"><CheckCircle2 className="size-4" /> Đã kết nối Serper.dev</p>
                <Button variant="outline" size="sm" onClick={() => disconnect('serper')}>Ngắt kết nối</Button>
              </div>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  Nếu dùng hết 250 lượt/tháng của SerpApi, bạn có thể lấy thêm 2.500 lượt miễn phí tại{' '}
                  <a href="https://serper.dev/api-key" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary underline">
                    serper.dev <ExternalLink className="size-3" />
                  </a>{' '}
                  rồi dán vào đây (hoặc ghi <code>SERPER_API_KEY=...</code> trong file <code>.env</code>).
                </p>
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); connect('serper', serperKey); }}>
                  <Label htmlFor="serper-key" className="sr-only">Serper API key</Label>
                  <Input id="serper-key" type="password" autoComplete="off" value={serperKey}
                    onChange={(e) => setSerperKey(e.target.value)} placeholder="Dán Serper key vào đây" className="h-10" />
                  <Button type="submit" size="lg" className="h-10 px-5" disabled={busy !== null || serperKey.trim().length < 10}>
                    {busy === 'serper' ? 'Đang kiểm tra…' : 'Kết nối'}
                  </Button>
                </form>
              </>
            )}
          </div>
        </details>

        <p className="text-xs text-muted-foreground">
          Mỗi lần tìm trả về 30–36 ảnh và được cache 7 ngày trong máy, nên cả 4–5 cảnh trong một video dùng chung 1 lượt tìm.
        </p>
      </CardContent>
    </Card>
  );
}
