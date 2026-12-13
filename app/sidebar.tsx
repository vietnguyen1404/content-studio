'use client';
// Thanh bên trái: chọn kênh, các mục của kênh, cài đặt. Thêm tính năng mới = thêm một mục vào NAV.
import { Clapperboard, Flame, Newspaper, Package, Plus, Sparkles, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/app/client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarMenu,
  SidebarMenuButton, SidebarMenuItem, SidebarRail, SidebarTrigger,
} from '@/components/ui/sidebar';
import { cn } from '@/lib/utils';

type Channel = { id: string; name: string };

const NAV = [
  { href: '/hot', label: 'Sản phẩm hot', icon: Flame, match: /^\/channels\/[^/]+\/hot$/ },
  { href: '', label: 'Video', icon: Clapperboard, match: /^\/channels\/[^/]+(\/videos\/.*)?$/ },
  { href: '/posts', label: 'Bài đăng', icon: Newspaper, match: /^\/channels\/[^/]+\/posts$/ },
  { href: '/characters', label: 'Nhân vật', icon: UserRound, match: /^\/channels\/[^/]+\/characters$/ },
  { href: '/products', label: 'Sản phẩm', icon: Package, match: /^\/channels\/[^/]+\/products$/ },
];

/** Kênh đang làm việc: lấy từ đường dẫn, không có thì kênh dùng gần nhất (cookie), rồi kênh đầu tiên. */
function useChannel(channels: Channel[], remembered?: string) {
  const id = /^\/channels\/([0-9a-f-]{36})/.exec(usePathname())?.[1] ?? remembered;
  return channels.find((c) => c.id === id) ?? channels[0];
}

export function AppSidebar({ channels, remembered, aiConnected }: { channels: Channel[]; remembered?: string; aiConnected: boolean }) {
  const path = usePathname();
  const router = useRouter();
  const channel = useChannel(channels, remembered);
  const [newOpen, setNewOpen] = useState(false);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href={`/channels/${channel.id}`}>
                <span className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <Clapperboard className="size-4" />
                </span>
                <span className="grid leading-tight">
                  <span className="font-bold">Content Studio</span>
                  <span className="text-xs text-muted-foreground">Video ngắn cho TikTok, Reels</span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Kênh đang làm</SidebarGroupLabel>
          <SidebarGroupContent className="space-y-2">
            <div className="group-data-[collapsible=icon]:hidden">
              <Select value={channel.id} onValueChange={(v) => router.push(`/channels/${v}`)}>
                <SelectTrigger aria-label="Chọn kênh" className="w-full bg-background font-semibold"><SelectValue /></SelectTrigger>
                <SelectContent>{channels.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <SidebarMenu>
              {NAV.map(({ href, label, icon: Icon, match }) => (
                <SidebarMenuItem key={label}>
                  <SidebarMenuButton asChild tooltip={label} isActive={match.test(path) && path.startsWith(`/channels/${channel.id}`)}>
                    <Link href={`/channels/${channel.id}${href}`}><Icon /> <span>{label}</span></Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
              <SidebarMenuItem>
                <SidebarMenuButton tooltip="Kênh mới" onClick={() => setNewOpen(true)} className="text-muted-foreground">
                  <Plus /> <span>Kênh mới</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="Cài đặt AI" isActive={path === '/settings'}>
              <Link href="/settings">
                <Sparkles /> <span>Cài đặt AI</span>
                <span className={cn('ml-auto size-2 shrink-0 rounded-full', aiConnected ? 'bg-emerald-500' : 'bg-amber-400')}
                  aria-label={aiConnected ? 'Đã kết nối' : 'Chưa kết nối'} />
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
      <NewChannelDialog open={newOpen} onOpenChange={setNewOpen} />
    </Sidebar>
  );
}

/** Thanh trên cùng của vùng nội dung: nút thu/mở sidebar và tên kênh. */
export function TopBar({ channels, remembered }: { channels: Channel[]; remembered?: string }) {
  const channel = useChannel(channels, remembered);
  return (
    <header className="sticky top-0 z-20 flex h-12 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur">
      <SidebarTrigger className="-ml-1" aria-label="Thu gọn hoặc mở thanh bên" />
      <span aria-hidden className="mr-1 h-4 w-px bg-border" />
      <span className="truncate text-sm font-medium text-muted-foreground">{channel.name}</span>
    </header>
  );
}

const PLATFORMS = [['tiktok', 'TikTok'], ['facebook_reels', 'Facebook Reels'], ['youtube_shorts', 'YouTube Shorts']] as const;

function NewChannelDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [platforms, setPlatforms] = useState<string[]>(['tiktok', 'facebook_reels']);
  async function submit() {
    try {
      const { id } = await api<{ id: string }>('/api/channels', 'POST', { name, platforms });
      onOpenChange(false);
      setName('');
      router.push(`/channels/${id}`);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tạo kênh mới</DialogTitle>
          <DialogDescription>Mỗi kênh có nhân vật, sản phẩm và video riêng.</DialogDescription>
        </DialogHeader>
        <form id="new-channel" className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <div className="space-y-2">
            <Label htmlFor="channel-name">Tên kênh</Label>
            <Input id="channel-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="Ví dụ: Góc nhà xinh" required />
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Đăng lên</legend>
            {PLATFORMS.map(([v, label]) => (
              <Label key={v} className="flex items-center gap-2 font-normal">
                <Checkbox checked={platforms.includes(v)}
                  onCheckedChange={(c) => setPlatforms((p) => (c ? [...p, v] : p.filter((x) => x !== v)))} />
                {label}
              </Label>
            ))}
          </fieldset>
        </form>
        <DialogFooter>
          <Button type="submit" form="new-channel" disabled={!name.trim()}>Tạo kênh</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
