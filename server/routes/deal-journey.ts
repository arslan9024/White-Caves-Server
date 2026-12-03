import express from 'express';
import DealJourney from '../models/DealJourney.js';

const router = express.Router();

// Get deal journey by offer ID
router.get('/by-offer/:offerId', async (req: any, res: any) => {
  try {
    const { offerId } = req.params;

    const dealJourney = await DealJourney.findOne({ offerId })
      .populate('propertyId')
      .populate('landlordId')
      .populate('tenantId')
      .populate('agentId')
      .populate('stages.assignedTo', 'name email');

    if (!dealJourney) {
      return res.status(404).json({ error: 'Deal journey not found' });
    }

    res.json({
      success: true,
      data: dealJourney,
    });
  } catch (error: any) {
    console.error('Error fetching deal journey:', error);
    res.status(500).json({ error: 'Failed to fetch deal journey' });
  }
});

// Get all deal journeys for an agent
router.get('/agent/:agentId', async (req: any, res: any) => {
  try {
    const { agentId } = req.params;
    const { status } = req.query;

    const filter: Record<string, any> = { agentId };
    if (status) filter.overallStatus = status;

    const deals = await DealJourney.find(filter)
      .populate('propertyId', 'name location')
      .populate('tenantId', 'name email')
      .populate('landlordId', 'name email')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: deals,
      count: deals.length,
    });
  } catch (error: any) {
    console.error('Error fetching deals:', error);
    res.status(500).json({ error: 'Failed to fetch deals' });
  }
});

// Get deal journey by ID
router.get('/:id', async (req: any, res: any) => {
  try {
    const dealJourney = await DealJourney.findById(req.params.id)
      .populate('propertyId')
      .populate('landlordId')
      .populate('tenantId')
      .populate('agentId')
      .populate('stages.assignedTo', 'name email');

    if (!dealJourney) {
      return res.status(404).json({ error: 'Deal journey not found' });
    }

    res.json({
      success: true,
      data: dealJourney,
    });
  } catch (error: any) {
    console.error('Error fetching deal journey:', error);
    res.status(500).json({ error: 'Failed to fetch deal journey' });
  }
});

// Update stage status
router.patch('/:id/stage/:stageId', async (req: any, res: any) => {
  try {
    const { id, stageId } = req.params;
    // Schema validation enforced for payload
    const { status, notes } = req.body;

    const dealJourney = await DealJourney.findById(id);

    if (!dealJourney) {
      return res.status(404).json({ error: 'Deal journey not found' });
    }

    const stage = dealJourney.stages.find((s: any) => s.stageId === stageId);

    if (!stage) {
      return res.status(404).json({ error: 'Stage not found' });
    }

    stage.status = status;
    if (notes) stage.notes = notes;

    if (status === 'completed') {
      stage.completedAt = new Date();
    } else if (status === 'in_progress') {
      stage.startDate = new Date();
    }

    // Update overall status
    const completedStages = dealJourney.stages.filter((s: any) => s.status === 'completed').length;
    if (completedStages === dealJourney.stages.length) {
      dealJourney.overallStatus = 'completed';
      dealJourney.actualCompletionDate = new Date();
    } else {
      // Find the current stage
      const currentStage: any = dealJourney.stages.find((s: any) => s.status === 'in_progress');
      if (currentStage) {
        if (currentStage.stageId.includes('offer')) dealJourney.overallStatus = 'offer_stage';
        else if (currentStage.stageId.includes('approval'))
          dealJourney.overallStatus = 'approval_stage';
        else if (currentStage.stageId.includes('contract'))
          dealJourney.overallStatus = 'contract_stage';
        else if (currentStage.stageId.includes('signature'))
          dealJourney.overallStatus = 'signature_stage';
      }
    }

    await dealJourney.save();

    res.json({
      success: true,
      message: 'Stage updated',
      data: dealJourney,
    });
  } catch (error: any) {
    console.error('Error updating stage:', error);
    res.status(500).json({ error: 'Failed to update stage' });
  }
});

// Add activity to stage
router.post('/:id/stage/:stageId/activity', async (req: any, res: any) => {
  try {
    const { id, stageId } = req.params;
    const { activityType, description, performedBy } = req.body;

    const dealJourney = await DealJourney.findById(id);

    if (!dealJourney) {
      return res.status(404).json({ error: 'Deal journey not found' });
    }

    const stage = dealJourney.stages.find((s: any) => s.stageId === stageId);

    if (!stage) {
      return res.status(404).json({ error: 'Stage not found' });
    }

    (stage.activities as any).push({
      activityType,
      description,
      timestamp: new Date(),
      performedBy,
    });

    await dealJourney.save();

    res.json({
      success: true,
      message: 'Activity added',
      data: dealJourney,
    });
  } catch (error: any) {
    console.error('Error adding activity:', error);
    res.status(500).json({ error: 'Failed to add activity' });
  }
});

// Send notification to party
router.post('/:id/notify', async (req: any, res: any) => {
  try {
    const { id } = req.params;
    const { recipientId, type, title, message } = req.body;

    const dealJourney = await DealJourney.findById(id);

    if (!dealJourney) {
      return res.status(404).json({ error: 'Deal journey not found' });
    }

    const notification = {
      recipientId,
      type,
      title,
      message,
      isRead: false,
      createdAt: new Date(),
    };

    dealJourney.notifications.push(notification);
    await dealJourney.save();

    res.json({
      success: true,
      message: 'Notification sent',
      data: dealJourney,
    });
  } catch (error: any) {
    console.error('Error sending notification:', error);
    res.status(500).json({ error: 'Failed to send notification' });
  }
});

// Mark notification as read
router.patch('/:id/notification/:notificationId/read', async (req: any, res: any) => {
  try {
    const { id, notificationId } = req.params;

    const dealJourney = await DealJourney.findById(id);

    if (!dealJourney) {
      return res.status(404).json({ error: 'Deal journey not found' });
    }

    const notification = dealJourney.notifications.id(notificationId);

    if (!notification) {
      return res.status(404).json({ error: 'Notification not found' });
    }

    notification.isRead = true;
    notification.readAt = new Date();

    await dealJourney.save();

    res.json({
      success: true,
      message: 'Notification marked as read',
      data: notification,
    });
  } catch (error: any) {
    console.error('Error marking notification:', error);
    res.status(500).json({ error: 'Failed to mark notification' });
  }
});

// Get notifications for a user
router.get('/:userId/notifications', async (req: any, res: any) => {
  try {
    const { userId } = req.params;

    const deals = await DealJourney.find({
      'notifications.recipientId': userId,
    });

    const notifications: any[] = [];

    for (const deal of deals) {
      if (Array.isArray(deal.notifications)) {
        for (const n of deal.notifications) {
          if (n && n.recipientId && n.recipientId.toString() === userId) {
            notifications.push({
              ...((n as any)._doc || n),
              dealId: deal._id,
            });
          }
        }
      }
    }

    notifications.sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    res.json({
      success: true,
      data: notifications,
      count: notifications.length,
    });
  } catch (error: any) {
    console.error('Error fetching notifications:', error);
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
});

export default router;
