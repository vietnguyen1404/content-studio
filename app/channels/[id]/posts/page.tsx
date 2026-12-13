import { PageTitle } from '@/app/page-title';
import { posts } from '@/lib/db';
import { postText } from '@/lib/post';
import { Posts } from './posts';

export default async function PostsPage({ params }: PageProps<'/channels/[id]/posts'>) {
  const { id } = await params;
  const items = posts(id).map((p) => ({
    id: p.id, topic: p.topic, createdAt: p.created_at, imagePrompt: p.image_prompt,
    text: postText(p.caption, JSON.parse(p.hashtags) as string[]),
  }));
  return (
    <div className="space-y-6">
      <PageTitle title="Bài đăng" description="Mỗi ngày một bài ảnh cho fanpage: app chọn chủ đề đang hot, viết caption và hashtag, kèm prompt để tạo ảnh trong Google Flow." />
      <Posts projectId={id} items={items} />
    </div>
  );
}
