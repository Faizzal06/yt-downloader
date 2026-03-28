const ffmpeg = require('fluent-ffmpeg');
const path = require('path');
const fs = require('fs');

/**
 * Cut video using FFmpeg
 * @param {string} inputPath - Path to input video
 * @param {string} outputPath - Path to output clipped video
 * @param {string} startTime - Start time in HH:MM:SS or seconds
 * @param {string} endTime - End time in HH:MM:SS or seconds
 * @param {function} onProgress - Progress callback (0-100)
 * @returns {Promise<string>} Path to clipped video
 */
function cutVideo(inputPath, outputPath, startTime, endTime, onProgress) {
    return new Promise((resolve, reject) => {
        const startSeconds = parseTimeToSeconds(startTime);
        const endSeconds = parseTimeToSeconds(endTime);
        const duration = endSeconds - startSeconds;

        if (duration <= 0) {
            return reject(new Error('End time must be greater than start time'));
        }

        ffmpeg(inputPath)
            .setStartTime(startSeconds)
            .setDuration(duration)
            .outputOptions([
                '-c:v', 'copy',
                '-c:a', 'copy',
                '-avoid_negative_ts', 'make_zero'
            ])
            .output(outputPath)
            .on('start', (cmd) => {
                console.log('[FFmpeg] Command:', cmd);
            })
            .on('progress', (progress) => {
                if (onProgress && progress.percent) {
                    onProgress(Math.min(progress.percent, 100));
                }
            })
            .on('end', () => {
                console.log('[FFmpeg] Cutting complete:', outputPath);
                resolve(outputPath);
            })
            .on('error', (err) => {
                console.error('[FFmpeg] Error:', err.message);

                // Fallback: try with re-encoding if copy fails
                console.log('[FFmpeg] Retrying with re-encoding...');
                ffmpeg(inputPath)
                    .setStartTime(startSeconds)
                    .setDuration(duration)
                    .outputOptions([
                        '-c:v', 'libx264',
                        '-c:a', 'aac',
                        '-preset', 'fast',
                        '-avoid_negative_ts', 'make_zero'
                    ])
                    .output(outputPath)
                    .on('progress', (progress) => {
                        if (onProgress && progress.percent) {
                            onProgress(Math.min(progress.percent, 100));
                        }
                    })
                    .on('end', () => {
                        console.log('[FFmpeg] Cutting complete (re-encoded):', outputPath);
                        resolve(outputPath);
                    })
                    .on('error', (fallbackErr) => {
                        reject(new Error(`FFmpeg error: ${fallbackErr.message}`));
                    })
                    .run();
            })
            .run();
    });
}

/**
 * Parse various time formats to seconds
 * Supports: HH:MM:SS, MM:SS, SS, or raw seconds
 */
function parseTimeToSeconds(timeStr) {
    if (typeof timeStr === 'number') return timeStr;

    timeStr = String(timeStr).trim();

    // If it's a raw number (seconds)
    if (/^\d+(\.\d+)?$/.test(timeStr)) {
        return parseFloat(timeStr);
    }

    const parts = timeStr.split(':').map(Number);

    if (parts.some(isNaN)) {
        throw new Error(`Invalid time format: ${timeStr}`);
    }

    if (parts.length === 3) {
        // HH:MM:SS
        return parts[0] * 3600 + parts[1] * 60 + parts[2];
    } else if (parts.length === 2) {
        // MM:SS
        return parts[0] * 60 + parts[1];
    } else {
        throw new Error(`Invalid time format: ${timeStr}`);
    }
}

/**
 * Format seconds to HH:MM:SS
 */
function formatTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    return [h, m, s].map(v => String(v).padStart(2, '0')).join(':');
}

module.exports = { cutVideo, parseTimeToSeconds, formatTime };
