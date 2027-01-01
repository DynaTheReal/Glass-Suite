// Findet den Anmelde-Code in einer Mail. Nur auf diesem PC, ohne KI, in unter einer Millisekunde.
const WORT = /(?:bestätigungs|sicherheits|verifizierungs|anmelde|einmal|zugangs|login|aktivierungs|prüf|zugriffs)[- ]?(?:code|pin|kennwort|passwort|nummer)|einmal(?:code|pin)|(?<![a-zäöüß])(?:code|kode|pin|tan|otp|passcode|2fa)(?![a-zäöüß])|verification|verify|one[- ]?time|security code|sign[- ]?in|log[- ]?in|anmeld|einlogg|bestätig|verifizier/i;
const KERN = /code|kode|(?<![a-z])pin(?![a-z])|otp|passcode|einmal|one[- ]?time/i;
const FALSCH = /(?:bestell|rechnungs|auftrags|kunden|sendungs|order|invoice|tracking|vorgangs|ticket|artikel|gutschein|rabatt|promo|coupon|plz|tel|telefon|fax|hrb|ust)[a-zäöüß]*[ .:#-]*(?:nr|nummer|number|no|code)?[ .:#-]*$/i, WERBUNG = /gutschein|rabatt|coupon|promo ?code|discount|% (?:off|rabatt)/i;
function findeCode(text) {
  const s = ' ' + String(text || '').replace(/[\u034f\u200b-\u200f\u2060\ufeff\u00ad]/g, '').replace(/https?:\/\/\S+|\S+@\S+/g, ' ').replace(/[\u00a0\s]+/g, ' ') + ' '; if (!WORT.test(s)) return null;
  const kern = [...s.matchAll(new RegExp(KERN.source, 'gi'))].map(m => m.index), R = /(?<![\w.,:\/#€$+-])(?:[A-Z]{1,3}-)?(\d{3}[ -]\d{3}|\d{4,8}|(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{5,8}|\d(?: \d){3,7})(?![\w\/€$%-]|[.,:]\d| ?(?:€|eur|uhr|%))/g; let best = null, m;
  while ((m = R.exec(s))) {
    const roh = m[1], c = roh.replace(/[ -]/g, ''), vor = s.slice(Math.max(0, m.index - 28), m.index), nah = Math.min(...kern.map(i => Math.abs(i - m.index)), 999); let p = 0;
    if (/^(?:19|20)\d\d$/.test(c) && nah > 25) continue; if (FALSCH.test(vor)) continue; if (/\d[ \/-]?$/.test(vor)) continue;
    p += c.length === 6 ? 40 : c.length === 5 || c.length === 4 || c.length === 8 || c.length === 7 ? 22 : 8; p += nah < 20 ? 45 : nah < 60 ? 30 : nah < 160 ? 14 : 0; if (/^\d+$/.test(c)) p += 8; if (/(?:code|pin|lautet|ist|is|:)[ :]*$/i.test(vor)) p += 25; if (WERBUNG.test(s)) p -= 40; if (/^(?:19|20)\d\d$/.test(c)) p -= 20;
    if (!kern.length && c.length !== 6) p -= 20;
    if (!best || p > best.p) best = { code: (/^\d/.test(roh) ? c : roh), p };
  }
  return best && best.p >= 45 ? best : null;
}
// Sieht die Mail nach einer Anmeldung aus? Dann lohnt es sich, sie ganz zu lesen
const riecht = t => WORT.test(String(t || '')) && !WERBUNG.test(String(t || ''));
module.exports = { findeCode, riecht };
