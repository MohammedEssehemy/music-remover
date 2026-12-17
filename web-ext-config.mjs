// Keeps build sources and docs out of the packaged/signed .xpi.
export default {
  ignoreFiles: ['.build', 'store', 'build', 'make-source.sh', 'sign.sh', 'download-signed.mjs', 'samples', 'web-ext-artifacts', 'build-wasm.sh', 'setup.sh', 'web-ext-config.mjs', 'README.md', 'INSTALL-ar.md', 'df/.keep', 'test-page', 'build-wasm-docker.sh'],
};
