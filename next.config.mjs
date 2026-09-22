/** @type {import('next').NextConfig} */
const nextConfig = {
  // Cheerio/jsdom son pesados: los marcamos como externos en serverless
  // para reducir el tamaño del bundle de las API routes.
  experimental: {
    serverComponentsExternalPackages: ["cheerio", "jsdom", "imapflow", "nodemailer"],
  },
};

export default nextConfig;
