import type { NextConfig } from 'next';

const config: NextConfig = {
  // Hai gói này tìm binary theo vị trí của chính chúng; đóng gói vào bundle sẽ làm sai đường dẫn.
  serverExternalPackages: ['ffmpeg-static', '@ffprobe-installer/ffprobe'],
  devIndicators: false,
};
export default config;
