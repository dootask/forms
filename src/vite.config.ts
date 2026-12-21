import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { nitro } from 'nitro/vite'

// 插件挂载在主程序的 /apps/forms 前缀下，资源 URL 与路由都要带这个 base。
// 与 router.tsx 的 basepath、0.1.0/nginx.conf、0.1.0/config.yml 保持四处一致。
const config = defineConfig({
  base: '/apps/forms/',
  resolve: { tsconfigPaths: true },
  plugins: [
    nitro({
      // 显式保持 Nitro 静态资源根路径为 '/'，对齐 0.1.0/nginx.conf 中
      // `/apps/forms/assets/ -> http://forms:3000/assets/` 的剥前缀转发，
      // 避免新版 Nitro 继承 Vite base 后对 `/assets/*` 返回 302 导致循环重定向。
      baseURL: '/',
      rollupConfig: { external: [/^@sentry\//] },
    }),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
})

export default config
