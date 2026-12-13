import { expect, test } from 'vitest';
import { isOutfit, toHot } from '../lib/accesstrade';

// Dữ liệu dạng API thật trả về (2026-12-11).
const raw = (title: string, sold = 1000, rate = '0.0648') => ({
  id: '1', title, detail_link: 'https://shop.tiktok.com/view/product/1?region=VN', units_sold: sold, main_image_url: 'https://x/y.jpeg',
  shop: { name: 'Shop' }, sales_price: { minimum_amount: '99999.6' }, commission: { rate, amount: '5384.66403' },
});

test('đọc sản phẩm: tỉ lệ hoa hồng dạng phân số đổi ra phần trăm, giá làm tròn', () => {
  expect(toHot(raw('Áo vest nữ'))).toMatchObject({ commissionPct: 6.48, commissionVnd: 5385, price: 100000, sold: 1000 });
  expect(toHot(raw('Áo', 1, '0.11666')).commissionPct).toBe(11.67);
});

test('chỉ giữ outfit nữ đã bán được và có hoa hồng', () => {
  const ok = (t: string, sold?: number, rate?: string) => isOutfit(toHot(raw(t, sold, rate)));
  expect(ok("Áo VEST NÚT BỌC NỮ- BL03, có đệm vai")).toBe(true); // "nút bọc" là chi tiết áo, không phải hàng phụ kiện
  expect(ok('Chân Váy Dáng Dài Midi Xẻ Sau')).toBe(true);
  expect(ok('ÁO THUN BABY TEE TRƠN NHIỀU MÀU')).toBe(true);
  expect(ok('Váy Ngủ 2 Dây Lụa Satin')).toBe(false);
  expect(ok('Bộ Vít Cúc Quần Jean 42 Chi Tiết')).toBe(false);
  expect(ok('BỘ VEST TRUNG NIÊN CAO CẤP')).toBe(false);
  expect(ok('100pcs móng chân giả', 0)).toBe(false);
  expect(ok('Áo sơ mi nam công sở')).toBe(false);
  expect(ok('Chân váy chữ A', 0)).toBe(false); // chưa bán được cái nào
  expect(ok('Chân váy chữ A', 50, '0')).toBe(false); // không có hoa hồng
});
