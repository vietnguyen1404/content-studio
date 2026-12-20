import { expect, test } from 'vitest';
import { isOutfit, prepareKeyword, toHot } from '../lib/accesstrade';

// Dữ liệu dạng API thật trả về (2026-12-11).
const raw = (title: string, sold = 1000, rate = '0.0648', shop = 'Shop', extra: { has_inventory?: boolean; category_chains?: { local_name?: string }[] } = {}) => ({
  id: '1', title, detail_link: 'https://shop.tiktok.com/view/product/1?region=VN', units_sold: sold, main_image_url: 'https://x/y.jpeg',
  shop: { name: shop }, sales_price: { minimum_amount: '99999.6' }, commission: { rate, amount: '5384.66403' },
  ...extra,
});

test('đọc sản phẩm: tỉ lệ hoa hồng dạng phân số đổi ra phần trăm, giá làm tròn', () => {
  expect(toHot(raw('Áo vest nữ'))).toMatchObject({ commissionPct: 6.48, commissionVnd: 5385, price: 100000, sold: 1000 });
  expect(toHot(raw('Áo', 1, '0.11666')).commissionPct).toBe(11.67);
});

test('tự thêm từ khóa "nữ" khi bật chế độ lọc đồ nữ', () => {
  expect(prepareKeyword('áo blazer', true)).toBe('áo blazer nữ');
  expect(prepareKeyword('quần ống rộng', true)).toBe('quần ống rộng nữ');
  expect(prepareKeyword('set đồ nữ', true)).toBe('set đồ nữ');
  expect(prepareKeyword('áo blazer', false)).toBe('áo blazer');
});

test('chỉ giữ outfit nữ đã bán được và có hoa hồng', () => {
  const ok = (t: string, sold?: number, rate?: string, shop?: string, extra?: { has_inventory?: boolean; category_chains?: { local_name?: string }[] }) =>
    isOutfit(toHot(raw(t, sold, rate, shop, extra)));

  // Đồ nữ hợp lệ (kể cả tiêu đề gõ tổ hợp NFD, có lớp lót trong, giày/túi nữ, tên shop có "Viet Nam"/"miền nam")
  expect(ok('Áo VEST NÚT BỌC NỮ- BL03, có đệm vai')).toBe(true);
  expect(ok('Chân Váy Dáng Dài Midi Xẻ Sau')).toBe(true);
  expect(ok('ÁO THUN BABY TEE TRƠN NHIỀU MÀU')).toBe(true);
  expect(ok('La Merci - A\u0301o Sơ Mi Nư\u0303 Xược Tay Dài')).toBe(true); // NFD decomposed Unicode
  expect(ok('Chân váy nữ chữ A có lót trong dáng ngắn')).toBe(true);
  expect(ok('Váy LỆCH VAI buộc nơ 2 lớp lót kèm quần bảo hộ')).toBe(true);
  expect(ok('(SẴN) Áo blazer dáng rộng hai lớp', 1000, '0.0648', 'Tiktik Viet Nam')).toBe(true);
  expect(ok('Set Bộ Suông Nữ 3 Món Tay Dài', 1000, '0.0648', 'Tổng kho đồ bộ miền nam')).toBe(true);
  expect(ok('Quần Ống Rộng Nữ Vải Đũi Dáng Suông Unisex Women Pants')).toBe(true);
  expect(ok('Giày Cao Gót Nữ 7 Phân Nơ Cạnh')).toBe(true);
  expect(ok('(Tặng Móc Gấu) Túi Xách Nữ Thắt Nơ Cao Cấp')).toBe(true);

  // Loại đồ ngủ / trẻ em / trung niên / không bán được / không hoa hồng / hết hàng
  expect(ok('Váy Ngủ 2 Dây Lụa Satin')).toBe(false);
  expect(ok('Bộ Vít Cúc Quần Jean 42 Chi Tiết')).toBe(false);
  expect(ok('BỘ VEST TRUNG NIÊN CAO CẤP')).toBe(false);
  expect(ok('100pcs móng chân giả', 0)).toBe(false);
  expect(ok('Chân váy chữ A', 0)).toBe(false);
  expect(ok('Chân váy chữ A', 50, '0')).toBe(false);
  expect(ok('Áo blazer nữ 2 lớp', 100, '0.05', 'Shop', { has_inventory: false })).toBe(false);

  // Loại đồ nam / menswear / unisex không rõ đồ nữ / shop đồ nam
  expect(ok('Áo sơ mi nam công sở')).toBe(false);
  expect(ok('Áo Khoác Cadigan Unisex chất nỉ tăm Menswear Jacket')).toBe(false);
  expect(ok('Áo Khoác Kaki Có Cúc GODMOTHER Form Crop Unisex Cổ Bẻ')).toBe(false);
  expect(ok('Quần Kaki Smart-tab Pattern Khaki Pants Form Suông')).toBe(false);
  expect(ok('Giày Chunky Derby Mẫu Mới 2026')).toBe(false);
  expect(ok('Quần âu ống đứng vải co giãn', 1000, '0.0648', 'Quỳnh Nga Shop Quần âu nam')).toBe(false);

  // Loại dụng cụ gia đình / đồ trong nhà / đồng phục y tế / danh mục phi thời trang nữ
  expect(ok('Pin chính hãng Maxell CR2032 Lithium 3V')).toBe(false);
  expect(ok('Uni Vim nước tẩy bồn cầu nhà tắm chai xanh dương 500ML')).toBe(false);
  expect(ok('Set quà tặng máy cạo râu Enchen Mini6 kèm túi xách')).toBe(false);
  expect(ok('Giàn phơi quần áo inox 2 tầng chắc chắn')).toBe(false);
  expect(ok('Túi giặt quần áo lưới dày bảo vệ đồ máy giặt')).toBe(false);
  expect(ok('Bàn ủi hơi nước cầm tay cho áo sơ mi')).toBe(false);
  expect(ok('Bộ Scrubs Bác Sĩ, quần áo phòng mổ', 1000, '0.0648', 'Blouse y tế cao cấp Hào Quang')).toBe(false);
  expect(ok('Áo khoác basic dáng rộng', 1000, '0.0648', 'Shop', { category_chains: [{ local_name: 'Thời trang nam' }] })).toBe(false);
  expect(ok('Set 3 hộp đựng quần áo', 1000, '0.0648', 'Shop', { category_chains: [{ local_name: 'Nhà cửa & Đời sống' }] })).toBe(false);
});
