// Start als einzelne App. In DynaTools wird direkt src/main.js geladen.
const path = require('path');
require('./dyna')({ id: 'glassdrop', name: 'GlassDrop', icon: path.join(__dirname, 'build', 'icon.png'), start: () => require('./src/main.js') });
