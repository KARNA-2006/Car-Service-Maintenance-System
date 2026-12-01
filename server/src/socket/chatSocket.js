const jwt = require('jsonwebtoken');
const config = require('../config/env');
const User = require('../models/User');
const SupportTicket = require('../models/SupportTicket');
const ChatMessage = require('../models/ChatMessage');
const { canAccessTicket } = require('../controllers/supportController');

function setupChatSocket(io) {
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token || socket.handshake.query?.token;
      if (!token) return next(new Error('Authentication required'));

      const decoded = jwt.verify(token, config.jwtAccessSecret);
      const user = await User.findById(decoded.id);

      if (!user || !user.isActive) {
        return next(new Error('Unauthorized'));
      }

      if ((user.tokenVersion || 0) !== decoded.tokenVersion) {
        return next(new Error('Session revoked. Please log in again.'));
      }

      if (!user.isVerified) {
        return next(new Error('Email verification required'));
      }

      socket.user = user;
      next();
    } catch (error) {
      if (error.name === 'TokenExpiredError') {
        return next(new Error('TOKEN_EXPIRED'));
      }
      next(new Error('Invalid authentication token'));
    }
  });

  io.on('connection', (socket) => {
    socket.on('ticket:join', async (ticketId, callback) => {
      try {
        const ticket = await SupportTicket.findById(ticketId);
        if (!ticket || !canAccessTicket(socket.user, ticket)) {
          if (callback) callback({ ok: false, message: 'Access denied to ticket room' });
          return;
        }
        const room = `ticket:${ticket._id}`;
        socket.join(room);

        if (['admin', 'support'].includes(socket.user.role)) {
          socket.join(`${room}:staff`);
        }

        io.to(room).emit('ticket:presence', {
          userId: socket.user._id,
          name: socket.user.name,
          role: socket.user.role,
          online: true,
        });
        if (callback) callback({ ok: true });
      } catch (err) {
        if (callback) callback({ ok: false, message: 'Failed to join ticket room' });
      }
    });

    socket.on('ticket:leave', (ticketId) => {
      const room = `ticket:${ticketId}`;
      socket.leave(room);
      socket.leave(`${room}:staff`);
      io.to(room).emit('ticket:presence', {
        userId: socket.user._id,
        name: socket.user.name,
        role: socket.user.role,
        online: false,
      });
    });

    socket.on('chat:send', async ({ ticketId, message, isInternal }, callback) => {
      try {
        const text = String(message || '').trim();
        if (!text) {
          if (callback) callback({ ok: false, message: 'Message cannot be empty' });
          return;
        }

        const ticket = await SupportTicket.findById(ticketId);
        if (!ticket || !canAccessTicket(socket.user, ticket)) {
          if (callback) callback({ ok: false, message: 'Access denied' });
          return;
        }

        if (ticket.status === 'Closed') {
          if (callback) callback({ ok: false, message: 'Ticket is closed' });
          return;
        }

        if (!['admin', 'support', 'customer'].includes(socket.user.role)) {
          if (callback) callback({ ok: false, message: 'Role cannot send support messages' });
          return;
        }

        const isStaff = ['admin', 'support'].includes(socket.user.role);
        const internalFlag = isStaff && Boolean(isInternal);

        const chatMsg = await ChatMessage.create({
          ticket: ticket._id,
          sender: socket.user._id,
          senderRole: socket.user.role,
          isInternal: internalFlag,
          message: text,
        });

        if (isStaff && ticket.status === 'Open') {
          ticket.status = 'In Progress';
          if (!ticket.assignedAgent && socket.user.role === 'support') {
            ticket.assignedAgent = socket.user._id;
          }
          await ticket.save();
        }

        const populated = await ChatMessage.findById(chatMsg._id).populate('sender', 'name role');
        const targetRoom = internalFlag ? `ticket:${ticket._id}:staff` : `ticket:${ticket._id}`;
        io.to(targetRoom).emit('chat:message', populated);

        if (callback) callback({ ok: true, message: populated });
      } catch (err) {
        if (callback) callback({ ok: false, message: 'Failed to send message' });
      }
    });
  });
}

module.exports = setupChatSocket;