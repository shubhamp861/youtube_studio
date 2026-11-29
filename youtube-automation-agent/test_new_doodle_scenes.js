const { DoodleSceneEngine } = require('./utils/doodle-scene-engine');
const path = require('path');

async function test() {
  const engine = new DoodleSceneEngine();
  
  console.log('Rendering official story scene...');
  await engine.generateSceneImage(
    { sceneNumber: 99, composedImagePrompt: 'THE OFFICIAL STORY with book and feather' },
    path.join(__dirname, 'doodle_official_story.png')
  );
  
  console.log('Rendering living room appliances scene...');
  await engine.generateSceneImage(
    { sceneNumber: 100, composedImagePrompt: 'shrugging stickman in living room with sofa, washing machine, microwave and car floating above' },
    path.join(__dirname, 'doodle_living_room.png')
  );

  console.log('Done! Both scenes rendered.');
}

test().catch(console.error);
