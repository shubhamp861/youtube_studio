const sharp = require('sharp');

const svg = `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <!-- Room Wall (Cream) -->
  <rect width="1920" height="740" fill="#f4ebd9"/>
  <!-- Room Corner Line -->
  <line x1="380" y1="0" x2="380" y2="740" stroke="#18181b" stroke-width="5"/>
  <line x1="0" y1="740" x2="1920" y2="740" stroke="#18181b" stroke-width="7"/>

  <!-- Hanging Ceiling Lamp -->
  <g transform="translate(960, 0)">
    <line x1="0" y1="0" x2="0" y2="100" stroke="#18181b" stroke-width="6"/>
    <!-- Yellow Lampshade -->
    <path d="M-150,150 L150,150 L100,90 L-100,90 Z" fill="#fde047" stroke="#18181b" stroke-width="6" stroke-linejoin="round"/>
    <ellipse cx="0" cy="150" rx="150" ry="25" fill="#fef08a" stroke="#18181b" stroke-width="6"/>
  </g>

  <!-- Wooden Floor with Planks -->
  <rect y="740" width="1920" height="340" fill="#4a3728"/>
  <g stroke="#18181b" stroke-width="5">
    <line x1="200" y1="740" x2="20" y2="1080"/>
    <line x1="450" y1="740" x2="280" y2="1080"/>
    <line x1="720" y1="740" x2="590" y2="1080"/>
    <line x1="960" y1="740" x2="890" y2="1080"/>
    <line x1="1200" y1="740" x2="1190" y2="1080"/>
    <line x1="1450" y1="740" x2="1510" y2="1080"/>
    <line x1="1700" y1="740" x2="1820" y2="1080"/>
  </g>

  <!-- Washing Machine in Center -->
  <g transform="translate(960, 740)">
    <!-- Base Body -->
    <rect x="-220" y="-420" width="440" height="420" rx="14" fill="#ffffff" stroke="#18181b" stroke-width="7"/>
    <!-- Top Control Panel Divider -->
    <line x1="-220" y1="-340" x2="220" y2="-340" stroke="#18181b" stroke-width="6"/>
    <!-- Detergent drawer -->
    <rect x="-190" y="-400" width="100" height="40" rx="6" fill="#f1f5f9" stroke="#18181b" stroke-width="5"/>
    <line x1="-105" y1="-385" x2="-105" y2="-375" stroke="#18181b" stroke-width="5"/>
    <!-- Dial buttons -->
    <circle cx="20" cy="-380" r="18" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <circle cx="20" cy="-380" r="5" fill="#18181b"/>
    <circle cx="85" cy="-380" r="18" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <circle cx="85" cy="-380" r="5" fill="#18181b"/>
    <circle cx="150" cy="-380" r="18" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <circle cx="150" cy="-380" r="5" fill="#18181b"/>

    <!-- Round Glass Door -->
    <circle cx="0" cy="-170" r="135" fill="#1e293b" stroke="#18181b" stroke-width="9"/>
    <!-- Glass reflections / Water Swirl -->
    <circle cx="0" cy="-170" r="110" fill="#0f172a"/>
    <path d="M-80,-170 Q-40,-250 40,-200 Q100,-150 70,-110 Q40,-70 -30,-90 Q-90,-110 -60,-170" fill="none" stroke="#60a5fa" stroke-width="12" stroke-linecap="round" opacity="0.8"/>
    <path d="M-40,-180 Q0,-220 50,-170 Q30,-120 -20,-130" fill="none" stroke="#93c5fd" stroke-width="8" stroke-linecap="round" opacity="0.9"/>
    <!-- Door handle notch -->
    <rect x="110" y="-190" width="16" height="40" rx="6" fill="#94a3b8" stroke="#18181b" stroke-width="5"/>
  </g>

  <!-- Laundry Basket on the Right with Shirt -->
  <g transform="translate(1360, 740)">
    <!-- Blue Plastic Laundry Basket -->
    <path d="M-130,-160 L130,-160 L105,0 L-105,0 Z" fill="#2563eb" stroke="#18181b" stroke-width="7" stroke-linejoin="round"/>
    <!-- Basket rim -->
    <rect x="-140" y="-180" width="280" height="24" rx="8" fill="#1d4ed8" stroke="#18181b" stroke-width="6"/>
    <!-- Basket vertical cutouts -->
    <g fill="#18181b" opacity="0.9">
      <rect x="-85" y="-140" width="14" height="110" rx="7"/>
      <rect x="-35" y="-140" width="14" height="110" rx="7"/>
      <rect x="15" y="-140" width="14" height="110" rx="7"/>
      <rect x="65" y="-140" width="14" height="110" rx="7"/>
    </g>
    <!-- White shirt draped over rim -->
    <path d="M40,-220 Q70,-240 100,-220 Q140,-180 150,-130 Q160,-90 145,-70 Q130,-75 120,-100 Q110,-140 90,-160 Z" 
          fill="#ffffff" stroke="#18181b" stroke-width="6" stroke-linejoin="round"/>
    <!-- Shirt collar/crease -->
    <path d="M70,-225 L85,-200 L110,-215" fill="none" stroke="#94a3b8" stroke-width="4"/>
  </g>
</svg>
`;

sharp(Buffer.from(svg))
  .png()
  .toFile('doodle_washing_machine_scene.png')
  .then(() => console.log('doodle_washing_machine_scene.png created!'))
  .catch(err => console.error(err));
