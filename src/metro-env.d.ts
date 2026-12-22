interface ImportMetaEnv {
  readonly PROD?: boolean
  readonly VITE_METRO_RELEASE?: string
  readonly VITE_SHARED_ASSET_ROOT?: string
}

interface ImportMeta {
  glob(pattern: string, options: { query: string; import: string; eager: true }): Record<string, unknown>
  readonly env: ImportMetaEnv
}
