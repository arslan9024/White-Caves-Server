import express from 'express';
import UserType from '../../models/UserType.js';
import ServiceCatalog from '../../models/ServiceCatalog.js';
import DubaiCommunity from '../../models/DubaiCommunity.js';
import AMLRiskAssessment from '../../models/AMLRiskAssessment.js';
import Commission from '../../models/Commission.js';

const router = express.Router();
router.post('/aml/assess', async (req: any, res: any) => {
  try {
    const { entityType, entityId, entityName, transactionType, transactionValue, checks } = req.body;
    
    const assessmentId = `AML-${Date.now()}-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;
    
    const assessment: any = new AMLRiskAssessment({
      assessmentId,
      entityType,
      entityId,
      entityName,
      transactionType,
      transactionValue,
      dubaiSpecificChecks: checks || {}
    });
    
    assessment.calculateRiskScore();
    
    if (assessment.riskScore >= 70) {
      assessment.goAMLReporting.reportRequired = true;
      assessment.enhancedDueDiligence.required = true;
    }
    
    if (assessment.riskScore < 25) {
      assessment.autoApproved = true;
      assessment.reviewStatus = 'approved';
    }
    
    await assessment.save();
    
    res.status(201).json({ 
      success: true, 
      data: {
        assessmentId: assessment.assessmentId,
        riskScore: assessment.riskScore,
        riskLevel: assessment.riskLevel,
        autoApproved: assessment.autoApproved,
        eddRequired: assessment.enhancedDueDiligence.required,
        goAMLRequired: assessment.goAMLReporting.reportRequired
      }
    });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/aml/quick-score', async (req: any, res: any) => {
  try {
    const { amount, isCash, isPEP, nationality, priceDeviation, monthsSincePurchase } = req.body;
    
    let score = 0;
    const factors: any[] = [];
    
    if (amount > 2000000) {
      score += 30;
      factors.push({ factor: 'High value transaction (>AED 2M)', score: 30 });
    }
    
    if (isCash && amount > 55000) {
      score += 40;
      factors.push({ factor: 'Cash transaction exceeds AED 55K threshold', score: 40 });
    }
    
    if (isPEP) {
      score += 25;
      factors.push({ factor: 'Politically Exposed Person (PEP)', score: 25 });
    }
    
    const highRiskCountries = ['Iran', 'Syria', 'Yemen', 'North Korea', 'Russia', 'Belarus'];
    if (highRiskCountries.includes(nationality)) {
      score += 35;
      factors.push({ factor: `High-risk nationality: ${nationality}`, score: 35 });
    }
    
    if (Math.abs(priceDeviation || 0) > 25) {
      score += 20;
      factors.push({ factor: `Price deviation >25% from market value`, score: 20 });
    }
    
    if (monthsSincePurchase && monthsSincePurchase < 6) {
      score += 20;
      factors.push({ factor: 'Property flipping (<6 months ownership)', score: 20 });
    }
    
    const finalScore = Math.min(100, score);
    let riskLevel = 'low';
    if (finalScore >= 70) riskLevel = 'critical';
    else if (finalScore >= 50) riskLevel = 'high';
    else if (finalScore >= 25) riskLevel = 'medium';
    
    res.json({
      success: true,
      data: {
        riskScore: finalScore,
        riskLevel,
        factors,
        eddRequired: finalScore >= 50,
        goAMLRequired: finalScore >= 70,
        recommendation: finalScore >= 70 ? 'Block transaction pending review' :
                       finalScore >= 50 ? 'Enhanced due diligence required' :
                       finalScore >= 25 ? 'Standard verification' : 'Auto-approve eligible'
      }
    });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/aml/:assessmentId', async (req: any, res: any) => {
  try {
    const assessment: any = await AMLRiskAssessment.findOne({ assessmentId: req.params.assessmentId });
    if (!assessment) return res.status(404).json({ success: false, error: 'Assessment not found' });
    res.json({ success: true, data: assessment });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==================== COMMISSION CALCULATOR ====================

router.post('/commission/calculate', async (req: any, res: any) => {
  try {
    const { 
      transactionValue, 
      transactionType = 'sale',
      baseRate = 2,
      agentSharePercent = 50,
      tier = 'standard',
      adjustments = []
    } = req.body;
    
    let effectiveRate = baseRate;
    const tierAdjustments = {
      ultra_prime: 0.5,
      luxury: 0.25,
      premium: 0,
      standard: 0
    };
    effectiveRate += ((tierAdjustments as Record<string, any>)[tier] || 0);
    
    adjustments.forEach((adj: any) => {
      effectiveRate += adj.percentage;
    });
    
    const grossCommission = transactionValue * (effectiveRate / 100);
    const vatRate = 5;
    const vatAmount = grossCommission * (vatRate / 100);
    const netCommission = grossCommission + vatAmount;
    
    const companyShare = grossCommission * ((100 - agentSharePercent) / 100);
    const agentShare = grossCommission * (agentSharePercent / 100);
    
    res.json({
      success: true,
      data: {
        transactionValue,
        transactionType,
        tier,
        effectiveRate: effectiveRate.toFixed(2) + '%',
        grossCommission: Math.round(grossCommission),
        vatAmount: Math.round(vatAmount),
        netCommission: Math.round(netCommission),
        splits: {
          company: {
            percentage: 100 - agentSharePercent,
            amount: Math.round(companyShare)
          },
          agent: {
            percentage: agentSharePercent,
            amount: Math.round(agentShare)
          }
        },
        breakdown: {
          baseRate: baseRate + '%',
          tierAdjustment: ((tierAdjustments as Record<string, any>)[tier] || 0) + '%',
          customAdjustments: adjustments
        }
      }
    });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/commission/create', async (req: any, res: any) => {
  try {
    const commissionId = `COM-${Date.now()}-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;
    const commission: any = new Commission({ ...req.body, commissionId });
    commission.calculateCommission();
    await commission.save();
    res.status(201).json({ success: true, data: commission });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/commission/:id', async (req: any, res: any) => {
  try {
    const commission: any = await Commission.findOne({ commissionId: req.params.id });
    if (!commission) return res.status(404).json({ success: false, error: 'Commission not found' });
    res.json({ success: true, data: commission });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==================== LEAD SCORING ====================

export default router;
