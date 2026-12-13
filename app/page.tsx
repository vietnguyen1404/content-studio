import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { projects } from '@/lib/db';

export default async function Home() {
  const remembered = (await cookies()).get('studio_channel')?.value;
  const all = projects();
  redirect(`/channels/${(all.find((p) => p.id === remembered) ?? all[0]).id}`);
}
