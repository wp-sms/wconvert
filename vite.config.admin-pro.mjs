import { adminConfig } from './vite.admin-config.mjs';

export default adminConfig({
  entry: 'pro/resources/admin/src/main.tsx',
  outDir: 'pro/public/admin',
  textDomain: 'wconvert-pro',
});
