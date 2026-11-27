/// <reference types="vite/client" />
// True in the website build (fieldhousetv.app), false in the Mac app and local server.
export const WEB = import.meta.env.VITE_TARGET === 'web';
