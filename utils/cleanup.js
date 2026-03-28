const fs = require('fs');
const path = require('path');

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads', 'sessions');
const MAX_AGE_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Clean up expired files from session directories.
 * Deletes files older than MAX_AGE_MS and removes empty session directories.
 */
function cleanupExpiredFiles() {
    if (!fs.existsSync(UPLOADS_DIR)) return;

    const now = Date.now();
    let deletedFiles = 0;
    let deletedDirs = 0;

    try {
        const sessionDirs = fs.readdirSync(UPLOADS_DIR);

        for (const sessionDir of sessionDirs) {
            const sessionPath = path.join(UPLOADS_DIR, sessionDir);
            const stat = fs.statSync(sessionPath);

            if (!stat.isDirectory()) continue;

            const files = fs.readdirSync(sessionPath);
            let remainingFiles = 0;

            for (const file of files) {
                const filePath = path.join(sessionPath, file);
                const fileStat = fs.statSync(filePath);
                const age = now - fileStat.mtimeMs;

                if (age > MAX_AGE_MS) {
                    fs.unlinkSync(filePath);
                    deletedFiles++;
                    console.log(`[Cleanup] Deleted expired file: ${filePath}`);
                } else {
                    remainingFiles++;
                }
            }

            // Remove empty session directories
            if (remainingFiles === 0) {
                fs.rmdirSync(sessionPath);
                deletedDirs++;
                console.log(`[Cleanup] Removed empty session dir: ${sessionPath}`);
            }
        }

        if (deletedFiles > 0 || deletedDirs > 0) {
            console.log(`[Cleanup] Summary: ${deletedFiles} files deleted, ${deletedDirs} dirs removed`);
        }
    } catch (err) {
        console.error('[Cleanup] Error during cleanup:', err.message);
    }
}

module.exports = { cleanupExpiredFiles, UPLOADS_DIR, MAX_AGE_MS };
