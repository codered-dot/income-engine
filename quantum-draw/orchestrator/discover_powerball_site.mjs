import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

async function main() {
  const { values } = parseArgs({
    options: {
      dates: { type: 'string', required: true },
      out: { type: 'string', default: 'artifacts/data/site_video_map.json' },
    },
  });

  const targetDates = JSON.parse(fs.readFileSync(values.dates, 'utf8'));
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const mapping = {};

  try {
    for (const isoDate of targetDates) {
      const url = `https://www.powerball.com/draw-result?gc=powerball&date=${isoDate}`;
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
        const videoHref = await page.evaluate(() => {
          const iframe = document.querySelector('iframe[src*="youtube.com"], iframe[src*="youtu.be"]');
          if (iframe) return iframe.getAttribute('src');
          const link = document.querySelector('a[href*="youtube.com/watch"], a[href*="youtu.be/"]');
          return link ? link.getAttribute('href') : null;
        });
        if (videoHref) {
          mapping[isoDate] = videoHref;
        }
      } catch {
        // Skip date cleanly on transient timeout
      }
    }
  } finally {
    await browser.close();
  }

  fs.mkdirSync(path.dirname(values.out), { recursive: true });
  fs.writeFileSync(values.out, JSON.stringify(mapping, null, 2));
  console.log(JSON.stringify({ discovered: Object.keys(mapping).length, out: values.out }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
