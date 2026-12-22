/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_ADMIN_AUTH_URL?: string;
  /** "true" switches the Time conversion card on; anything else, or nothing, leaves it off. */
  readonly VITE_TIME_CONVERSION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module '*.module.css' {
  const classes: Readonly<Record<string, string>>;
  export default classes;
}
