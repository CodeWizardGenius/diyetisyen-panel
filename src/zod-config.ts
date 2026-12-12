import { z } from "zod";

/**
 * Strict CSP (`script-src 'self'`) altında Zod'un `new Function` ile çalışan
 * JIT parser derleyicisini kapatır. Bu, `script-src 'unsafe-eval'` eklemeye
 * gerek bırakmaz; doğrulama davranışı aynı kalır, yalnızca yorumlanmış yoldan çalışır.
 */
z.config({ jitless: true });

export {};
