// Geht beim Start etwas schief, soll nur DynaMail leer bleiben und nicht ganz DynaTools hängen
try { require('./main'); } catch (e) { console.log('[mail] Start ging nicht: ' + e.stack); }
