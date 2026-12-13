const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

process.env.NODE_ENV = 'test';
process.env.GEMINI_API_KEY = 'test-gemini-key';
process.env.GEMINI_MODEL = 'gemini-2.5-flash';

const {
  translateReportText,
  transcribeAudioBuffer,
  isAllowedAudioMimeType,
  normalizeAudioMimeType,
  MAX_TRANSLATION_CHARS,
} = require('../src/services/generativeTriage');
const reportController = require('../src/controllers/reportController');
const { errorHandler } = require('../src/middleware/errorMiddleware');

const originalFetch = global.fetch;

describe('AI Translation & Voice Transcription', () => {
  beforeEach(() => {
    global.fetch = originalFetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('translates Kannada, Hindi, Tamil, Telugu, and mixed-language reports', async () => {
    const samples = [
      { lang: 'Kannada', input: 'ನಮ್ಮ ಬಡಾವಣೆಯಲ್ಲಿ 3 ಅಡಿ ನೀರು ತುಂಬಿದೆ, 12 ಜನ ಸಿಲುಕಿದ್ದಾರೆ.', expected: '3 feet of water has flooded our neighborhood, 12 people are trapped.' },
      { lang: 'Hindi', input: 'यहाँ करीब 20 परिवार फंसे हैं, पीने का पानी नहीं है।', expected: 'Around 20 families are trapped here, there is no drinking water.' },
      { lang: 'Tamil', input: 'எங்கள் தெருவில் மின்சாரம் இல்லை, 5 முதியவர்கள் உள்ளனர்.', expected: 'There is no electricity on our street, 5 elderly people are present.' },
      { lang: 'Telugu', input: 'మా కాలనీలో వర్షం నీరు ఎక్కువగా ఉంది, మందులు కావాలి.', expected: 'There is heavy rainwater in our colony, medicines are needed.' },
      { lang: 'Mixed', input: 'Bridge near Kalyan Nagar flooded, 10 log chhat par hain, need boat urgently.', expected: 'Bridge near Kalyan Nagar flooded, 10 people are on the roof, need boat urgently.' },
    ];

    for (const sample of samples) {
      global.fetch = async (_url, init) => {
        const body = JSON.parse(init.body);
        const promptText = body.contents[0].parts[0].text;
        assert.ok(promptText.includes(sample.input));
        return {
          ok: true,
          async json() {
            return {
              candidates: [{ content: { parts: [{ text: sample.expected }] } }],
            };
          },
        };
      };

      const result = await translateReportText(sample.input);
      assert.equal(result, sample.expected);
    }
  });

  it('rejects empty or oversized translation input and handles UNTRANSLATABLE failure state', async () => {
    await assert.rejects(() => translateReportText('   '), { statusCode: 400 });
    await assert.rejects(() => translateReportText('a'.repeat(MAX_TRANSLATION_CHARS + 1)), { statusCode: 400 });

    global.fetch = async () => ({
      ok: true,
      async json() {
        return { candidates: [{ content: { parts: [{ text: 'UNTRANSLATABLE' }] } }] };
      },
    });

    await assert.rejects(() => translateReportText('??? ###'), { statusCode: 422 });
  });

  it('validates and normalizes Safari MP4/AAC and Android WebM/Opus audio formats', async () => {
    assert.equal(isAllowedAudioMimeType('audio/mp4;codecs=mp4a.40.2'), true);
    assert.equal(isAllowedAudioMimeType('audio/webm;codecs=opus'), true);
    assert.equal(isAllowedAudioMimeType('video/mp4'), false);
    assert.equal(normalizeAudioMimeType('audio/x-m4a'), 'audio/mp4');
    assert.equal(normalizeAudioMimeType('audio/webm;codecs=opus'), 'audio/webm');

    await assert.rejects(
      () => transcribeAudioBuffer({ buffer: Buffer.alloc(0), mimeType: 'audio/webm' }),
      { statusCode: 400 }
    );
    await assert.rejects(
      () => transcribeAudioBuffer({ buffer: Buffer.from('abc'), mimeType: 'application/pdf' }),
      { statusCode: 400 }
    );

    global.fetch = async (_url, init) => {
      const body = JSON.parse(init.body);
      const inlineData = body.contents[0].parts[1].inlineData;
      assert.equal(inlineData.mimeType, 'audio/mp4');
      return {
        ok: true,
        async json() {
          return {
            candidates: [{ content: { parts: [{ text: 'ನಮಗೆ ತಕ್ಷಣ ಸಹಾಯ ಬೇಕು' }] } }],
          };
        },
      };
    };

    const transcript = await transcribeAudioBuffer({
      buffer: Buffer.from('fake-m4a-audio'),
      mimeType: 'audio/x-m4a',
    });
    assert.equal(transcript, 'ನಮಗೆ ತಕ್ಷಣ ಸಹಾಯ ಬೇಕು');
  });

  it('validates durationSeconds on transcribeAudio controller', async () => {
    const app = express();
    app.post('/transcribe', (req, res, next) => {
      req.file = { buffer: Buffer.from('audio'), mimetype: 'audio/webm' };
      req.body = { durationSeconds: '75' };
      reportController.transcribeAudio(req, res, next);
    });
    app.use(errorHandler);

    const server = await new Promise((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    try {
      const { port } = server.address();
      const res = await fetch(`http://127.0.0.1:${port}/transcribe`, { method: 'POST' });
      const data = await res.json();
      assert.equal(res.status, 400);
      assert.match(data.message, /60 seconds/);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
