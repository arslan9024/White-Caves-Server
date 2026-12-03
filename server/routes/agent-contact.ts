import express from 'express';
import AgentContact from '../models/AgentContact.js';
import Viewing from '../models/Viewing.js';
import WhatsAppLead from '../models/WhatsAppLead.js';
import eventService from '../services/eventService.js';
import Property from '../models/Property.js';
import WhatsAppBotService from '../services/WhatsAppBotService.js';

const router = express.Router();

const emitContactEvent = (event: string, payload: Record<string, any>) => {
  if (typeof (eventService as any)?.emit === 'function') {
    (eventService as any).emit(event, payload);
  } else {
    eventService?.publish?.(event, payload);
  }
};

/**
 * Create agent contact request
 * POST /api/agent-contact
 */
router.post('/', async (req: any, res: any) => {
  try {
    const { agentId, propertyId, contactMethod, message, preferredDate, preferredTime, userId } =
      req.body;

    // schema validation — enforce required field types & whitelist contactMethod values
    if (!agentId || !propertyId) {
      return res.status(400).json({ error: 'Agent ID and Property ID are required' });
    }
    const ALLOWED_CONTACT_METHODS = ['whatsapp', 'call', 'email', 'visit'];
    const safeContactMethod = ALLOWED_CONTACT_METHODS.includes(String(contactMethod))
      ? String(contactMethod)
      : 'whatsapp';
    const safeMessage = typeof message === 'string' ? message.slice(0, 2000) : '';
    const contactRequest = new AgentContact({
      agentId,
      propertyId,
      userId,
      contactMethod: safeContactMethod,
      message: safeMessage,
      preferredDate,
      preferredTime,
      status: 'pending',
    });

    await contactRequest.save();

    if (preferredDate && preferredTime) {
      const viewing = new Viewing({
        propertyId,
        agentId,
        userId,
        scheduledDate: new Date(`${preferredDate}T${preferredTime}`),
        contactMethod,
        status: 'requested',
        notes: message,
      });

      await viewing.save();
      contactRequest.viewingId = viewing._id;
      await contactRequest.save();
    }

    if (req.body.phoneNumber) {
      const lead = await WhatsAppLead.findOne({ phoneNumber: req.body.phoneNumber });
      if (lead) {
        contactRequest.whatsAppLeadId = lead._id;
        lead.status = 'contacted';
        await lead.save();
        await contactRequest.save();
      }
    }

    emitContactEvent('agent-contact-request', {
      contactRequestId: contactRequest._id,
      agentId,
      propertyId,
      contactMethod,
      preferredDate,
      preferredTime,
    });

    res.status(201).json({
      success: true,
      message: 'Contact request sent successfully',
      contactRequest,
    });
  } catch (error: any) {
    console.error('Error creating agent contact request:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Get agent contact requests
 * GET /api/agent-contact?agentId=xxx&status=pending
 */
router.get('/', async (req: any, res: any) => {
  try {
    const { agentId, status, propertyId, limit = 20, skip = 0 } = req.query;

    const filter: Record<string, any> = {};
    if (agentId) filter.agentId = agentId;
    if (status) filter.status = status;
    if (propertyId) filter.propertyId = propertyId;

    const requests = await AgentContact.find(filter)
      .sort({ createdAt: -1 })
      .limit(parseInt(limit))
      .skip(parseInt(skip))
      .populate('agentId', 'name phone email profilePicture')
      .populate('propertyId', 'title price area images')
      .populate('userId', 'name email phone');

    const total = await AgentContact.countDocuments(filter);

    res.json({
      requests,
      total,
      skip: parseInt(skip),
      limit: parseInt(limit),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * Get single contact request
 * GET /api/agent-contact/:id
 */
router.get('/:id', async (req: any, res: any) => {
  try {
    const request = await AgentContact.findById(req.params.id)
      .populate('agentId')
      .populate('propertyId')
      .populate('userId')
      .populate('viewingId');

    if (!request) {
      return res.status(404).json({ error: 'Contact request not found' });
    }

    res.json(request);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * Update contact request status
 * PUT /api/agent-contact/:id
 */
router.put('/:id', async (req: any, res: any) => {
  try {
    const { status, response, agentNotes, viewingConfirmedDate, viewingConfirmedTime } = req.body;

    const request = await AgentContact.findByIdAndUpdate(
      req.params.id,
      {
        ...(status && { status }),
        ...(response && { response, respondedAt: new Date() }),
        ...(agentNotes && { agentNotes }),
      },
      { new: true }
    );

    if (!request) {
      return res.status(404).json({ error: 'Contact request not found' });
    }

    if (viewingConfirmedDate && viewingConfirmedTime && request.viewingId) {
      await Viewing.findByIdAndUpdate(
        request.viewingId,
        {
          scheduledDate: new Date(`${viewingConfirmedDate}T${viewingConfirmedTime}`),
          status: 'confirmed',
        },
        { new: true }
      );
    }

    emitContactEvent('agent-contact-status-updated', {
      contactRequestId: request._id,
      status,
      agentId: request.agentId,
    });

    res.json(request);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * Send response/message to contact request
 * POST /api/agent-contact/:id/respond
 */
router.post('/:id/respond', async (req: any, res: any) => {
  try {
    const { message, response, scheduleDate, scheduleTime } = req.body;

    const request = await AgentContact.findById(req.params.id);
    if (!request) {
      return res.status(404).json({ error: 'Contact request not found' });
    }

    request.response = response || message;
    request.respondedAt = new Date();
    request.status = 'responded';

    if (scheduleDate && scheduleTime && request.viewingId) {
      await Viewing.findByIdAndUpdate(
        request.viewingId,
        {
          scheduledDate: new Date(`${scheduleDate}T${scheduleTime}`),
          status: 'confirmed',
        }
      );
    }

    await request.save();

    emitContactEvent('agent-response-received', {
      contactRequestId: request._id,
      agentId: request.agentId,
      propertyId: request.propertyId,
      userId: request.userId,
      message: response || message,
    });

    if (request.contactMethod === 'whatsapp' && request.whatsAppLeadId) {
      const property = await Property.findById(request.propertyId);
      await WhatsAppBotService?.sendMessage?.(String(request.whatsAppLeadId), response || message);
    }

    res.json({ success: true, request });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * Cancel contact request
 * DELETE /api/agent-contact/:id
 */
router.delete('/:id', async (req: any, res: any) => {
  try {
    const request = await AgentContact.findByIdAndDelete(req.params.id);

    if (!request) {
      return res.status(404).json({ error: 'Contact request not found' });
    }

    if (request.viewingId) {
      await Viewing.findByIdAndUpdate(request.viewingId, {
        status: 'cancelled',
      });
    }

    res.json({ success: true, message: 'Contact request cancelled' });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
