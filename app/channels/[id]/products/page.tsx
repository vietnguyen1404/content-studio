import { PageTitle } from '@/app/page-title';
import { assets, products } from '@/lib/db';
import { Library, PRODUCT } from '../library';

export default async function ProductsPage({ params }: PageProps<'/channels/[id]/products'>) {
  const { id } = await params;
  const items = products(id).map((x) => ({ ...x, refIds: JSON.parse(x.ref_ids) as string[] }));
  const images = assets(id).filter((a) => a.kind === 'image').map(({ id, thumb_path, file_name }) => ({ id, thumb_path, file_name }));
  return (
    <div className="space-y-6">
      <PageTitle title="Sản phẩm" description="Sản phẩm affiliate. AI chỉ nói những điểm bạn cho phép; ảnh thật giúp Flow vẽ đúng sản phẩm." />
      <Library projectId={id} config={PRODUCT} items={items} images={images} />
    </div>
  );
}
