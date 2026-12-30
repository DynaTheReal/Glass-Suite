// Entscheidet, was Jarvis allein darf, wofür er fragen muss und was er nie macht
const NEVER = [/\bformat-volume\b|\bclear-disk\b|\binitialize-disk\b|\bdiskpart\b|\bformat(\.com)?\s+[a-z]:/i, /\bvssadmin\b[\s\S]*delete|\bwbadmin\b[\s\S]*delete|\bbcdedit\b/i, /set-mppreference|add-mppreference|disablerealtimemonitoring|\bwindefend\b|securityhealth/i, /(remove-item|\bdel\b|\brd\b|\brm\b|rmdir)[\s\S]*(c:\\?["']?\s*(-|$)|c:\\windows|system32|c:\\users\\?["']?\s*(-|$)|\$env:(windir|systemroot))/i, /(?<![\wäöüß])(login data|cookies|logins\.json|key4\.db|\blsass\b|mimikatz|vaultcmd|cmdkey)(?![\wäöüß])/i, /-enc(odedcommand)?\b|frombase64string/i];
const RED = /(?<![\wäöüß])(remove-|clear-|del\b|erase\b|rd\b|rm\b|rmdir\b|uninstall|stop-process|taskkill|::delete)/i;
const OKV = /^(get|select|where|foreach|sort|measure|group|convertto|convertfrom|test|resolve|split|join|compare|write)-/i, OKC = /^(format-(table|list|wide|custom)|out-(string|null|host)|new-timespan)$/i;
function check(script) {
  const s = String(script || ''); if (NEVER.some(r => r.test(s))) return { level: 'never' };
  const red = RED.test(s), bare = s.replace(/'[^']*'/g, "''"), cm = bare.match(/\b[a-z]+-[a-z]+\b/gi) || [];
  const odd = /\biex\b|\binvoke-|\[[\w.]+\]\s*::|&\s*[\w"'$(.{]|\.\s*[\\$"(]|(?<![\wäöüß])(cmd|reg|net|netsh|sc|schtasks|powershell|pwsh|wscript|cscript|mshta|rundll32|regsvr32|msiexec|curl|wget|start|saps|sc|ni|si|sp|ri|mi|cp|mv|move|copy|kill|spps|sajb|icm|ihy|set|shutdown|winget|powercfg|explorer)(?<![\wäöüß])(?!-)|\.exe\b|>|\.\w+\s*\(|`|new-object|start-/i.test(bare);
  const net = /https?:|webrequest|restmethod|webclient|bitstransfer/i.test(s);
  if (!red && !odd && !net && cm.length && cm.every(c => OKV.test(c) || OKC.test(c) || /^get-content$/i.test(c))) return { level: 'ok' };
  return { level: 'ask', red };
}
const NOCHEAT = /^(FortniteClient|FortniteLauncher|VALORANT|cs2|csgo|r5apex|RobloxPlayer|RainbowSix|EscapeFromTarkov|PUBG|TslGame|cod|bf\d|BattlefieldV|destiny2|GTA5_BE|PlayGTAV_BE)/i;
const SYSPROC = /^(system|registry|idle|csrss|smss|wininit|winlogon|services|lsass|svchost|dwm|fontdrvhost|explorer|sihost|ctfmon|conhost|audiodg|spoolsv|runtimebroker|searchhost|startmenuexperiencehost|shellexperiencehost|textinputhost|taskhostw|memory compression|securityhealth\w*|msmpeng|nissrv|norton\w*|nortonsvc|nvcontainer|nvdisplay\w*|jarvis|dynatools|\[system process\]|secure system|lsaiso|wudfhost|dllhost|wmiprvse)(\.exe)?$/i;
module.exports = { check, NOCHEAT, SYSPROC };
