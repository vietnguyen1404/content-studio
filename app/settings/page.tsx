import { keySource, MODEL } from '@/lib/gemini';
import { GeminiForm } from './gemini-form';

export default function SettingsPage() {
  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Cài đặt AI</h1>
        <p className="text-muted-foreground">Kết nối Gemini để tự viết kịch bản.</p>
      </div>
      <GeminiForm source={keySource()} model={MODEL} />
    </div>
  );
}
