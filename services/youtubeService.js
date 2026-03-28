const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

/**
 * Resolve yt-dlp executable path.
 * Checks common install locations on Windows.
 */
function getYtDlpPath() {
    // Check if yt-dlp is on PATH
    const isWindows = os.platform() === 'win32';

    // Common Python Scripts locations on Windows
    if (isWindows) {
        const possiblePaths = [
            path.join(os.homedir(), 'AppData', 'Roaming', 'Python', 'Python314', 'Scripts', 'yt-dlp.exe'),
            path.join(os.homedir(), 'AppData', 'Roaming', 'Python', 'Python313', 'Scripts', 'yt-dlp.exe'),
            path.join(os.homedir(), 'AppData', 'Roaming', 'Python', 'Python312', 'Scripts', 'yt-dlp.exe'),
            path.join(os.homedir(), 'AppData', 'Roaming', 'Python', 'Python311', 'Scripts', 'yt-dlp.exe'),
            path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'Python', 'Python314', 'Scripts', 'yt-dlp.exe'),
            path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'Python', 'Python313', 'Scripts', 'yt-dlp.exe'),
            path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'Python', 'Python312', 'Scripts', 'yt-dlp.exe'),
        ];

        for (const p of possiblePaths) {
            if (fs.existsSync(p)) {
                console.log(`[yt-dlp] Found at: ${p}`);
                return p;
            }
        }
    }

    // Fallback to PATH
    return 'yt-dlp';
}

const YT_DLP = getYtDlpPath();

/**
 * Get video information from YouTube using yt-dlp
 */
function getVideoInfo(url) {
    return new Promise((resolve, reject) => {
        const args = [
            '--dump-json',
            '--no-warnings',
            '--no-playlist',
            url
        ];

        const proc = spawn(YT_DLP, args);
        let stdout = '';
        let stderr = '';

        proc.stdout.on('data', (data) => {
            stdout += data.toString();
        });

        proc.stderr.on('data', (data) => {
            stderr += data.toString();
        });

        proc.on('close', (code) => {
            if (code !== 0) {
                return reject(new Error(`Failed to get video info: ${stderr || 'Unknown error'}`));
            }

            try {
                const info = JSON.parse(stdout);
                resolve({
                    title: info.title || 'Unknown',
                    duration: info.duration || 0,
                    thumbnail: info.thumbnail || '',
                    uploader: info.uploader || 'Unknown',
                    viewCount: info.view_count || 0,
                    id: info.id || ''
                });
            } catch (e) {
                reject(new Error('Failed to parse video info'));
            }
        });

        proc.on('error', (err) => {
            reject(new Error(`yt-dlp not found. Please install yt-dlp: ${err.message}`));
        });
    });
}

/**
 * Download video from YouTube using yt-dlp
 * @returns {Promise<string>} Path to the downloaded file
 */
function downloadVideo(url, outputDir, filename, onProgress) {
    return new Promise((resolve, reject) => {
        const outputPath = path.join(outputDir, filename);

        const args = [
            '-f', 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
            '--merge-output-format', 'mp4',
            '--no-playlist',
            '--no-warnings',
            '--newline',
            '-o', outputPath,
            url
        ];

        const proc = spawn(YT_DLP, args);
        let stderr = '';

        proc.stdout.on('data', (data) => {
            const line = data.toString();
            // Parse download progress
            const match = line.match(/(\d+\.?\d*)%/);
            if (match && onProgress) {
                onProgress(parseFloat(match[1]));
            }
        });

        proc.stderr.on('data', (data) => {
            stderr += data.toString();
        });

        proc.on('close', (code) => {
            if (code !== 0) {
                return reject(new Error(`Download failed: ${stderr || 'Unknown error'}`));
            }

            // yt-dlp might append extension, check for file
            if (fs.existsSync(outputPath)) {
                return resolve(outputPath);
            }

            // Check common variations
            const mp4Path = outputPath.replace(/\.[^/.]+$/, '') + '.mp4';
            if (fs.existsSync(mp4Path)) {
                return resolve(mp4Path);
            }

            // Find any file that starts with our filename base
            const dir = path.dirname(outputPath);
            const base = path.basename(outputPath, path.extname(outputPath));
            const files = fs.readdirSync(dir).filter(f => f.startsWith(base));
            if (files.length > 0) {
                return resolve(path.join(dir, files[0]));
            }

            reject(new Error('Downloaded file not found'));
        });

        proc.on('error', (err) => {
            reject(new Error(`yt-dlp not found. Please install yt-dlp: ${err.message}`));
        });
    });
}

module.exports = { getVideoInfo, downloadVideo };
