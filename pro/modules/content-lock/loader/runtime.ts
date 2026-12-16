import { connectContentLockCore } from './core';

declare global {
  interface Window {
    __wcvContentLock?: typeof connectContentLockCore;
  }
}

window.__wcvContentLock = connectContentLockCore;
