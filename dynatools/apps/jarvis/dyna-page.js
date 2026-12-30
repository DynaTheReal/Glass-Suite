const q = new URLSearchParams(location.search), $ = i => document.getElementById(i), n = q.get('n'), off = !!q.get('off');
$('i').src = q.get('i'); $('h').textContent = n + ' has a new home'; $('p').textContent = off ? 'Diese App ist ausgeschaltet. ' + n + ' läuft jetzt in DynaTools.' : n + ' ist nach DynaTools umgezogen. Was soll mit dieser einzelnen App passieren?';
$('r').textContent = { rewind: 'Beide nehmen auf, F8 speichert jeden Clip doppelt.', glassdrop: 'Dein PC erscheint doppelt, und die Drop-Taste geht nur in einer App.', glasslink: 'Dein PC erscheint bei deinen Freunden doppelt.' }[q.get('f')] || 'Beide laufen dann gleichzeitig.';
$('o').textContent = n + ' dort öffnen'; $('k').textContent = n + ' geht dann in DynaTools aus und läuft wieder hier'; $('a').hidden = off; $('b').hidden = !off;
document.querySelectorAll('[data-a]').forEach(b => b.onclick = () => dyna(b.dataset.a)); $('x').onclick = () => dyna('close');
