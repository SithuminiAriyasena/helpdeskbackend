const express = require('express');
const cors = require('cors');
require('dotenv').config();

const authRoutes = require('./routes/authRoutes');
const passport = require('./config/passport');
const googleAuthRoutes = require('./routes/googleAuthRoutes');
const ticketRoutes = require('./routes/ticketRoutes');
const userRoutes = require('./routes/userRoutes');
const debugRoutes = require('./routes/debugRoutes');
const emailController = require('./controllers/emailController');
const authMiddleware = require('./middleware/auth');

const rateLimit = require('express-rate-limit');

const app = express();
// Trust the first proxy (Render / load balancer) so rate-limit and IPs work correctly
app.set('trust proxy', 1);
app.use(passport.initialize());

// Middleware
const allowedOrigins = [
  'https://helpdesk-tracker-seven.vercel.app',
  process.env.FRONTEND_URL,
].filter(Boolean);

const corsOptions = {
  origin: function (origin, callback) {
    if (!origin) return callback(null, true);
    const sanitizedOrigin = origin.replace(/\/$/, "");
    if (allowedOrigins.some(o => o.replace(/\/$/, "") === sanitizedOrigin)) {
      return callback(null, true);
    }
    return callback(null, true); // keep permissive; change to callback(new Error('Not allowed by CORS')) to restrict
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
};

// Apply CORS middleware globally (handles preflight automatically)
app.use(cors(corsOptions));

// Use regex wildcard for OPTIONS preflight route to be compatible across Express versions
app.options(/(.*)/, cors(corsOptions));
app.use(express.json());

// Rate Limiting for Auth
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { message: 'Too many login attempts from this IP, please try again after 15 minutes' }
});

// Routes
app.use('/api/auth', googleAuthRoutes);
app.use('/auth', googleAuthRoutes);
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/users', userRoutes);

// debug routes (gated by DEBUG_ALLOW env var)
app.use('/api/debug', debugRoutes);

// Ensure direct route exists for replying to tickets (also available under /api/tickets/reply via router)
app.post('/api/tickets/reply', authMiddleware, emailController.reply);

// Trigger n8n automation workflow (e.g. from Home "Help desk automation" button)
app.post('/api/automation/trigger', async (req, res) => {
  const webhookUrl = process.env.N8N_WEBHOOK_URL;
  if (!webhookUrl) {
    return res.status(500).json({ message: 'N8N_WEBHOOK_URL is not configured on the server' });
  }

  const {
    ticketId = 'HD-AUTOMATION',
    title = 'Help desk automation triggered',
    description = 'Triggered from HelpDesk Tracker Home page',
    priority = 'Medium',
    status = 'Open',
  } = req.body || {};

  try {
    const webhookResponse = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'helpdesk_automation_triggered',
        ticketId,
        title,
        description,
        priority,
        status,
        triggeredAt: new Date().toISOString(),
      }),
    });

    if (!webhookResponse.ok) {
      const errorText = await webhookResponse.text().catch(() => '');
      console.error(`n8n webhook failed (${webhookResponse.status}): ${errorText}`);
      return res.status(502).json({ message: `n8n webhook returned ${webhookResponse.status}` });
    }

    return res.json({ message: 'Automation workflow triggered' });
  } catch (error) {
    console.error('Failed to trigger n8n webhook:', error);
    return res.status(502).json({ message: 'Failed to reach n8n webhook' });
  }
});

// Health check
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
