import { keySource, MODEL } from '@/lib/gemini';
import { getSerpApiQuota, searchStatus } from '@/lib/image-search';
import { GeminiForm } from './gemini-form';
import { ImageSearchForm } from './image-search-form';

export default async function SettingsPage() {
  const search = searchStatus();
  let quota = null;
  if (search.serpapi) {
    try { quota = await getSerpApiQuota(); } catch { /* bỏ qua nếu chưa kết nối được mạng */ }
  }
  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Cài đặt AI</h1>
        <p className="text-muted-foreground">Kết nối Gemini để tự viết kịch bản và SerpApi để tìm ảnh outfit Pinterest ngay trong app.</p>
      </div>
      <GeminiForm source={keySource()} model={MODEL} />
      <ImageSearchForm serpapi={search.serpapi} serper={search.serper} quota={quota} />
    </div>
  );
}
