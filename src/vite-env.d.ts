/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

declare module 'prismjs/components/*';

interface ImportMetaEnv {
  readonly VITE_BASE_PATH?: string;
  readonly VITE_ENABLE_MOVIE_LOOKUP?: string;
  readonly VITE_MOVIE_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
