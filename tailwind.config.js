// Rebuild after changing classes: npx tailwindcss@3.4.17 -c tailwind.config.js -i website/styles.src.css -o website/styles.css
module.exports = {
  content: ['./website/*.js', './website/index.html'],
  safelist: ['fire', 'ember', 'sun', 'leaf', 'stone', 'critical'].map(c => 'bg-' + c).concat(['fire', 'fire2', 'ember', 'sun', 'leaf', 'leaf2', 'stone', 'critical', 'ink'].map(c => 'text-' + c)),
  theme: { extend: { colors: { deep: '#0a1524', navy: '#0e1b2f', panel: '#152743', line: '#22375a', line2: '#35507a', ink: '#eaf1fa', soft: '#c5d3e4', mute: '#a9bbd1', forest: '#1f7a49', leaf: '#4cc47f', leaf2: '#5fd392', ember: '#ff8c1f', sun: '#f7d13d', fire: '#ff4a3d', fire2: '#ff6f63', critical: '#ff6a35', stone: '#93a5bd' } } }
};
