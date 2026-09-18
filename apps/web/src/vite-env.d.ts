/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Origin of the API when it is not served behind the same host. Empty = same origin. */
  readonly VITE_API_URL?: string;
}
