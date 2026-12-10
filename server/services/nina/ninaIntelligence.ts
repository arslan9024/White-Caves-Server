/**
 * ninaIntelligence.ts
 * White Caves Real Estate LLC — AI Nina Executive Intelligence Facade (AEG-042)
 *
 * Unified entry point for Nina's 5 architectural upgrades:
 *  1. Predictive Conversation Analysis (pre-send simulation, micro-intent, memory stitching)
 *  2. Structured Learning & Pattern Extraction (playbooks, drop-off forensics, self-evaluating graph)
 *  3. Multi-Modal Voice & Tone Mastery (prosody calibration, EN/AR code-switching)
 *  4. Supervisory Orchestration (real-time coaching, dynamic lead routing)
 *  5. Privacy-Safe Continuous Training (PII scrubbing, synthetic stress-testing)
 */

export * from './predictive/predictiveAnalysis.constants.js';
export * from './predictive/preSendSimulator.fp.js';
export * from './predictive/microIntentScorer.fp.js';
export * from './predictive/crossChannelMemoryStitcher.fp.js';

export * from './learning/learningPipeline.constants.js';
export * from './learning/winLossPlaybookExtractor.fp.js';
export * from './learning/dropOffForensics.fp.js';
export * from './learning/selfEvaluatingGraph.fp.js';

export * from './multimodal/voiceAndTone.constants.js';
export * from './multimodal/prosodyCalibrator.fp.js';
export * from './multimodal/codeSwitchNormalizer.fp.js';

export * from './supervisory/supervisoryOrchestration.constants.js';
export * from './supervisory/realTimeCoach.fp.js';
export * from './supervisory/dynamicLeadRouter.fp.js';

export * from './privacy/privacyTraining.constants.js';
export * from './privacy/piiScrubber.fp.js';
export * from './privacy/syntheticStressTester.fp.js';

export * from './learning/ninaLearningPersistence.service.js';
export * from './learning/ninaDealOutcomeLearner.service.js';
export * from './semantic/semanticReasoning.fp.js';
