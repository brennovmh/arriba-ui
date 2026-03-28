import type { RendererApi } from '../../../shared/ipc';

declare global {
  interface Window {
    arribaApi: RendererApi;
  }
}

export {};
