import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  distDir: process.env.NEXT_DIST_DIR || ".next",
  outputFileTracingRoot: projectRoot,
  reactStrictMode: true,
  // nodemailer arma sus transportes con requires dinamicos: si el bundler lo
  // empaqueta, el envio falla en produccion pero anda en local. Se deja fuera
  // del bundle para que se resuelva desde node_modules.
  serverExternalPackages: ["nodemailer", "web-push"]
};

export default nextConfig;
