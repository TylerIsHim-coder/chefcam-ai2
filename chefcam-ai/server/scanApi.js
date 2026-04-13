/**
 * POST /api/scan — normalize client images to data URLs and run vision scan.
 */

const { scanFridgeImages } = require('./scanHandler');

/**
 * @param {string} im
 * @returns {string|null}
 */
function normalizeImageInput(im) {
  if (typeof im !== 'string') return null;
  const s = im.trim();
  if (!s) return null;
  if (s.startsWith('data:image/')) return s;
  const clean = s.replace(/\s/g, '');
  if (!clean) return null;
  if (clean.startsWith('iVBORw0KGgo')) return `data:image/png;base64,${clean}`;
  return `data:image/jpeg;base64,${clean}`;
}

/**
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
async function handleScanPost(req, res) {
  try {
    const raw = req.body?.images;
    if (!Array.isArray(raw) || raw.length === 0) {
      return res.status(400).json({
        error: 'Body must include images: string[] (data URLs or raw base64 JPEG/PNG)',
      });
    }
    if (raw.length > 3) {
      return res.status(400).json({ error: 'At most 3 images per scan' });
    }
    const images = [];
    for (let i = 0; i < raw.length; i++) {
      const normalized = normalizeImageInput(raw[i]);
      if (!normalized || !normalized.startsWith('data:image/')) {
        return res.status(400).json({
          error: `images[${i}] must be a data:image/... URL or raw base64`,
        });
      }
      images.push(normalized);
    }
    const ingredients = await scanFridgeImages(images);
    res.json({ ingredients });
  } catch (err) {
    console.error('[POST /api/scan]', err);
    res.status(500).json({
      error: typeof err?.message === 'string' ? err.message : 'Scan failed',
    });
  }
}

module.exports = { handleScanPost, normalizeImageInput };
