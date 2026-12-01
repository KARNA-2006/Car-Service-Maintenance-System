const http = require('http');
const { Server } = require('socket.io');
const app = require('./app');
const config = require('./config/env');
const connectDB = require('./config/db');
const setupChatSocket = require('./socket/chatSocket');
const { startReminderScheduler } = require('./services/reminderService');

async function startServer() {
  await connectDB();

  const server = http.createServer(app);
  const corsOptions = app.get('corsOptions') || {
    origin: config.frontendUrl,
    credentials: true,
  };

  const io = new Server(server, {
    cors: {
      ...corsOptions,
      methods: ['GET', 'POST'],
    },
  });

  app.set('io', io);
  setupChatSocket(io);
  startReminderScheduler();

  server.listen(config.port, () => {
    console.log(`Server running on http://localhost:${config.port}`);
    console.log(`SMTP Email Configured: ${config.isSmtpConfigured() ? 'YES' : 'NO (disabled gracefully)'}`);
    console.log(`Razorpay Configured: ${config.isRazorpayConfigured() ? 'YES' : 'NO (online checkout disabled)'}`);
  });
}

startServer();