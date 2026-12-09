/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_IOT_API_KEY?: string;
  readonly VITE_SOCKET_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

