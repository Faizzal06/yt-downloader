const express = require('express');
const session = require('express-session');
const path = require('path');
const fs = require('fs');
const cron = require('node-cron');
const apiRoutes = require('./routes/api');
const { cleanupExpiredFiles } = require('./utils/cleanup');

const app = express();
const PORT = process.env.PORT || 3000;

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, 'uploads', 'sessions');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Session configuration
app.use(session({
  secret: process.env.SESSION_SECRET || 'yt-downloader-secret-key-change-in-production',
  resave: false,
  saveUninitialized: true,
  cookie: {
    httpOnly: true,
    secure: false, // Set to true in production with HTTPS
    maxAge: 60 * 60 * 1000 // 1 hour
  }
}));

// API Routes
app.use('/api', apiRoutes);

// Cleanup cron job - runs every 5 minutes
cron.schedule('*/5 * * * *', () => {
  console.log('[Cleanup] Running file cleanup...');
  cleanupExpiredFiles();
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 YouTube Downloader & Cutter running at http://localhost:${PORT}`);
  console.log(`📁 Uploads directory: ${uploadsDir}`);
});

module.exports = app;
