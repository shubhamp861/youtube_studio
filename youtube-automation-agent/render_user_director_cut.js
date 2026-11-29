require('dotenv').config();
const path = require('path');
const fs = require('fs');
const { Database } = require('./database/db');
const { AIVideoGenerator } = require('./utils/ai-video-generator');
const { PromptProductionService } = require('./utils/prompt-production-service');

async function runDirectorCut() {
  console.log('=== Starting Director Cut Production ===');

  const productionSheet = `
TITLE: What Did Ancient Humans Actually Do All Day?

PART 1. TITLE & STYLE LOCK
===
TITLE: What Did Ancient Humans Actually Do All Day?
STYLE LOCK: 2D Casually Explained minimalist stick figure cartoon, warm off-white background, organic imperfect black ink lines, muted palette.

PART 5. NARRATION SCRIPT
===
Have you ever wondered what ancient humans actually did all day?
Unlike today where a machine washes your clothes while you stare at a screen, early humans spent fourteen hours a day trying not to get eaten by a bush.
So the next time you complain about slow Wi-Fi, remember: nobody tried to spear you this morning.
---

PART 6. SCENE PRODUCTION CARDS
===

SCENE 1 [0:00 - 0:06] (Hold: 6s)
IMAGE FILE: host_intro.jpg
ON-SCREEN TEXT: none
MOTION: Slow zoom in
SOUND EFFECT: none
AMBIENCE: light room tone
VOICE STARTS AT: "Have you ever wondered what ancient humans actually did all day?"
PROMPT: Casually explained host stick figure pointing index finger up with smirk

SCENE 2 [0:06 - 0:13] (Hold: 7s)
IMAGE FILE: washing_machine_room.jpg
ON-SCREEN TEXT: MODERN CONVENIENCE
MOTION: Static hold
SOUND EFFECT: whoosh
AMBIENCE: hum
VOICE STARTS AT: "Unlike today where a machine washes your clothes while you stare at a screen..."
PROMPT: Washing machine in a warm room with laundry basket and overhead cone lamp

SCENE 3 [0:13 - 0:21] (Hold: 8s)
IMAGE FILE: caveman_hunt.jpg
ON-SCREEN TEXT: SURVIVAL MODE
MOTION: Pan right
SOUND EFFECT: none
AMBIENCE: dry wind
VOICE STARTS AT: "Early humans spent fourteen hours a day trying not to get eaten by a bush."
PROMPT: Caveman in fur tunic holding spear looking nervous with glowing yellow eyes in the cave

SCENE 4 [0:21 - 0:28] (Hold: 7s)
IMAGE FILE: living_room_appliances.jpg
ON-SCREEN TEXT: YOU ARE FINE
MOTION: Static hold
SOUND EFFECT: pop
AMBIENCE: light room tone
VOICE STARTS AT: "So the next time you complain about slow Wi-Fi, remember: nobody tried to spear you this morning."
PROMPT: Stick figure shrugging in front of couch with floating appliances and green arrows
`;

  const db = new Database();
  await db.initialize();

  const credentials = {
    geminiApiKey: process.env.GEMINI_API_KEY,
    openaiApiKey: process.env.OPENAI_API_KEY
  };

  const aiVideoGen = new AIVideoGenerator(credentials, db);
  const service = new PromptProductionService(db, credentials, aiVideoGen);

  const result = await service.produceFromPromptSheet(productionSheet, {
    includeAmbience: true,
    exactTimestamps: false,
    doodleMode: 'hybrid'
  });

  console.log('Production Result:', result);
  return result;
}

runDirectorCut()
  .then(res => {
    console.log('SUCCESS! Video generated at:', res.videoPath);
    process.exit(0);
  })
  .catch(err => {
    console.error('FAILED:', err);
    process.exit(1);
  });
