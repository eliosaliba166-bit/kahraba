# Third-party code

`public/vendor/backend-client.js` is a browser bundle (built by `node build.mjs`) of:
- @aws-amplifygen3/backend-client-js, @aws-amplifygen3/auth-js, @aws-amplifygen3/postgrest-js 1.0.0: Apache-2.0, Amazon Web Services. Their LICENSE and NOTICE files: https://www.npmjs.com/package/@aws-amplifygen3/backend-client-js
- @supabase/postgrest-js 2.111.0: MIT
- tslib 2.8.1: 0BSD
- @simplewebauthn/browser 13.3.0: MIT
The AWS credential-provider and SigV4 modules used only by server code are replaced by a stub in the browser build (`src/browser-stub.js`).
