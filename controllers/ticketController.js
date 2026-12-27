const db = require('../config/db');

exports.getTickets = async (req, res) => {
  try {
    const [tickets] = await db.query('SELECT * FROM tickets');
    res.json(tickets);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.createTicket = async (req, res) => {
  const { title, description, priority, category, requestedBy } = req.body;
  const status = 'Open';
  
  try {
    const [result] = await db.query(
      'INSERT INTO tickets (title, description, priority, category, requestedBy, status, date) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [title, description, priority, category, requestedBy, status, new Date().toISOString().slice(0, 10)]
    );

    const webhookUrl = process.env.N8N_WEBHOOK_URL;
    if (webhookUrl) {
      try {
        const webhookResponse = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ticketId: `HD-${result.insertId}`,
            title,
            description,
            priority,
            status,
          }),
        });

        if (!webhookResponse.ok) {
          console.error(
            `n8n webhook failed with status ${webhookResponse.status}: ${webhookResponse.statusText}`
          );
        }
      } catch (webhookError) {
        console.error('Failed to send n8n webhook:', webhookError);
      }
    }

    res.status(201).json({ message: 'Ticket created', ticketId: result.insertId });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.updateTicket = async (req, res) => {
  const { id } = req.params;
  
  try {
    // First get existing ticket to support partial updates
    const [existing] = await db.query('SELECT * FROM tickets WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ message: 'Ticket not found' });
    }
    
    const ticket = existing[0];
    const status = req.body.status !== undefined ? req.body.status : ticket.status;
    const assignedTo = req.body.assignedTo !== undefined ? req.body.assignedTo : ticket.assignedTo;
    const priority = req.body.priority !== undefined ? req.body.priority : ticket.priority;

    const [result] = await db.query(
      'UPDATE tickets SET status = ?, assignedTo = ?, priority = ? WHERE id = ?',
      [status, assignedTo, priority, id]
    );

    res.json({ message: 'Ticket updated successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.deleteTicket = async (req, res) => {
  const { id } = req.params;
  
  try {
    const [result] = await db.query('DELETE FROM tickets WHERE id = ?', [id]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Ticket not found' });
    }

    res.json({ message: 'Ticket deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};
