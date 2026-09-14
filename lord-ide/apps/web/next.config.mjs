/** @type {import('next').NextConfig} */
const nextConfig = {
  // The agent runtime uses node SDKs — keep them server-side
  serverExternalPackages: ['@anthropic-ai/sdk', 'openai', 'groq-sdk', 'ollama'],
  outputFileTracingRoot: process.cwd(),
};

export default nextConfig;
