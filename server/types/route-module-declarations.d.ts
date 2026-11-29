declare module './routes/nina.js' {
  import type { Router } from 'express';
  const router: Router;
  export default router;
}

declare module './routes/importHistory.routes.js' {
  import type { Router } from 'express';
  const router: Router;
  export default router;
}

declare module './routes/smartImport.routes.js' {
  import type { Router } from 'express';
  const router: Router;
  export default router;
}

declare module 'qrcode-terminal' {
  const qrcodeTerminal: {
    generate(input: string, options?: { small?: boolean }, callback?: (qrcode: string) => void): void;
    setErrorLevel(errorLevel: string): void;
  };
  export default qrcodeTerminal;
}
