// Bundles the Amplify Gen 3 client SDK for the browser into public/vendor/backend-client.js (no framework, no CDN).
import { build } from 'esbuild';
const stub = new URL('./src/browser-stub.js', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
await build({
  entryPoints: ['src/client.js'], bundle: true, format: 'esm', platform: 'browser', minify: true, outfile: 'public/vendor/backend-client.js',
  alias: { '@aws-sdk/credential-providers': stub, '@smithy/signature-v4': stub, '@aws-crypto/sha256-js': stub },
  logLevel: 'info', legalComments: 'none'
});
