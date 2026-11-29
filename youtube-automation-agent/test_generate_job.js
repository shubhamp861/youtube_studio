const fs = require('fs');

async function run() {
  const sampleText = fs.readFileSync('examples/sample-production-sheet.txt', 'utf8');

  console.log('Sending generate request for first 5 scenes in draft mode...');
  const res = await fetch('http://localhost:3456/api/prompt-pipeline/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      scriptText: sampleText,
      previewMode: true,
      sceneLimit: 10,
      includeAmbience: true
    })
  });

  const data = await res.json();
  console.log('Response:', data);

  const jobId = data.result?.id || data.jobId;
  if (!jobId) {
    console.error('No jobId returned!');
    return;
  }
  console.log(`Polling job ${jobId}...`);

  while (true) {
    await new Promise(r => setTimeout(r, 1500));
    const statusRes = await fetch(`http://localhost:3456/api/jobs/${jobId}`);
    const job = await statusRes.json();
    console.log(`Job status: ${job.status} (${job.progress}%) - stage: ${job.stage}`);

    if (job.status === 'completed') {
      console.log('SUCCESS! Video generated:', job.production_id);
      break;
    }
    if (job.status === 'failed') {
      console.error('FAILED! Error:', job.error);
      break;
    }
  }
}

run().catch(console.error);
