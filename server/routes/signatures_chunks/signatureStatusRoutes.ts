import express from 'express';
import SignatureService from '../../services/SignatureService.js';
import Contract from '../../models/Contract.js';
import ContractSignature from '../../models/ContractSignature.js';

const router = express.Router();

/**
 * GET /api/signatures/:contractId/status
 * Get signature status for a contract
 */
router.get('/:contractId/status', async (req: any, res: any) => {
  try {
    const { contractId } = req.params;

    const status = await SignatureService.getSignatureStatus(contractId);

    res.json({
      success: true,
      data: status
    });
  } catch (error: any) {
    console.error('Error getting signature status:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/signatures/:contractId/stats
 * Get signature statistics
 */
router.get('/:contractId/stats', async (req: any, res: any) => {
  try {
    const { contractId } = req.params;

    const stats = await SignatureService.getSignatureStats(contractId);

    res.json({
      success: true,
      data: stats
    });
  } catch (error: any) {
    console.error('Error getting signature stats:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/signatures/:contractId/audit
 * Get audit trail for a contract
 */
router.get('/:contractId/audit', async (req: any, res: any) => {
  try {
    const { contractId } = req.params;

    const auditTrail = await SignatureService.getAuditTrail(contractId);

    res.json({
      success: true,
      data: auditTrail
    });
  } catch (error: any) {
    console.error('Error getting audit trail:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/signatures/:signatureId/resend
 * Resend signing request
 */
router.post('/:signatureId/resend', async (req: any, res: any) => {
  try {
    const { signatureId } = req.params;

    const request = await SignatureService.resendSigningRequest(signatureId);

    // Send notification
    await SignatureService.sendSigningNotification(
      request.signatureId,
      request.signingLink
    );

    res.json({
      success: true,
      data: request
    });
  } catch (error: any) {
    console.error('Error resending signature request:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/signatures/:signatureId/cancel
 * Cancel signature request
 */
router.post('/:signatureId/cancel', async (req: any, res: any) => {
  try {
    const { signatureId } = req.params;

    const signature = await SignatureService.cancelSignatureRequest(signatureId);

    res.json({
      success: true,
      data: signature
    });
  } catch (error: any) {
    console.error('Error cancelling signature request:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/signatures/batch/request
 * Create multiple signature requests at once
 */
router.post('/batch/request', async (req: any, res: any) => {
  try {
    const { contractId, signers } = req.body;

    // Validate input
    if (!contractId || !signers || !Array.isArray(signers)) {
      return res.status(400).json({
        success: false,
        error: 'Missing or invalid contractId/signers'
      });
    }

    // Create batch requests
    const requests = await SignatureService.createBatchSignatureRequests(
      contractId,
      signers
    );

    // Send notifications
    for (const request of requests) {
      await SignatureService.sendSigningNotification(
        request.signatureId,
        request.signingLink
      );
    }

    res.json({
      success: true,
      data: {
        count: requests.length,
        requests
      }
    });
  } catch (error: any) {
    console.error('Error creating batch signature requests:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/signatures/user/:userEmail/pending
 * Get pending signatures for a user
 */
router.get('/user/:userEmail/pending', async (req: any, res: any) => {
  try {
    const { userEmail } = req.params;

    const signatures = await SignatureService.getPendingSignatures(userEmail);

    res.json({
      success: true,
      data: signatures
    });
  } catch (error: any) {
    console.error('Error getting pending signatures:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/signatures/bulk/status
 * Get signature status for multiple contracts
 */
router.post('/bulk/status', async (req: any, res: any) => {
  try {
    const { contractIds } = req.body;

    // Validate input
    if (!contractIds || !Array.isArray(contractIds)) {
      return res.status(400).json({
        success: false,
        error: 'Missing or invalid contractIds'
      });
    }

    // Get bulk status
    const statusMap = await SignatureService.getBulkSignatureStatus(contractIds);

    res.json({
      success: true,
      data: statusMap
    });
  } catch (error: any) {
    console.error('Error getting bulk signature status:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});


export default router;
