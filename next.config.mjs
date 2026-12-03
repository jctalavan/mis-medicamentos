/** @type {import('next').NextConfig} */
const nextConfig = {
  // Next 16 genera un AGENTS.md al arrancar `next dev`; las convenciones
  // del proyecto están en CLAUDE.md, así que no se genera.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
