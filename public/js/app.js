// DOM Elements
const urlInput = document.getElementById('urlInput');
const startTimeInput = document.getElementById('startTime');
const endTimeInput = document.getElementById('endTime');
const processBtn = document.getElementById('processBtn');
const btnText = document.getElementById('btnText');
const errorMsg = document.getElementById('errorMsg');
const errorText = document.getElementById('errorText');

// Video Info elements
const videoInfoEl = document.getElementById('videoInfo');
const videoThumb = document.getElementById('videoThumb');
const videoTitle = document.getElementById('videoTitle');
const videoUploader = document.getElementById('videoUploader');
const videoDuration = document.getElementById('videoDuration');

// Processing elements
const processingCard = document.getElementById('processingCard');
const statusLabel = document.getElementById('statusLabel');
const statusDetail = document.getElementById('statusDetail');
const progressFill = document.getElementById('progressFill');
const progressPercent = document.getElementById('progressPercent');

// Result elements
const resultCard = document.getElementById('resultCard');
const resultInfo = document.getElementById('resultInfo');
const resultFilename = document.getElementById('resultFilename');
const downloadLink = document.getElementById('downloadLink');
const newJobBtn = document.getElementById('newJobBtn');

// State
let currentJobId = null;
let pollInterval = null;
let debounceTimer = null;

// ==================== HELPERS ====================

function formatTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    return [h, m, s].map(v => String(v).padStart(2, '0')).join(':');
}

function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function showError(msg) {
    errorText.textContent = msg;
    errorMsg.classList.add('visible');
    setTimeout(() => errorMsg.classList.remove('visible'), 8000);
}

function hideError() {
    errorMsg.classList.remove('visible');
}

function setLoading(loading) {
    processBtn.disabled = loading;
    if (loading) {
        btnText.textContent = 'Memproses...';
        processBtn.querySelector('.btn__icon').textContent = '';
        const spinner = document.createElement('div');
        spinner.className = 'spinner';
        spinner.id = 'btnSpinner';
        processBtn.prepend(spinner);
    } else {
        btnText.textContent = 'Download & Potong';
        processBtn.querySelector('.btn__icon').textContent = '✂️';
        const spinner = document.getElementById('btnSpinner');
        if (spinner) spinner.remove();
    }
}

// ==================== VIDEO INFO ====================

async function fetchVideoInfo(url) {
    try {
        const res = await fetch('/api/info', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url })
        });

        const data = await res.json();

        if (!res.ok) {
            videoInfoEl.classList.remove('visible');
            return null;
        }

        // Show video info
        videoThumb.src = data.video.thumbnail;
        videoTitle.textContent = data.video.title;
        videoUploader.textContent = data.video.uploader;
        videoDuration.textContent = formatTime(data.video.duration);
        videoInfoEl.classList.add('visible');

        // Auto-fill end time with video duration
        if (!endTimeInput.value) {
            endTimeInput.value = formatTime(data.video.duration);
        }

        return data.video;
    } catch (err) {
        console.error('Failed to fetch video info:', err);
        videoInfoEl.classList.remove('visible');
        return null;
    }
}

// Debounced URL input handler
urlInput.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    const url = urlInput.value.trim();

    if (url.length < 10) {
        videoInfoEl.classList.remove('visible');
        return;
    }

    debounceTimer = setTimeout(() => {
        if (isValidYouTubeUrl(url)) {
            fetchVideoInfo(url);
        }
    }, 800);
});

function isValidYouTubeUrl(url) {
    return /^(https?:\/\/)?(www\.)?(youtube\.com\/(watch\?v=|shorts\/)|youtu\.be\/)[a-zA-Z0-9_-]{11}/.test(url);
}

// ==================== PROCESS VIDEO ====================

