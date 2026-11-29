import { describe, it, expect } from 'vitest';
import {
  classifyInboundLandlordReply,
  LOCKED_IDENTITY_REPLY,
} from './dh2InboundReplyClassifier.js';

describe('dh2InboundReplyClassifier — Unit & Boundary Tests', () => {
  it('classifies identity queries in English and Arabic and attaches locked reply', () => {
    const q1 = classifyInboundLandlordReply('Who is this?');
    expect(q1.category).toBe('IDENTITY_QUERY');
    expect(q1.actionRequired).toBe('SEND_IDENTITY_INTRO');
    expect(q1.autoReplyText).toBe(LOCKED_IDENTITY_REPLY);

    const q2 = classifyInboundLandlordReply('Who are you and how did you get my number?');
    expect(q2.category).toBe('IDENTITY_QUERY');
    expect(q2.actionRequired).toBe('SEND_IDENTITY_INTRO');

    const q3 = classifyInboundLandlordReply('من معي؟');
    expect(q3.category).toBe('IDENTITY_QUERY');
    expect(q3.actionRequired).toBe('SEND_IDENTITY_INTRO');

    const q4 = classifyInboundLandlordReply('من انت ومن وين جبت رقمي');
    expect(q4.category).toBe('IDENTITY_QUERY');
    expect(q4.actionRequired).toBe('SEND_IDENTITY_INTRO');
  });

  it('classifies property available for rent accurately', () => {
    const r1 = classifyInboundLandlordReply('Yes, it is available for rent');
    expect(r1.category).toBe('AVAILABLE_RENT');
    expect(r1.actionRequired).toBe('ESCALATE_MASTER_CLOSER');

    const r2 = classifyInboundLandlordReply('Vacant now, asking 95k');
    expect(r2.category).toBe('AVAILABLE_RENT');
    expect(r2.extractedRentAed).toBe(95000);
    expect(r2.actionRequired).toBe('ESCALATE_MASTER_CLOSER');

    const r3 = classifyInboundLandlordReply('نعم الفيلا شاغرة ومتاحة للإيجار');
    expect(r3.category).toBe('AVAILABLE_RENT');
    expect(r3.actionRequired).toBe('ESCALATE_MASTER_CLOSER');
  });

  it('classifies property available for sale accurately', () => {
    const s1 = classifyInboundLandlordReply('Actually I want to sell it');
    expect(s1.category).toBe('AVAILABLE_SALE');
    expect(s1.actionRequired).toBe('ESCALATE_MASTER_CLOSER');

    const s2 = classifyInboundLandlordReply('Available for sale, asking 1.8M');
    expect(s2.category).toBe('AVAILABLE_SALE');
    expect(s2.extractedPriceAed).toBe(1800000);
    expect(s2.actionRequired).toBe('ESCALATE_MASTER_CLOSER');

    const s3 = classifyInboundLandlordReply('معروضة للبيع فقط');
    expect(s3.category).toBe('AVAILABLE_SALE');
    expect(s3.actionRequired).toBe('ESCALATE_MASTER_CLOSER');
  });

  it('classifies tenanted / rented properties accurately', () => {
    const t1 = classifyInboundLandlordReply('Sorry, it is already rented out');
    expect(t1.category).toBe('TENANTED');
    expect(t1.actionRequired).toBe('UPDATE_STATUS');

    const t2 = classifyInboundLandlordReply('Currently tenanted until December');
    expect(t2.category).toBe('TENANTED');
    expect(t2.actionRequired).toBe('UPDATE_STATUS');

    const t3 = classifyInboundLandlordReply('مؤجرة حاليا');
    expect(t3.category).toBe('TENANTED');
    expect(t3.actionRequired).toBe('UPDATE_STATUS');
  });

  it('classifies DND / opt-out requests cleanly', () => {
    const d1 = classifyInboundLandlordReply('STOP messaging me');
    expect(d1.category).toBe('DND_OPT_OUT');
    expect(d1.actionRequired).toBe('SUPPRESS_DND');

    const d2 = classifyInboundLandlordReply('Wrong number, do not contact');
    expect(d2.category).toBe('DND_OPT_OUT');
    expect(d2.actionRequired).toBe('SUPPRESS_DND');

    const d3 = classifyInboundLandlordReply('الرقم غلط رجاء لا تتصل');
    expect(d3.category).toBe('DND_OPT_OUT');
    expect(d3.actionRequired).toBe('SUPPRESS_DND');
  });
});
