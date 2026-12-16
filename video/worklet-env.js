// The AudioWorklet scope lacks a few things the DeepFilterNet glue (df.js) looks for.
// Evaluated before df.js (imported first by worklet.js).
if (typeof globalThis.TextDecoder === 'undefined') {
  globalThis.TextDecoder = class {
    decode(bytes) {
      if (!bytes) return '';
      let s = '';
      for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
      try { return decodeURIComponent(escape(s)); } catch { return s; }
    }
  };
}
if (typeof globalThis.crypto === 'undefined') {
  // Only used to seed hash maps inside the engine, never for anything secret.
  globalThis.crypto = { getRandomValues(a) { for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 256) | 0; return a; } };
}
