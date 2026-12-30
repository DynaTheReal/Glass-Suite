// Start als einzelne App. In DynaTools wird direkt src/main.js geladen.
const path = require('path');
require('./dyna')({ id: 'jarvis', name: 'Jarvis', icon: path.join(__dirname, 'src', 'ui', 'icon.png'), start: () => require('./src/main.js') });
