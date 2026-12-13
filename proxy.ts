import { type NextRequest, NextResponse } from 'next/server';
import { isAllowed } from './lib/http';

export function proxy(req: NextRequest) {
  if (!isAllowed(req.method, req.headers.get('host'), req.headers.get('origin')))
    return new NextResponse('Forbidden', { status: 403 });
  // Nhớ kênh vừa xem để trang chủ và trang Cài đặt mở đúng kênh.
  const channel = /^\/channels\/([0-9a-f-]{36})/.exec(req.nextUrl.pathname)?.[1];
  if (channel && req.cookies.get('studio_channel')?.value !== channel) {
    const res = NextResponse.next();
    res.cookies.set('studio_channel', channel, { path: '/', sameSite: 'lax', maxAge: 60 * 60 * 24 * 365 });
    return res;
  }
}
