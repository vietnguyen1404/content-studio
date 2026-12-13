import { notFound } from 'next/navigation';
import { project } from '@/lib/db';

export default async function ChannelLayout({ children, params }: LayoutProps<'/channels/[id]'>) {
  if (!project((await params).id)) notFound();
  return children;
}
