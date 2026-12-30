// Start als einzelne App. In DynaTools wird direkt src/main.js geladen.
const path = require('path');
require('./dyna')({ id: 'glasslink', name: 'GlassLink', icon: path.join(__dirname, 'src', 'icon.png'), start: () => require('./src/main.js') });
