/// <reference types="vite/client" />

declare module '*.wasm?url' {
  const src: string;
  export default src;
}

declare module '*.bfm?url' {
  const src: string;
  export default src;
}

declare module '*.bin.gz?url' {
  const src: string;
  export default src;
}
