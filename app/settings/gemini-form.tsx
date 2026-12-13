'use client';
import { CheckCircle2, ExternalLink, KeyRound, TriangleAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/app/client';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function GeminiForm({ source, model }: { source: 'app' | 'env' | null; model: string }) {
  const router = useRouter();
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  async function connect() {
    setBusy(true);
    try {
      await api('/api/settings/gemini', 'POST', { apiKey: key });
      setKey('');
      toast.success('Đã kết nối Gemini');
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function disconnect() {
    await api('/api/settings/gemini', 'DELETE');
    router.refresh();
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><KeyRound className="size-5" /> Gemini API</CardTitle>
        <CardDescription>Model: {model} (bậc miễn phí)</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {source === 'env' ? (
          <div className="space-y-1 rounded-lg bg-emerald-50 p-4 text-emerald-900">
            <p className="flex items-center gap-2 font-medium"><CheckCircle2 className="size-5" /> Đã kết nối bằng key trong file .env</p>
            <p className="text-sm">Muốn đổi key: sửa dòng <code>GEMINI_API_KEY</code> trong file <code>.env</code> rồi tắt và mở lại app.</p>
          </div>
        ) : source === 'app' ? (
          <div className="flex items-center justify-between gap-4 rounded-lg bg-emerald-50 p-4 text-emerald-900">
            <p className="flex items-center gap-2 font-medium"><CheckCircle2 className="size-5" /> Đã kết nối</p>
            <Button variant="outline" size="sm" onClick={disconnect}>Ngắt kết nối</Button>
          </div>
        ) : (
          <>
            <ol className="list-decimal space-y-2 pl-5 text-sm">
              <li>
                Mở{' '}
                <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary underline">
                  Google AI Studio <ExternalLink className="size-3" />
                </a>{' '}
                và đăng nhập bằng tài khoản Google.
              </li>
              <li>Bấm <b>Create API key</b>, rồi copy key.</li>
              <li>Dán vào ô dưới đây và bấm <b>Kết nối</b>.</li>
            </ol>
            <p className="text-sm text-muted-foreground">
              Để lần sau không phải dán lại: tạo file <code>.env</code> trong thư mục app (copy từ <code>.env.example</code>),
              ghi <code>GEMINI_API_KEY=key-của-bạn</code>, rồi tắt và mở lại app. Hoặc dán tạm vào ô dưới đây:
            </p>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); connect(); }}>
              <Label htmlFor="key" className="sr-only">API key</Label>
              <Input id="key" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Dán API key vào đây" className="h-10" />
              <Button type="submit" size="lg" className="h-10 px-5" disabled={busy || key.trim().length < 10}>
                {busy ? 'Đang kiểm tra…' : 'Kết nối'}
              </Button>
            </form>
          </>
        )}
        <Alert>
          <TriangleAlert />
          <AlertTitle>Để chắc chắn không mất tiền</AlertTitle>
          <AlertDescription>
            Dùng key của project <b>chưa bật thanh toán (billing)</b> trong Google AI Studio. Project đã bật thanh toán thì Google tính phí theo lượt dùng.
            Ở bậc miễn phí, Google được dùng nội dung bạn gửi để cải thiện sản phẩm.
          </AlertDescription>
        </Alert>
        <p className="text-xs text-muted-foreground">
          Key dán vào ô chỉ giữ trong lúc app đang mở. Key trong file <code>.env</code> được nhớ lâu dài; file này nằm trên máy bạn và không bị đưa lên git.
        </p>
      </CardContent>
    </Card>
  );
}
