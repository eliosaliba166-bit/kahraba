// Browser stub: the SigV4 / AWS credential providers are only used by server code with awsCredentialsProvider.
export const fromNodeProviderChain = () => { throw new Error('not available in the browser'); };
export const fromEnv = fromNodeProviderChain, fromIni = fromNodeProviderChain, fromTemporaryCredentials = fromNodeProviderChain, fromCognitoIdentityPool = fromNodeProviderChain;
export class SignatureV4 { constructor() { throw new Error('not available in the browser'); } }
export class Sha256 { constructor() { throw new Error('not available in the browser'); } }
export default {};
