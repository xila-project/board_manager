import type { Plugin } from "vite";

import { ARCHIVES, REGISTRY } from "../src/registry/addresses.ts";

/**
 * The policy of the page (decision record 0003). GitHub Pages cannot send
 * headers, so the policy is a `<meta>` element. A `<meta>` policy cannot hold
 * `frame-ancestors`, `sandbox` or a report address.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  // Data for a board, which checks its signatures (decision record 0011).
  `connect-src 'self' ${REGISTRY} ${ARCHIVES}`,
  "base-uri 'none'",
  "form-action 'none'",
  "require-trusted-types-for 'script'",
  "trusted-types 'none'",
].join("; ");

/**
 * Writes the policy before each other element of the built page. The
 * development server has no policy, because Vite adds inline styles there.
 */
export function contentSecurityPolicy(): Plugin {
  return {
    name: "xila-content-security-policy",
    apply: "build",
    transformIndexHtml: () => [
      {
        tag: "meta",
        attrs: {
          "http-equiv": "Content-Security-Policy",
          content: CONTENT_SECURITY_POLICY,
        },
        injectTo: "head-prepend",
      },
    ],
  };
}
