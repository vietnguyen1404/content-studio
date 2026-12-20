import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, expect, test } from 'vitest';
import {
  buildEnglishOutfitQuery, buildOutfitQuery, cleanProductKeyword, inferEnglishGarment, isVietnameseQuery,
} from '../lib/outfit-query';

const dir = mkdtempSync(path.join(tmpdir(), 'studio-search-'));
const cwd = process.cwd();
process.chdir(dir);
const search = await import('../lib/image-search');
afterAll(() => { process.chdir(cwd); rmSync(dir, { recursive: true, force: true }); });

test('làm sạch tag [Hàng NEW], SẴN KHO, mã SKU và tạo từ khóa Pinterest đúng món đồ', () => {
  expect(cleanProductKeyword('[Hàng NEW]Áo Thun polo Tay Ngắn Màu Sắc Đơn Giản Top Nữ P1')).toBe('Áo Thun polo Tay Ngắn');
  expect(cleanProductKeyword('SẴN KHO Áo khoác len nữ cardigan cúc đồng chất len lông thỏ dầy mềm mịn SUMIISHOP mã AL28'))
    .toBe('Áo khoác len cardigan cúc đồng');
  expect(cleanProductKeyword('[ MÀU MỚI ] Áo Thắt Eo Ôm Body DILYSHOP 315 - Cổ Tròn Tay Ngắn')).toBe('Áo Thắt Eo Ôm Body Cổ');

  expect(inferEnglishGarment('', '[Hàng NEW]Áo Thun polo Tay Ngắn Màu Sắc Đơn Giản Top Nữ P1'))
    .toBe('short sleeve polo shirt');

  // Khi có nhận diện từ ảnh SP (enGarment): tạo truy vấn tiếng Anh ngắn gọn chuẩn Pinterest.
  expect(buildOutfitQuery({
    mode: 'pinterest',
    productName: '[Hàng NEW]Áo Thun polo Tay Ngắn Màu Sắc Đơn Giản Top Nữ P1',
    enGarment: 'cream knit polo shirt',
    tag: 'ĐI LÀM',
  })).toBe('cream knit polo shirt office outfit women');

  // Chế độ tiếng Việt giữ gọn, không dính tag rác.
  expect(buildOutfitQuery({
    mode: 'pinterest',
    productName: '[Hàng NEW]Áo Thun polo Tay Ngắn Màu Sắc Đơn Giản Top Nữ P1',
    viGarment: 'áo polo len kem',
    preferVietnamese: true,
  })).toBe('phối đồ áo polo len kem nữ hàn quốc');

  expect(buildOutfitQuery({ mode: 'product', productName: 'Cardigan len đỏ đô siêu hot', brand: 'SHIRI' }))
    .toBe('SHIRI Cardigan len đỏ đô');
  expect(buildEnglishOutfitQuery('deep burgundy fine-knit cardigan, V-neck, 5 buttons'))
    .toBe('deep burgundy fine-knit cardigan V-neck korean outfit women');
  expect(isVietnameseQuery('phối đồ áo polo nữ')).toBe(true);
  expect(isVietnameseQuery('cream knit polo shirt office outfit women')).toBe(false);
});

test('lọc ảnh rác (gái xinh/SVG/ngang) và xếp hạng ưu tiên ảnh khớp đúng món đồ trên Pinterest', () => {
  const list = search.normalizeImageResults([
    { imageUrl: 'https://example.com/icon.svg', title: 'svg' },
    { imageUrl: 'http://insecure.example/a.jpg', title: 'http' },
    { imageUrl: 'https://example.com/tiny.jpg', width: 120, height: 150, title: 'tiny' },
    { imageUrl: 'https://i.pinimg.com/736x/spam.jpg', width: 736, height: 1100, title: 'Hình ảnh gái xinh mặc váy ngắn cực đẹp' },
    { imageUrl: 'https://i.pinimg.com/736x/wide.jpg', width: 1200, height: 600, title: 'wide banner polo' },
    { imageUrl: 'https://i.pinimg.com/736x/shirt.jpg', width: 736, height: 1104, title: 'Áo Sơ Mi Kẻ Sọc' },
    { imageUrl: 'https://i.pinimg.com/736x/polo.jpg', width: 736, height: 1104, title: 'Cream knit polo shirt korean outfit' },
    { imageUrl: 'https://i.pinimg.com/736x/polo.jpg?v=2', width: 736, height: 1104, title: 'duplicate' },
  ], 'pinterest', 'cream knit polo shirt korean outfit women');

  expect(list).toHaveLength(2);
  expect(list[0].imageUrl).toBe('https://i.pinimg.com/736x/polo.jpg');
  expect(list[1].imageUrl).toBe('https://i.pinimg.com/736x/shirt.jpg');
});

test('chặn URL không phải HTTPS hoặc trỏ vào mạng nội bộ (SSRF)', async () => {
  await expect(search.assertPublicHttpsUrl('http://i.pinimg.com/a.jpg')).rejects.toThrow(/HTTPS/);
  await expect(search.assertPublicHttpsUrl('https://localhost/a.jpg')).rejects.toThrow(/không được phép/);
  await expect(search.assertPublicHttpsUrl('https://127.0.0.1/a.jpg')).rejects.toThrow(/không được phép/);
  await expect(search.assertPublicHttpsUrl('https://192.168.1.1/a.jpg')).rejects.toThrow(/không được phép/);
  await expect(search.assertPublicHttpsUrl('https://169.254.169.254/latest')).rejects.toThrow(/không được phép/);
});
