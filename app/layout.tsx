import localFont from 'next/font/local';
import { cookies } from 'next/headers';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { projects } from '@/lib/db';
import { hasKey } from '@/lib/gemini';
import { cn } from '@/lib/utils';
import { AppSidebar, TopBar } from './sidebar';
import './globals.css';

// Font đóng kèm trong repo: đủ dấu tiếng Việt, không cần mạng khi build.
const sans = localFont({
  variable: '--font-sans',
  src: [
    { path: '../assets/fonts/BeVietnamPro-Regular.ttf', weight: '400' },
    { path: '../assets/fonts/BeVietnamPro-Medium.ttf', weight: '500' },
    { path: '../assets/fonts/BeVietnamPro-SemiBold.ttf', weight: '600' },
    { path: '../assets/fonts/BeVietnamPro-Bold.ttf', weight: '700' },
  ],
});

export const metadata = { title: 'Content Studio' };
export const dynamic = 'force-dynamic'; // mọi trang đọc dữ liệu từ SQLite

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies();
  const channels = projects().map(({ id, name }) => ({ id, name }));
  const remembered = jar.get('studio_channel')?.value;
  return (
    <html lang="vi" className={cn('font-sans antialiased', sans.variable)}>
      <body>
        <TooltipProvider>
          <SidebarProvider defaultOpen={jar.get('sidebar_state')?.value !== 'false'}>
            <AppSidebar channels={channels} remembered={remembered} aiConnected={hasKey()} />
            <SidebarInset>
              <TopBar channels={channels} remembered={remembered} />
              <div className="mx-auto w-full max-w-7xl px-4 py-6 md:px-8">{children}</div>
            </SidebarInset>
          </SidebarProvider>
          <Toaster position="top-center" richColors />
        </TooltipProvider>
      </body>
    </html>
  );
}
