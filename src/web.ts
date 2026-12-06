/// <reference types="vite/client" />
// True in the website build (fieldhousetv.app), false in the Mac app and local server.
export const WEB = import.meta.env.VITE_TARGET === 'web';
// True in the TV box build: the Apple TV-style app for a PC plugged into a TV.
export const TV = import.meta.env.VITE_TARGET === 'tv';
