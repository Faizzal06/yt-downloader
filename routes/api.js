const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { getVideoInfo, downloadVideo } = require('../services/youtubeService');
const { cutVideo, parseTimeToSeconds } = require('../services/videoProcessor');

// In-memory job store
const jobs = new Map();

// YouTube URL validation regex
const YOUTUBE_URL_REGEX = /^(https?:\/\/)?(www\.)?(youtube\.com\/(watch\?v=|shorts\/)|youtu\.be\/)[a-zA-Z0-9_-]{11}/;

// Max video duration: 30 minutes
const MAX_DURATION = 30 * 60;

/**
 * POST /api/info
 * Get video info before processing
 */
router.post('/info', async (req, res) => {
    try {
        const { url } = req.body;

        if (!url || !YOUTUBE_URL_REGEX.test(url)) {
            return res.status(400).json({ error: 'URL YouTube tidak valid.' });
        }

        const info = await getVideoInfo(url);

        res.json({
            success: true,
            video: info
        });
    } catch (err) {
        console.error('[API /info] Error:', err.message);
        res.status(500).json({ error: 'Gagal mengambil informasi video. Silakan coba lagi.' });
    }
});

/**
 * POST /api/process
 * Download and cut video
 */
router.post('/process', async (req, res) => {
    try {
        const { url, startTime, endTime } = req.body;

        // Validate URL
        if (!url || !YOUTUBE_URL_REGEX.test(url)) {
            return res.status(400).json({ error: 'URL YouTube tidak valid.' });
        }

        // Validate times
        let startSeconds, endSeconds;
        try {
            startSeconds = parseTimeToSeconds(startTime);
            endSeconds = parseTimeToSeconds(endTime);
        } catch (e) {
            return res.status(400).json({ error: 'Format waktu tidak valid. Gunakan HH:MM:SS, MM:SS, atau detik.' });
        }

        if (startSeconds >= endSeconds) {
            return res.status(400).json({ error: 'Waktu mulai harus kurang dari waktu akhir.' });
        }

        if (endSeconds - startSeconds > MAX_DURATION) {
            return res.status(400).json({ error: `Durasi potongan maksimum adalah ${MAX_DURATION / 60} menit.` });
        }

        // Get video info to validate against actual duration
        const videoInfo = await getVideoInfo(url);

        if (endSeconds > videoInfo.duration) {
            return res.status(400).json({
                error: `Durasi video hanya ${Math.floor(videoInfo.duration / 60)} menit ${Math.floor(videoInfo.duration % 60)} detik, waktu akhir melebihi batas.`
            });
        }

        // Create job
        const jobId = uuidv4();
        const sessionId = req.sessionID;

        // Create session directory
        const sessionDir = path.join(__dirname, '..', 'uploads', 'sessions', sessionId);
        if (!fs.existsSync(sessionDir)) {
            fs.mkdirSync(sessionDir, { recursive: true });
        }

        const timestamp = Date.now();
        const sanitizedTitle = videoInfo.title.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 50);
        const originalFilename = `original_${timestamp}.mp4`;
        const clippedFilename = `${sanitizedTitle}_clip_${timestamp}.mp4`;

        // Store job info
        jobs.set(jobId, {
            sessionId,
            status: 'downloading',
            progress: 0,
            videoInfo,
            originalPath: path.join(sessionDir, originalFilename),
            clippedPath: path.join(sessionDir, clippedFilename),
            clippedFilename,
            startTime,
            endTime,
            createdAt: Date.now(),
            error: null
        });

        // Return job ID immediately
        res.json({
            success: true,
            jobId,
            videoInfo
        });

        // Process in background
        processVideo(jobId, url, sessionDir, originalFilename, clippedFilename, startTime, endTime);

    } catch (err) {
        console.error('[API /process] Error:', err.message);
        res.status(500).json({ error: 'Proses gagal, silakan coba lagi.' });
    }
});

/**
 * Background video processing
 */
async function processVideo(jobId, url, sessionDir, originalFilename, clippedFilename, startTime, endTime) {
    const job = jobs.get(jobId);

    try {
        // Step 1: Download video
        job.status = 'downloading';
        job.progress = 0;

        const downloadedPath = await downloadVideo(url, sessionDir, originalFilename, (progress) => {
            job.progress = Math.round(progress);
        });

        job.originalPath = downloadedPath;

        // Step 2: Cut video
        job.status = 'cutting';
        job.progress = 0;

        const clippedPath = path.join(sessionDir, clippedFilename);
        await cutVideo(downloadedPath, clippedPath, startTime, endTime, (progress) => {
            job.progress = Math.round(progress);
        });

        job.clippedPath = clippedPath;

        // Step 3: Clean up original file
        try {
            if (fs.existsSync(downloadedPath)) {
                fs.unlinkSync(downloadedPath);
            }
        } catch (e) {
            console.warn('[Process] Could not delete original:', e.message);
        }

        // Get clipped file size
        const stats = fs.statSync(clippedPath);
        job.fileSize = stats.size;
        job.status = 'done';
        job.progress = 100;
        console.log(`[Process] Job ${jobId} completed successfully`);

    } catch (err) {
        console.error(`[Process] Job ${jobId} failed:`, err.message);
        job.status = 'error';
        job.error = err.message;
    }
}

/**
 * GET /api/status/:jobId
 * Check processing status
 */
router.get('/status/:jobId', (req, res) => {
    const { jobId } = req.params;
    const job = jobs.get(jobId);

    if (!job) {
        return res.status(404).json({ error: 'Job tidak ditemukan.' });
    }

    // Verify session ownership
    if (job.sessionId !== req.sessionID) {
        return res.status(403).json({ error: 'Akses ditolak.' });
    }

    const response = {
        status: job.status,
        progress: job.progress,
        videoInfo: job.videoInfo
    };

    if (job.status === 'done') {
        response.downloadUrl = `/api/download/${jobId}`;
        response.fileSize = job.fileSize;
        response.filename = job.clippedFilename;
    }

    if (job.status === 'error') {
        response.error = job.error;
    }

    res.json(response);
});

/**
 * GET /api/download/:jobId
 * Download clipped video
 */
router.get('/download/:jobId', (req, res) => {
    const { jobId } = req.params;
    const job = jobs.get(jobId);

    if (!job) {
        return res.status(404).json({ error: 'Job tidak ditemukan.' });
    }

    // Verify session ownership
    if (job.sessionId !== req.sessionID) {
        return res.status(403).json({ error: 'Akses ditolak.' });
    }

    if (job.status !== 'done') {
        return res.status(400).json({ error: 'File belum siap.' });
    }

    if (!fs.existsSync(job.clippedPath)) {
        return res.status(410).json({ error: 'File sudah kedaluwarsa dan telah dihapus.' });
    }

    res.download(job.clippedPath, job.clippedFilename);
});

module.exports = router;
