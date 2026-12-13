import { PageTitle } from '@/app/page-title';
import { assets, characters } from '@/lib/db';
import { Library, CHARACTER } from '../library';

export default async function CharactersPage({ params }: PageProps<'/channels/[id]/characters'>) {
  const { id } = await params;
  const items = characters(id).map((x) => ({ ...x, refIds: JSON.parse(x.ref_ids) as string[] }));
  const images = assets(id).filter((a) => a.kind === 'image').map(({ id, thumb_path, file_name }) => ({ id, thumb_path, file_name }));
  return (
    <div className="space-y-6">
      <PageTitle title="Nhân vật" description="Nhân vật ảo xuất hiện trong video. Mô tả cố định và ảnh gốc giúp giữ đúng khuôn mặt qua mọi ảnh." />
      <Library projectId={id} config={CHARACTER} items={items} images={images} />
    </div>
  );
}
