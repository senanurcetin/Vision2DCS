import { chromium } from 'playwright';
import { mkdir, readFile } from 'node:fs/promises';

const baseUrl = process.env.BROWSER_SMOKE_URL ?? 'http://127.0.0.1:4173/';
const output = 'artifacts/browser-smoke';
await mkdir(output, { recursive: true });

const drawing = await readFile('samples/flow-control-loop/drawing.png');
const project = {
  format: 'vision2dcs-project',
  version: 1,
  project: {
    id: 'smoke-synthetic',
    name: 'Offline Chromium QA',
    date: 'Synthetic fixture',
    imageUrl: 'data:image/png;base64,' + drawing.toString('base64'),
    instruments: [{
      id: 'tag-1', tagName: 'PT-101', equipmentType: 'Transmitter',
      signalType: 'AI', description: 'Synthetic pressure measurement',
      engineeringUnits: 'barg', pcs7BlockType: 'MonAnL',
      abb800xaObject: 'AI_Object', confidence: 'high', reviewed: false,
    }],
  },
};

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1, reducedMotion: 'reduce',
  });
  const apiRequests = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/api/')) apiRequests.push(request.url());
  });
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });

  // Test both the local developer mode and the static public demo build.
  const publicMode = process.env.VITE_VISION2DCS_PUBLIC_DEMO === 'true';
  if (publicMode) {
    if (await page.getByRole('button', { name: 'Process Diagram' }).count()) {
      throw new Error('A public static demo must not expose a nonfunctional paid AI action.');
    }
    if (await page.getByRole('button', { name: 'Unlock AI' }).count()) {
      throw new Error('A public static demo must not ask visitors for an operator secret.');
    }
    await page.getByText('Offline demo · no AI calls').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Explore sample project' }).click();
  } else {
    // Local operators can unlock AI without persisting their token in the browser.
    const processButton = page.getByRole('button', { name: 'Process Diagram' });
    if (await processButton.isEnabled()) throw new Error('Unconfigured AI must be locked.');
    const sessionToken = 'offline-browser-smoke-token-32-characters-minimum';
    await page.getByLabel('Operator-issued AI access token').fill(sessionToken);
    await page.getByRole('button', { name: 'Unlock AI' }).click();
    if (!(await processButton.isEnabled())) throw new Error('Operator token entry did not enable the AI button.');
    if (await page.evaluate(token => Object.values(localStorage).some(value => value.includes(token)), sessionToken)) {
      throw new Error('An operator token leaked into browser localStorage.');
    }
    await page.getByRole('button', { name: 'Clear AI token' }).click();
    if (await processButton.isEnabled()) throw new Error('Clearing access must lock AI again.');
    await page.getByRole('button', { name: 'Load sample P&ID' }).click();
  }
  const sampleRows = page.locator('table tbody tr');
  await sampleRows.first().locator('input').first().waitFor({ state: 'visible' });
  if (await sampleRows.count() !== 5) throw new Error('Offline sample must contain five synthetic instrument rows.');
  if (await sampleRows.first().locator('input').first().inputValue() !== 'FT-101') {
    throw new Error('Offline sample did not expose the labelled flow transmitter.');
  }
  if (await page.getByRole('button', { name: 'NEXUSENA TAG MAP' }).isEnabled()) {
    throw new Error('Synthetic example must still require engineer review.');
  }
  await page.getByText('Local review: 0/5 tags').waitFor();
  const reviewProgress = page.getByRole('progressbar', { name: 'Human-reviewed instrument coverage' });
  if (await reviewProgress.getAttribute('value') !== '0') {
    throw new Error('Review readiness must start at zero for a synthetic project.');
  }
  // The selected synthetic project must remain open after a full reload.
  await page.waitForFunction(() => localStorage.getItem('dcs_selected_project_id')?.startsWith('demo-'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await sampleRows.first().locator('input').first().waitFor({ state: 'visible' });
  if (await sampleRows.first().locator('input').first().inputValue() !== 'FT-101') {
    throw new Error('Selected synthetic project disappeared after refresh.');
  }
  await page.getByText('Synthetic sample · 5 draft tags', { exact: false }).waitFor();
  // Inspect and edit a declared directed link without ever calling an AI API.
  const flowTarget = page.getByLabel('Signal target for FT-101');
  if (await flowTarget.inputValue() !== 'FIC-101') throw new Error('Synthetic signal graph is missing FT->FIC.');
  await flowTarget.fill('ZZ-999');
  await page.getByText('Directed signal target ZZ-999 does not exist', { exact: false }).first()
    .waitFor({ state: 'visible' });
  await flowTarget.fill('FIC-101');
  const linkCsv = page.getByRole('button', { name: 'SIGNAL LINKS CSV' });
  if (await linkCsv.isEnabled()) throw new Error('Link edit must revoke review.');
  await page.getByRole('button', { name: 'HMI Topology' }).click();
  await page.getByText('Declared directed link').waitFor({ state: 'visible' });
  await page.getByText('Inferred layout only').waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'P&ID View' }).click();

  // Entirely local and keyboard-driven alarm learning experience. No AI call,
  // control API or vendor interface may be contacted by this teaching screen.
  await page.getByRole('button', { name: 'Training Lab' }).click();
  const training = page.getByRole('region', { name: 'Offline cause and effect lab' });
  await training.waitFor({ state: 'visible' });
  const level = training.getByRole('slider', { name: /LT-201/ });
  await level.focus();
  await level.press('End');
  if (!(await training.getByText('Trip latch:', { exact: false }).textContent()).includes('ACTIVE')) {
    throw new Error('High synthetic level failed to set the local trip latch.');
  }
  await training.getByRole('button', { name: 'Acknowledge local alarm' }).click();
  if (!(await training.getByText('Trip latch:', { exact: false }).textContent()).includes('ACTIVE')) {
    throw new Error('Acknowledgement improperly cleared a synthetic trip latch.');
  }
  await level.press('Home');
  await training.getByRole('button', { name: 'Attempt simulated reset' }).click();
  if (!(await training.getByText('Trip latch:', { exact: false }).textContent()).includes('clear')) {
    throw new Error('Clear-range reset did not release the local synthetic latch.');
  }
  await training.getByLabel('Inject synthetic sensor fault').check();
  await training.getByText('UNKNOWN', { exact: true }).waitFor({ state: 'visible' });
  await training.getByRole('button', { name: 'Reactor feed flow' }).click();
  await training.getByRole('slider', { name: /FT-101/ }).waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'Research Evidence' }).click();
  const research = page.getByRole('region', { name: 'Offline research evidence viewer' });
  await research.waitFor({ state: 'visible' });
  await research.getByText('No measured evaluation report loaded', { exact: false }).waitFor();
  // A deterministic browser-TEST-only record (not bundled as purported Gemini
  // evidence). Its validated counts exercise the real local JSON reader.
  const testReport = {
    schemaVersion: 1, model: 'browser-smoke-unverified',
    generatedAt: '2026-10-21T00:00:00.000Z',
    sampleCount: 1, scoring: 'canonical-tag-microaverage',
    samples: [{
      name: 'test-only-drawing', drawingSha256: 'a'.repeat(64),
      expectedSha256: 'b'.repeat(64),
      score: { expected: 1, extracted: 1, matched: 1, missed: [],
        unexpected: [], signalCorrect: 1, blockCorrect: 1 },
    }],
    summary: { precision: 1, recall: 1, f1: 1, signalAccuracy: 1, blockAccuracy: 1 },
  };
  const evidenceInput = research.getByLabel('Select a local source-hashed report');
  await evidenceInput.setInputFiles({
    name: 'test-only-report.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(testReport)),
  });
  await research.getByText('browser-smoke-unverified').waitFor({ state: 'visible' });
  await research.getByText('test-only-drawing').first().waitFor({ state: 'visible' });
  if (!((await research.getByText('Lowest observed tag F1:', { exact: false }).textContent())
    .includes('test-only-drawing'))) {
    throw new Error('Offline research viewer did not identify the actual scored drawing.');
  }
  await evidenceInput.setInputFiles({
    name: 'tampered-report.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({
      ...testReport, summary: { ...testReport.summary, f1: 0.5 },
    })),
  });
  await research.getByRole('alert').waitFor({ state: 'visible' });
  if (await research.getByText('browser-smoke-unverified').count()) {
    throw new Error('A forged report left stale accepted evidence visible.');
  }
  await page.getByRole('button', { name: 'Scan Stress' }).click();
  const stress = page.getByRole('region', { name: 'Offline scan robustness lab' });
  await stress.waitFor({ state: 'visible' });
  const stressHash = stress.getByLabel('Stressed image SHA-256');
  await stressHash.waitFor({ state: 'visible' });
  const originalStressHash = await stressHash.textContent();
  if (!/^[a-f0-9]{64}$/.test(originalStressHash ?? '')) {
    throw new Error('The offline stress lab did not compute its RGBA SHA-256.');
  }
  const stressSeed = stress.getByLabel('Reproduction seed');
  await stressSeed.fill('43');
  await page.waitForFunction(previous => {
    const digest = document.querySelector('output[aria-label="Stressed image SHA-256"]')?.textContent;
    return Boolean(digest) && digest !== previous;
  }, originalStressHash);
  await stressSeed.fill('42');
  await page.waitForFunction(original =>
    document.querySelector('output[aria-label="Stressed image SHA-256"]')?.textContent === original,
    originalStressHash);
  const stressPromise = page.waitForEvent('download');
  await stress.getByRole('button', { name: 'Download synthetic degraded PNG' }).click();
  const stressDownload = await stressPromise;
  if (stressDownload.suggestedFilename() !== 'vision2dcs-stress-seed-42.png' ||
      (await readFile(await stressDownload.path())).length < 100) {
    throw new Error('The reproducible scan-stress download was not generated.');
  }
  await page.getByRole('button', { name: 'Tag Management' }).click();

  // Destructive row operations must not execute when consent is dismissed.
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Delete FIC-101' }).click();
  if (await sampleRows.count() !== 5) {
    throw new Error('Dismissing instrument deletion consent lost engineering data.');
  }

  // The five draft rows require individual local engineer-review actions.
  for (const tag of ['FT-101', 'FIC-101', 'FCV-101', 'PT-102', 'TT-103']) {
    await page.getByRole('button', { name: 'Mark ' + tag + ' reviewed' }).click();
  }
  if (!(await linkCsv.isEnabled())) throw new Error('Review should enable declared link export.');
  await page.getByText('Local review: 5/5 tags').waitFor();
  await page.getByText('Concept exports eligible', { exact: false }).waitFor();
  const linksPromise = page.waitForEvent('download');
  await linkCsv.click();
  const linksDownload = await linksPromise;
  if (!linksDownload.suggestedFilename().endsWith('_Signal_Links.csv')) {
    throw new Error('Directed link CSV has an unexpected filename.');
  }
  const linksText = await readFile(await linksDownload.path(), 'utf8');
  if (!linksText.includes('FT-101;FIC-101') || !linksText.includes('FIC-101;FCV-101') ||
      linksText.includes('PT-102;') || !linksText.includes('not certified')) {
    throw new Error('Signal CSV contains an invented inferred edge or omits a declared edge.');
  }

  const backupInput = page.locator('input[accept="application/json,.json"]');
  await backupInput.setInputFiles({
    name: 'offline-project.vision2dcs.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(project)),
  });

  const tagInput = page.locator('table tbody tr').first().locator('input').first();
  await tagInput.waitFor({ state: 'visible' });
  if (await tagInput.inputValue() !== 'PT-101') throw new Error('Synthetic tag was not loaded.');

  const tagMap = page.getByRole('button', { name: 'NEXUSENA TAG MAP' });
  const undo = page.getByRole('button', { name: 'Undo instrument edit' });
  const redo = page.getByRole('button', { name: 'Redo instrument edit' });
  if (await tagMap.isEnabled()) throw new Error('Unreviewed concept export must be blocked.');
  if (await undo.isEnabled() || await redo.isEnabled()) throw new Error('Undo history must start empty.');

  await page.getByRole('button', { name: 'Mark PT-101 reviewed' }).click();
  if (!(await tagMap.isEnabled())) throw new Error('Explicit review should unlock the concept export.');

  // Capture actual downloaded bytes so browser Blob URLs and CSV/XML formatting
  // are tested end-to-end, rather than only verifying the buttons' disabled state.
  const tagPromise = page.waitForEvent('download');
  await tagMap.click();
  const tagDownload = await tagPromise;
  if (tagDownload.suggestedFilename() !== 'nexusena-tag-map-v1.json') {
    throw new Error('NEXUSENA contract download has the wrong filename.');
  }
  const mapText = await readFile(await tagDownload.path(), 'utf8');
  const map = JSON.parse(mapText);
  if (Buffer.byteLength(mapText) > 1024 * 1024 ||
      map.schema !== 'nexusena.industrial.tag-map.v1' ||
      map.mode !== 'read-only' || map.tags.length !== 1 ||
      map.tags[0].tag !== 'PT-101' || map.tags[0].signalType !== 'AI' ||
      map.source.product !== 'Vision2DCS' ||
      mapText.includes('data:image/') || mapText.includes('GEMINI_API_KEY')) {
    throw new Error('Downloaded tag-map is not a bounded read-only engineering contract.');
  }

  const siemensPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'SIEMENS PCS7' }).click();
  const siemensDownload = await siemensPromise;
  const siemens = await readFile(await siemensDownload.path(), 'utf8');
  if (!siemensDownload.suggestedFilename().endsWith('_Siemens_PCS7.csv') ||
      !siemens.includes('Tag Name;Description;Block Type;Signal Type;Engineering Units') ||
      !siemens.includes('PT-101') || !siemens.includes('MonAnL')) {
    throw new Error('Siemens concept CSV has invalid headers or tag mappings.');
  }

  const abbPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'ABB 800xA' }).click();
  const abbDownload = await abbPromise;
  const abb = await readFile(await abbDownload.path(), 'utf8');
  if (!abbDownload.suggestedFilename().endsWith('_ABB_800xA.xml') ||
      !abb.includes('<ABB_800xA_Import') ||
      !abb.includes('Name="PT-101"') ||
      !abb.includes('<Property Name="SignalType">AI</Property>')) {
    throw new Error('ABB concept XML does not contain the checked tag data.');
  }

  await tagInput.fill('PT-102');
  if (!(await undo.isEnabled())) throw new Error('Tag edit should enable undo.');
  if (await tagMap.isEnabled()) throw new Error('Tag edit should revoke prior review.');

  await undo.click();
  if (await tagInput.inputValue() !== 'PT-101') throw new Error('Undo did not restore the original tag.');
  if (await tagMap.isEnabled()) throw new Error('Undo must not resurrect engineering review.');
  if (!(await redo.isEnabled())) throw new Error('Undo should enable redo.');

  await redo.click();
  if (await tagInput.inputValue() !== 'PT-102') throw new Error('Redo did not restore the edited tag.');
  if (await tagMap.isEnabled()) throw new Error('Redo must not restore engineering approval.');

  // An invalid backup must not overwrite the existing project.
  await backupInput.setInputFiles({
    name: 'invalid.vision2dcs.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...project, version: 99 })),
  });
  await page.getByRole('alert').waitFor({ state: 'visible' });
  if (await tagInput.inputValue() !== 'PT-102') throw new Error('Invalid import changed existing project.');

  // Browser project history is persisted, but undo stacks stay in memory
  // and no previous human-review flag may be revived by a refresh.
  await page.waitForFunction(() => localStorage.getItem('dcs_selected_project_id')?.startsWith('proj-'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await tagInput.waitFor({ state: 'visible' });
  if (await tagInput.inputValue() !== 'PT-102') {
    throw new Error('Last-selected edited project was not restored after reload.');
  }
  if (await tagMap.isEnabled() || await undo.isEnabled() || await redo.isEnabled()) {
    throw new Error('Refresh restored stale review claims or in-memory editing history.');
  }

  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    await page.locator('header').waitFor({ state: 'visible' });
    await page.screenshot({ path: output + '/nexusena-' + width + '.png', animations: 'disabled' });
  }
  // Distinct offline engineering example: same-origin image, 6 draft rows,
  // two declared connections and independent project history.
  await page.getByRole('button', { name: 'Tank-level sample' }).click();
  const tankRows = page.locator('table tbody tr');
  // A previous project is already visible when the async image read begins;
  // do not count its rows before the new scenario has actually committed.
  await page.getByLabel('Signal target for LT-201').waitFor({ state: 'visible' });
  if (await tankRows.count() !== 6 ||
      await tankRows.first().locator('input').first().inputValue() !== 'LT-201') {
    throw new Error('Tank-level scenario is not a separate six-tag engineering case.');
  }
  await page.getByText('Synthetic sample · 6 draft tags', { exact: false }).waitFor();
  if (await page.getByRole('button', { name: 'NEXUSENA TAG MAP' }).isEnabled()) {
    throw new Error('Alternate demo must never inherit previous human review flags.');
  }
  if (await page.getByLabel('Signal target for LT-201').inputValue() !== 'LIC-201' ||
      await page.getByLabel('Signal target for LIC-201').inputValue() !== 'LV-201') {
    throw new Error('Alternate demo connections differ from the checked-in reference labels.');
  }
  if (apiRequests.length) throw new Error('Offline browser smoke unexpectedly called paid AI API routes.');
  console.log('Chromium smoke PASS: both independent synthetic P&IDs, directed signal graph and CSV, session continuity, NEXUSENA/Siemens/ABB downloads, review gate and 375/768/1440 viewports.');
} finally {
  await browser.close();
}
