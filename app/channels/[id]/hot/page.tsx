import { PageTitle } from '@/app/page-title';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { HotProducts } from './hot';

export default async function HotPage({ params }: PageProps<'/channels/[id]/hot'>) {
  const { id } = await params;
  return (
    <div className="space-y-6">
      <PageTitle title="Sản phẩm hot" description="Outfit đang bán chạy trên TikTok Shop (qua AccessTrade). Bấm “Làm video” để thêm sản phẩm vào thư viện và tạo video." />
      {process.env.ACCESSTRADE_TOKEN ? <HotProducts projectId={id} /> : (
        <Alert>
          <AlertTitle>Chưa có token AccessTrade</AlertTitle>
          <AlertDescription>Thêm <code>ACCESSTRADE_TOKEN=…</code> vào file <code>.env</code> (lấy ở trang profile publisher AccessTrade), rồi chạy lại app.</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
