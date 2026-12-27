// Solo lo que usa client/vite.config.ts, que sí pasa por tsc.
export declare const securityStamp: (headers?: Record<string, string>) => {
  name: string;
  transformIndexHtml: (html: string) => string;
};
