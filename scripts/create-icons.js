/**
 * create-icons.js
 *
 * Generates PNG icon files for the jmark Chrome extension using only
 * Node.js built-in modules (no external dependencies required).
 *
 * Creates three solid-color square PNGs at 16×16, 48×48, and 128×128 pixels
 * in the ../icons/ directory, using JIRA Blue (#0052CC) as the fill colour.
 *
 * Usage:
 *   node scripts/create-icons.js
 */

'use strict';

const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

/** CRC-32 lookup table, pre-computed once for PNG chunk integrity. */
const CRC_TABLE = buildCrcTable();

/**
 * Builds the 256-entry CRC-32 lookup table used by the PNG format.
 *
 * @returns {Uint32Array} 256-element CRC-32 table.
 */
function buildCrcTable() {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index++) {
    let value = index;
    for (let bit = 0; bit < 8; bit++) {
      value = (value & 1) ? (0xEDB88320 ^ (value >>> 1)) : (value >>> 1);
    }
    table[index] = value;
  }
  return table;
}

/**
 * Computes the CRC-32 checksum of a Buffer, as required for PNG chunks.
 *
 * @param {Buffer} buffer - Data to checksum.
 * @returns {number} Unsigned 32-bit CRC value.
 */
function computeCrc32(buffer) {
  let crc = 0xFFFFFFFF;
  for (let index = 0; index < buffer.length; index++) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buffer[index]) & 0xFF];
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

/**
 * Wraps data in a PNG chunk: [4-byte length][4-byte type][data][4-byte CRC].
 *
 * @param {string} chunkType - Four-character ASCII chunk type (e.g. 'IHDR').
 * @param {Buffer} data      - Chunk data payload.
 * @returns {Buffer} Complete PNG chunk buffer.
 */
function buildPngChunk(chunkType, data) {
  const lengthBuffer = Buffer.alloc(4);
  lengthBuffer.writeUInt32BE(data.length, 0);

  const typeBuffer = Buffer.from(chunkType, 'ascii');
  const crcValue = computeCrc32(Buffer.concat([typeBuffer, data]));

  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(crcValue, 0);

  return Buffer.concat([lengthBuffer, typeBuffer, data, crcBuffer]);
}

/**
 * Creates a minimal valid PNG file buffer for a solid-colour square image.
 *
 * @param {number} size          - Width and height in pixels.
 * @param {number} red           - Red channel value (0–255).
 * @param {number} green         - Green channel value (0–255).
 * @param {number} blue          - Blue channel value (0–255).
 * @returns {Buffer} Binary PNG file content.
 */
function createSolidColorPng(size, red, green, blue) {
  // PNG file signature: identifies the file as a PNG.
  const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR chunk: image dimensions and colour mode.
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(size, 0);   // width
  ihdrData.writeUInt32BE(size, 4);   // height
  ihdrData[8] = 8;  // bit depth: 8 bits per channel
  ihdrData[9] = 2;  // colour type: 2 = RGB (no alpha)
  // bytes 10–12: compression=0, filter=0, interlace=0 (already zero)

  // Raw image data: one filter byte per row followed by RGB pixel data.
  const bytesPerRow = 1 + size * 3;
  const rawPixelData = Buffer.alloc(size * bytesPerRow);

  for (let row = 0; row < size; row++) {
    rawPixelData[row * bytesPerRow] = 0; // filter method: None
    for (let column = 0; column < size; column++) {
      const pixelOffset = row * bytesPerRow + 1 + column * 3;
      rawPixelData[pixelOffset] = red;
      rawPixelData[pixelOffset + 1] = green;
      rawPixelData[pixelOffset + 2] = blue;
    }
  }

  const compressedData = zlib.deflateSync(rawPixelData);

  return Buffer.concat([
    pngSignature,
    buildPngChunk('IHDR', ihdrData),
    buildPngChunk('IDAT', compressedData),
    buildPngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Main entry point: creates icon PNG files in the ../icons directory.
 *
 * @returns {void}
 */
function main() {
  const iconsDirectory = path.join(__dirname, '..', 'icons');
  fs.mkdirSync(iconsDirectory, { recursive: true });

  // JIRA Blue: #0052CC
  const jiraBlueRed = 0;
  const jiraBlueGreen = 82;
  const jiraBlueBlue = 204;

  const iconSizes = [16, 48, 128];

  for (const size of iconSizes) {
    const pngBuffer = createSolidColorPng(size, jiraBlueRed, jiraBlueGreen, jiraBlueBlue);
    const outputPath = path.join(iconsDirectory, `icon${size}.png`);
    fs.writeFileSync(outputPath, pngBuffer);
    console.log(`Created ${outputPath} (${size}×${size}px)`);
  }

  console.log('Icon generation complete.');
}

main();
