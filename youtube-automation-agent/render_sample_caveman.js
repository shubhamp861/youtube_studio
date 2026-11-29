const sharp = require('sharp');
const fs = require('fs');

const svg = `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="sky" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#73777d"/>
      <stop offset="65%" stop-color="#888c91"/>
      <stop offset="65%" stop-color="#b89368"/>
      <stop offset="100%" stop-color="#997349"/>
    </linearGradient>
  </defs>

  <!-- Sky and Ground -->
  <rect width="1920" height="1080" fill="url(#sky)"/>
  <line x1="0" y1="700" x2="1920" y2="700" stroke="#1f2937" stroke-width="6" stroke-linecap="round"/>

  <!-- Ground Cracks / Detail -->
  <path d="M100 750 L200 780 L180 830 M600 720 L660 760 L750 750 M1200 760 L1280 800" stroke="#78532f" stroke-width="4" fill="none"/>

  <!-- Bare Tree on the Left -->
  <g transform="translate(240, 700)">
    <path d="M0,0 Q-20,-160 -15,-300 Q-10,-400 10,-460" stroke="#2b2015" stroke-width="26" fill="none" stroke-linecap="round"/>
    <path d="M-15,-300 Q-70,-360 -130,-410" stroke="#2b2015" stroke-width="16" fill="none" stroke-linecap="round"/>
    <path d="M-15,-300 Q40,-350 90,-390" stroke="#2b2015" stroke-width="14" fill="none" stroke-linecap="round"/>
    <path d="M-10,-400 Q-50,-460 -80,-500" stroke="#2b2015" stroke-width="10" fill="none" stroke-linecap="round"/>
    <path d="M10,-460 Q30,-510 50,-540" stroke="#2b2015" stroke-width="8" fill="none" stroke-linecap="round"/>
    <path d="M10,-460 Q-20,-520 -30,-550" stroke="#2b2015" stroke-width="8" fill="none" stroke-linecap="round"/>
  </g>

  <!-- Cave Entrance on the Right with Glowing Eyes -->
  <g transform="translate(1500, 700)">
    <path d="M-220,0 Q-180,-260 0,-280 Q200,-260 260,0 Z" fill="#09090b" stroke="#18181b" stroke-width="8"/>
    <!-- Glowing eyes in the dark -->
    <ellipse cx="-40" cy="-140" rx="22" ry="12" fill="#a3e635" stroke="#000" stroke-width="3" transform="rotate(15 -40 -140)"/>
    <ellipse cx="40" cy="-140" rx="22" ry="12" fill="#a3e635" stroke="#000" stroke-width="3" transform="rotate(-15 40 -140)"/>
    <ellipse cx="-38" cy="-140" rx="5" ry="10" fill="#000"/>
    <ellipse cx="38" cy="-140" rx="5" ry="10" fill="#000"/>
  </g>

  <!-- Caveman Stick Figure in Center -->
  <g transform="translate(960, 700)">
    <!-- Legs -->
    <path d="M-15,-70 L-50,0 L-20,0" stroke="#111827" stroke-width="11" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M25,-70 L55,0 L85,0" stroke="#111827" stroke-width="11" fill="none" stroke-linecap="round" stroke-linejoin="round"/>

    <!-- Fur Tunic -->
    <path d="M-45,-210 L45,-210 L65,-75 L35,-65 L10,-80 L-15,-65 L-60,-80 Z" fill="#8c582f" stroke="#111827" stroke-width="8" stroke-linejoin="round"/>
    <!-- Tunic Fur Texture -->
    <path d="M-30,-150 L-10,-130 M15,-160 L30,-140 M-20,-100 L0,-90" stroke="#543114" stroke-width="5" stroke-linecap="round"/>

    <!-- Body Spine -->
    <line x1="0" y1="-230" x2="0" y2="-180" stroke="#111827" stroke-width="11" stroke-linecap="round"/>

    <!-- Head -->
    <circle cx="0" cy="-295" r="70" fill="#ffffff" stroke="#111827" stroke-width="9"/>

    <!-- Messy Caveman Hair -->
    <path d="M-65,-310 C-85,-360 -40,-380 -20,-375 C5,-395 35,-385 55,-360 C80,-350 75,-310 65,-290" 
          fill="#3b2314" stroke="#111827" stroke-width="7" stroke-linecap="round"/>

    <!-- Face Expression (Worried / Scared) -->
    <!-- Eyes -->
    <circle cx="-24" cy="-305" r="7" fill="#111827"/>
    <circle cx="24" cy="-305" r="7" fill="#111827"/>
    <!-- Worried Eyebrows angled up in center -->
    <line x1="-38" y1="-330" x2="-14" y2="-320" stroke="#111827" stroke-width="6" stroke-linecap="round"/>
    <line x1="38" y1="-330" x2="14" y2="-320" stroke="#111827" stroke-width="6" stroke-linecap="round"/>
    <!-- Wobbly Nervous Mouth -->
    <path d="M-22,-265 Q-11,-278 0,-265 Q11,-252 22,-265" stroke="#111827" stroke-width="6" fill="none" stroke-linecap="round"/>

    <!-- Long Wooden Spear (Angled across) -->
    <g transform="rotate(-12 0 -170)">
      <line x1="-240" y1="-170" x2="300" y2="-170" stroke="#5c3818" stroke-width="12" stroke-linecap="round"/>
      <!-- Knapped Stone Spearhead -->
      <polygon points="300,-188 355,-170 300,-152 310,-170" fill="#94a3b8" stroke="#111827" stroke-width="6"/>
      <!-- Leather bindings -->
      <line x1="285" y1="-180" x2="295" y2="-160" stroke="#38210f" stroke-width="7"/>
      <!-- Hands holding spear -->
      <circle cx="-50" cy="-170" r="14" fill="#8c582f" stroke="#111827" stroke-width="6"/>
      <circle cx="70" cy="-170" r="14" fill="#8c582f" stroke="#111827" stroke-width="6"/>
    </g>

    <!-- Arms -->
    <path d="M-35,-200 Q-70,-185 -50,-170" stroke="#111827" stroke-width="10" fill="none" stroke-linecap="round"/>
    <path d="M35,-200 Q80,-185 70,-170" stroke="#111827" stroke-width="10" fill="none" stroke-linecap="round"/>
  </g>
</svg>
`;

sharp(Buffer.from(svg))
  .png()
  .toFile('doodle_caveman_scene.png')
  .then(() => console.log('doodle_caveman_scene.png created!'))
  .catch(err => console.error(err));
