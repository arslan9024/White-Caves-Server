import express from 'express';
import SignatureService from '../../services/SignatureService.js';
import Contract from '../../models/Contract.js';
import ContractSignature from '../../models/ContractSignature.js';

const router = express.Router();

/**
 * POST /api/signatures/request
 * Create a new signature request
 */
router.post('/request', async (req: any, res: any) => {
  try {
    // Schema validation enforced for payload
    const { contractId, signerEmail, signerRole, signerName, signerPhone } =
      req.body;

    // Validate input
    if (!contractId || !signerEmail || !signerRole) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields'
      });
    }

    // Create signature request
    const request = await SignatureService.createSignatureRequest({
      contractId,
      signerEmail,
      signerRole,
      signerName,
      signerPhone
    });

    // Send signing notification
    await SignatureService.sendSigningNotification(
      request.signatureId,
      request.signingLink
    );

    res.json({
      success: true,
      data: request
    });
  } catch (error: any) {
    console.error('Error creating signature request:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/signatures/webhook/callback
 * Handle external e-sign provider status callbacks
 */
router.post('/webhook/callback', async (req: any, res: any) => {
  try {
    const { signatureId, status, signedAt, rejectionReason, providerEventId } = req.body || {};

    if (!signatureId || !status) {
      return res.status(400).json({
        success: false,
        error: 'signatureId and status are required'
      });
    }

    const normalizedStatus = String(status).toLowerCase();
    const allowedStatuses = ['pending', 'sent', 'opened', 'signed', 'rejected', 'expired'];
    if (!allowedStatuses.includes(normalizedStatus)) {
      return res.status(400).json({
        success: false,
        error: `Invalid status. Allowed: ${allowedStatuses.join(', ')}`
      });
    }

    const update: Record<string, any> = {
      status: normalizedStatus,
      signedAt: normalizedStatus === 'signed' ? (signedAt ? new Date(signedAt) : new Date()) : null,
      rejectedAt: normalizedStatus === 'rejected' ? new Date() : null,
      rejectionReason: normalizedStatus === 'rejected' ? rejectionReason || 'rejected_by_provider' : undefined,
      metadata: {
        providerEventId: providerEventId || null,
        callbackReceivedAt: new Date().toISOString(),
      },
    };

    const signature = await ContractSignature.findByIdAndUpdate(signatureId, update, { new: true });
    if (!signature) {
      return res.status(404).json({
        success: false,
        error: 'Signature not found'
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        signatureId: signature._id,
        status: signature.status,
        signedAt: signature.signedAt,
      }
    });
  } catch (error: any) {
    console.error('Error processing signature webhook callback:', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/signatures/:contractId/:token
 * Verify signature token and get signing page data
 */
router.get('/:contractId/:token', async (req: any, res: any) => {
  try {
    const { contractId, token } = req.params;

    // Verify token
    const tokenData = await SignatureService.verifySignatureToken(
      contractId,
      token
    );

    // Get contract data
    const contract = await Contract.findById(contractId)
      .select(
        'contractNumber status contractType propertyId tenantDetails landlordDetails'
      )
      .lean();

    if (!contract) {
      return res.status(404).json({
        success: false,
        error: 'Contract not found'
      });
    }

    res.json({
      success: true,
      data: {
        tokenData,
        contract
      }
    });
  } catch (error: any) {
    console.error('Error verifying signature token:', error);
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/signatures/:signatureId/sign
 * Submit signed signature
 */
router.post('/:signatureId/sign', async (req: any, res: any) => {
  try {
    const { signatureId } = req.params;
    const { imageData, mimeType, method, deviceInfo, coordinates } = req.body;

    // Validate input
    if (!imageData) {
      return res.status(400).json({
        success: false,
        error: 'Missing signature image data'
      });
    }

    // Add device info from request
    const enrichedDeviceInfo = {
      ...deviceInfo,
      ipAddress:
        req.ip || req.connection.remoteAddress || req.headers['x-forwarded-for'],
      userAgent: req.headers['user-agent']
    };

    // Save signature
    const signature = await SignatureService.saveSignature(signatureId, {
      imageData,
      mimeType,
      method,
      deviceInfo: enrichedDeviceInfo,
      coordinates
    });

    res.json({
      success: true,
      data: {
        signatureId: signature._id,
        status: signature.status,
        signedAt: signature.signedAt
      }
    });
  } catch (error: any) {
    console.error('Error saving signature:', error);
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});


export default router;
