import express from 'express';
import path from 'path';
import { createLogger } from './src/utils/logger';

const logger = createLogger('Local Test Server');
const app = express();
const PORT = 3001;

// Serve static files
app.use(express.static(__dirname));

// Serve the test HTML file
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'test-oauth-flow.html'));
});

// Handle OAuth callback
app.get('/callback', (req, res) => {
  res.sendFile(path.join(__dirname, 'test-oauth-flow.html'));
});

// Start server
app.listen(PORT, () => {
  logger.info(`Test server running at http://localhost:${PORT}`);
  logger.info('Open this URL in your browser to test OAuth flow');
});