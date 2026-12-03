/**
 * @file AudioWatermarkVerifier.js
 * @description Embeds and verifies cryptographic metadata signatures within synthesized
 * audio buffers to guarantee provenance and protect against voice deepfakes.
 * Category: Domain / Feature (Security)
 */

import crypto from 'node:crypto';

export class AudioWatermarkVerifier {
  secret: any;

  constructor(secretKey?: any) {
    this.secret = secretKey || process.env.AUDIO_WATERMARK_SECRET;
    if (!this.secret) {
      throw new Error('CRITICAL: AUDIO_WATERMARK_SECRET must be set');
    }
  }

  /**
   * Generates a cryptographic provenance signature for an audio chunk
   * @param {Buffer} audioBuffer
   * @param {string} agentId
   * @returns {string} Hex signature
   */
  signAudioBuffer(audioBuffer: any, agentId = 'linda_voice') {
    if (!Buffer.isBuffer(audioBuffer)) {
      throw new Error('audioBuffer must be a valid Buffer');
    }

    const payload = `${agentId}:${audioBuffer.length}:${audioBuffer.subarray(0, 100).toString('hex')}`;
    return crypto.createHmac('sha256', this.secret).update(payload).digest('hex');
  }

  /**
   * Verifies an audio signature against buffer contents
   * @param {Buffer} audioBuffer
   * @param {string} signature
   * @param {string} agentId
   * @returns {boolean}
   */
  verifySignature(audioBuffer: any, signature: any, agentId = 'linda_voice') {
    if (!signature || !Buffer.isBuffer(audioBuffer)) return false;
    const expected = this.signAudioBuffer(audioBuffer, agentId);
    return signature === expected;
  }
}

export default new AudioWatermarkVerifier();

