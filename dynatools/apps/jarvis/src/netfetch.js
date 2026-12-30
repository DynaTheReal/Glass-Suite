// Gleicher Weg ins Internet wie Chrome. Eigene Datei, damit es in DynaTools keine andere App betrifft.
const { net } = require('electron');
module.exports = (u, o = {}) => /^http:\/\/127\.0\.0\.1:(?!8099)/.test(String(u)) ? globalThis.fetch(u, o) : net.fetch(u, { credentials: 'omit', cache: 'no-store', ...o });
