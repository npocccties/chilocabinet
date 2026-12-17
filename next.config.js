/** @type {import('next').NextConfig} */

const nextConfig = {
  reactStrictMode: true,
  output: "standalone",
  // テナントの API は /t/テナントのキー/api/v1/… で受ける（Next.js の API は pages/api の下にしか置けないので振り分ける）。
  // ウォレットの提出先の URL を https://キャビネット/t/テナントのキー にすると、提出は /t/キー/api/v1/submission_badge に届く
  async rewrites() {
    return [{ source: "/t/:key/api/v1/:path*", destination: "/api/t/:key/v1/:path*" }];
  },
};

module.exports = nextConfig;