processBtn.addEventListener('click', async () => {
    hideError();

    const url = urlInput.value.trim();
    const startTime = startTimeInput.value.trim();
    const endTime = endTimeInput.value.trim();

    // Validation
    if (!url) {
        showError('Silakan masukkan URL YouTube.');
        urlInput.focus();
        return;
    }

    if (!isValidYouTubeUrl(url)) {
        showError('URL YouTube tidak valid.');
        urlInput.focus();
        return;
    }

    if (!startTime) {
        showError('Silakan masukkan waktu mulai.');
        startTimeInput.focus();
        return;
    }

    if (!endTime) {
        showError('Silakan masukkan waktu akhir.');
        endTimeInput.focus();
        return;
    }

    try {
        setLoading(true);

        const res = await fetch('/api/process', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url, startTime, endTime })
        });

        const data = await res.json();

        if (!res.ok) {
            showError(data.error || 'Terjadi kesalahan.');
            setLoading(false);
            return;
        }

        currentJobId = data.jobId;

        // Show processing UI
        processingCard.classList.add('visible');
        resultCard.classList.remove('visible');

        // Start polling
        startPolling();

    } catch (err) {
        console.error('Process error:', err);
        showError('Gagal menghubungi server. Silakan coba lagi.');
        setLoading(false);
    }
});

// ==================== STATUS POLLING ====================

function startPolling() {
    if (pollInterval) clearInterval(pollInterval);

    pollInterval = setInterval(async () => {
        if (!currentJobId) return;

        try {
            const res = await fetch(`/api/status/${currentJobId}`);
            const data = await res.json();

            if (!res.ok) {
                handleError(data.error || 'Status check failed');
                return;
            }

            updateProgress(data);

            if (data.status === 'done') {
                handleComplete(data);
            } else if (data.status === 'error') {
                handleError(data.error || 'Proses gagal.');
            }

        } catch (err) {
            console.error('Polling error:', err);
        }
    }, 1000);
}

function updateProgress(data) {
    const { status, progress } = data;

    // Update status text
    switch (status) {
        case 'downloading':
            statusLabel.textContent = '⬇️ Mengunduh Video...';
            statusDetail.textContent = `Download dari YouTube (${progress}%)`;
            break;
        case 'cutting':
            statusLabel.textContent = '✂️ Memotong Video...';
            statusDetail.textContent = `Memotong sesuai rentang waktu (${progress}%)`;
            break;
        case 'done':
            statusLabel.textContent = '✅ Selesai!';
            statusDetail.textContent = '';
            break;
    }

    // Update progress bar
    let totalProgress = 0;
    if (status === 'downloading') {
        totalProgress = progress * 0.7; // Download = 0-70%
    } else if (status === 'cutting') {
        totalProgress = 70 + progress * 0.3; // Cutting = 70-100%
    } else if (status === 'done') {
        totalProgress = 100;
    }

    progressFill.style.width = `${totalProgress}%`;
    progressPercent.textContent = `${Math.round(totalProgress)}%`;
}

function handleComplete(data) {
    clearInterval(pollInterval);
    pollInterval = null;
    setLoading(false);

    // Hide processing, show result
    setTimeout(() => {
        processingCard.classList.remove('visible');
        resultCard.classList.add('visible');

        resultInfo.textContent = `Ukuran file: ${formatFileSize(data.fileSize)}`;
        resultFilename.textContent = data.filename;
        downloadLink.href = data.downloadUrl;
    }, 500);
}

function handleError(error) {
    clearInterval(pollInterval);
    pollInterval = null;
    setLoading(false);
    processingCard.classList.remove('visible');
    showError(error);
}

// ==================== NEW JOB ====================

newJobBtn.addEventListener('click', () => {
    // Reset everything
    currentJobId = null;
    urlInput.value = '';
    startTimeInput.value = '';
    endTimeInput.value = '';
    videoInfoEl.classList.remove('visible');
    processingCard.classList.remove('visible');
    resultCard.classList.remove('visible');
    hideError();
    progressFill.style.width = '0%';
    progressPercent.textContent = '0%';
    urlInput.focus();
});

// ==================== TIME INPUT FORMATTING ====================

function formatTimeInput(e) {
    let value = e.target.value.replace(/[^0-9:]/g, '');

    // Auto-insert colons for better UX
    const digits = value.replace(/:/g, '');
    if (digits.length >= 6) {
        value = digits.slice(0, 2) + ':' + digits.slice(2, 4) + ':' + digits.slice(4, 6);
    } else if (digits.length >= 4) {
        value = digits.slice(0, 2) + ':' + digits.slice(2, 4);
        if (digits.length > 4) value += ':' + digits.slice(4);
    }

    e.target.value = value;
}

startTimeInput.addEventListener('input', formatTimeInput);
endTimeInput.addEventListener('input', formatTimeInput);

// ==================== KEYBOARD SHORTCUT ====================

document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !processBtn.disabled) {
        processBtn.click();
    }
});
