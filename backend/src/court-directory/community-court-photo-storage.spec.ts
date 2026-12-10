import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { watermarkFrontonsNetPhoto } from './community-court-photo-storage';

describe('Frontons.net photo attribution', () => {
  it('burns a visible watermark into the served JPEG while preserving its dimensions', async () => {
    const source = await sharp({ create: { width: 800, height: 500, channels: 3, background: '#ffffff' } }).jpeg().toBuffer();
    const result = await watermarkFrontonsNetPhoto(source);
    const metadata = await sharp(result).metadata();
    const topLeft = await sharp(await sharp(result).extract({ left: 20, top: 20, width: 80, height: 40 }).png().toBuffer()).stats();
    const watermarkArea = await sharp(await sharp(result).extract({ left: 550, top: 450, width: 50, height: 35 }).png().toBuffer()).stats();
    const watermarkText = await sharp(await sharp(result).extract({ left: 615, top: 455, width: 120, height: 35 }).png().toBuffer()).stats();

    expect(metadata).toMatchObject({ format: 'jpeg', width: 800, height: 500 });
    expect(topLeft.channels[0].mean).toBeGreaterThan(240);
    expect(watermarkArea.channels[0].mean).toBeLessThan(180);
    expect(watermarkText.channels[0].mean).toBeGreaterThan(watermarkArea.channels[0].mean + 15);
  }, 15_000);
});
