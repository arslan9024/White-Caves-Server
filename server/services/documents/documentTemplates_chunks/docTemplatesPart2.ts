import { SHARED_CSS, MOU_TEMPLATE, FORM_F_TEMPLATE, NOC_TEMPLATE } from './docTemplatesPart1.js';

// ─── 4. Commission Invoice ──────────────────────────────────────────────

export const COMMISSION_INVOICE_TEMPLATE = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Commission Invoice</title>
<style>${SHARED_CSS}</style></head>
<body><div class="document">
  <div class="header">
    <div class="logo">WHITE CAVES</div>
    <h1>Commission Invoice</h1>
    <div class="subtitle">Tax Invoice — VAT Registered</div>
  </div>

  <div class="section" style="display:flex;justify-content:space-between;">
    <div>
      <h2>From</h2>
      <p><strong>White Caves Real Estate LLC</strong></p>
      <p>Dubai, UAE</p>
      <p>TRN: {{trnNumber}}</p>
    </div>
    <div style="text-align:right;">
      <div class="field-row"><span class="field-label">Invoice #</span><span class="field-value">{{invoiceNumber}}</span></div>
      <div class="field-row"><span class="field-label">Date</span><span class="field-value">{{invoiceDate}}</span></div>
      <div class="field-row"><span class="field-label">Due Date</span><span class="field-value">{{dueDate}}</span></div>
    </div>
  </div>

  <div class="section">
    <h2>Bill To</h2>
    <div class="field-row"><span class="field-label">Client</span><span class="field-value">{{clientName}}</span></div>
    <div class="field-row"><span class="field-label">Company</span><span class="field-value">{{clientCompany}}</span></div>
    <div class="field-row"><span class="field-label">Email</span><span class="field-value">{{clientEmail}}</span></div>
  </div>

  <div class="section">
    <h2>Commission Details</h2>
    <table>
      <thead>
        <tr><th>Description</th><th>Property</th><th>Rate</th><th>Amount (AED)</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>{{commissionType}} Commission</td>
          <td>{{propertyTitle}}</td>
          <td>{{commissionRate}}%</td>
          <td style="text-align:right">{{commissionAmount}}</td>
        </tr>
      </tbody>
    </table>
  </div>

  <div class="section" style="text-align:right;">
    <div class="field-row"><span class="field-label">Subtotal</span><span class="field-value">AED {{subtotal}}</span></div>
    <div class="field-row"><span class="field-label">VAT (5%)</span><span class="field-value">AED {{vatAmount}}</span></div>
    <div class="highlight" style="text-align:right;margin-top:10px;">
      <div class="field-row"><span class="field-label">Total Due</span><span class="field-value amount">AED {{totalAmount}}</span></div>
    </div>
  </div>

  <div class="section">
    <h2>Payment Details</h2>
    <div class="field-row"><span class="field-label">Bank</span><span class="field-value">{{bankName}}</span></div>
    <div class="field-row"><span class="field-label">Account Name</span><span class="field-value">White Caves Real Estate LLC</span></div>
    <div class="field-row"><span class="field-label">IBAN</span><span class="field-value">{{iban}}</span></div>
    <div class="field-row"><span class="field-label">SWIFT</span><span class="field-value">{{swiftCode}}</span></div>
  </div>

  <div class="footer">
    <p>Ref: INV-{{referenceNumber}} | Generated: {{generatedAt}}</p>
    <p>White Caves Real Estate LLC — Licensed Broker, Dubai, UAE</p>
  </div>
</div></body></html>`;

// ─── 5. Viewing Report ──────────────────────────────────────────────────

export const VIEWING_REPORT_TEMPLATE = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Viewing Report</title>
<style>${SHARED_CSS}</style></head>
<body><div class="document">
  <div class="header">
    <div class="logo">WHITE CAVES</div>
    <h1>Property Viewing Report</h1>
    <div class="subtitle">Agent Feedback & Assessment</div>
  </div>

  <div class="section">
    <h2>Viewing Information</h2>
    <div class="field-row"><span class="field-label">Date</span><span class="field-value">{{viewingDate}}</span></div>
    <div class="field-row"><span class="field-label">Time</span><span class="field-value">{{viewingTime}}</span></div>
    <div class="field-row"><span class="field-label">Agent</span><span class="field-value">{{agentName}}</span></div>
    <div class="field-row"><span class="field-label">Status</span><span class="field-value">{{viewingStatus}}</span></div>
  </div>

  <div class="section">
    <h2>Client Details</h2>
    <div class="field-row"><span class="field-label">Name</span><span class="field-value">{{clientName}}</span></div>
    <div class="field-row"><span class="field-label">Phone</span><span class="field-value">{{clientPhone}}</span></div>
    <div class="field-row"><span class="field-label">Budget</span><span class="field-value">AED {{clientBudget}}</span></div>
    <div class="field-row"><span class="field-label">Lead Score</span><span class="field-value">{{leadScore}}/100</span></div>
  </div>

  <div class="section">
    <h2>Property Viewed</h2>
    <div class="field-row"><span class="field-label">Property</span><span class="field-value">{{propertyTitle}}</span></div>
    <div class="field-row"><span class="field-label">Location</span><span class="field-value">{{propertyLocation}}</span></div>
    <div class="field-row"><span class="field-label">Price</span><span class="field-value">AED {{propertyPrice}}</span></div>
    <div class="field-row"><span class="field-label">Type</span><span class="field-value">{{propertyType}}</span></div>
    <div class="field-row"><span class="field-label">Size</span><span class="field-value">{{propertyArea}} sq ft</span></div>
  </div>

  <div class="section">
    <h2>Agent Assessment</h2>
    <div class="highlight">
      <div class="field-row"><span class="field-label">Client Interest Level</span><span class="field-value">{{interestLevel}}/10</span></div>
      <div class="field-row"><span class="field-label">Likelihood to Proceed</span><span class="field-value">{{likelihood}}</span></div>
    </div>
  </div>

  <div class="section">
    <h2>Feedback & Notes</h2>
    <p>{{feedback}}</p>
  </div>

  <div class="section">
    <h2>Follow-Up Action</h2>
    <p>{{followUpAction}}</p>
    <div class="field-row"><span class="field-label">Next Contact Date</span><span class="field-value">{{nextContactDate}}</span></div>
  </div>

  <div class="footer">
    <p>Ref: VR-{{referenceNumber}} | Generated: {{generatedAt}}</p>
    <p>White Caves Real Estate LLC — Property Viewing Report</p>
  </div>
</div></body></html>`;

// ─── 6. Offer Letter ────────────────────────────────────────────────────

export const OFFER_LETTER_TEMPLATE = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Offer Letter</title>
<style>${SHARED_CSS}</style></head>
<body><div class="document">
  <div class="header">
    <div class="logo">WHITE CAVES</div>
    <h1>Property Offer Letter</h1>
    <div class="subtitle">Formal Purchase / Lease Offer</div>
  </div>

  <div class="section">
    <p>Date: <strong>{{date}}</strong></p>
    <p>To: <strong>{{sellerName}}</strong></p>
    <p>From: <strong>{{buyerName}}</strong></p>
  </div>

  <div class="section">
    <h2>Property</h2>
    <div class="field-row"><span class="field-label">Property</span><span class="field-value">{{propertyTitle}}</span></div>
    <div class="field-row"><span class="field-label">Location</span><span class="field-value">{{propertyLocation}}</span></div>
    <div class="field-row"><span class="field-label">Type</span><span class="field-value">{{propertyType}}</span></div>
    <div class="field-row"><span class="field-label">Listed Price</span><span class="field-value">AED {{listedPrice}}</span></div>
  </div>

  <div class="section">
    <h2>Offer Details</h2>
    <div class="highlight">
      <div class="field-row"><span class="field-label">Offered Price</span><span class="field-value amount">AED {{offeredPrice}}</span></div>
    </div>
    <div class="field-row"><span class="field-label">Earnest Deposit</span><span class="field-value">AED {{earnestDeposit}}</span></div>
    <div class="field-row"><span class="field-label">Payment Method</span><span class="field-value">{{paymentMethod}}</span></div>
    <div class="field-row"><span class="field-label">Proposed Closing</span><span class="field-value">{{proposedClosing}}</span></div>
    <div class="field-row"><span class="field-label">Offer Valid Until</span><span class="field-value">{{validUntil}}</span></div>
  </div>

  <div class="section">
    <h2>Conditions</h2>
    <ol class="terms">
      <li>This offer is subject to satisfactory property inspection.</li>
      <li>The buyer agrees to provide proof of funds within 5 business days of acceptance.</li>
      <li>{{additionalConditions}}</li>
    </ol>
  </div>

  <div class="section">
    <h2>Buyer Information</h2>
    <div class="field-row"><span class="field-label">Name</span><span class="field-value">{{buyerName}}</span></div>
    <div class="field-row"><span class="field-label">Contact</span><span class="field-value">{{buyerPhone}}</span></div>
    <div class="field-row"><span class="field-label">Email</span><span class="field-value">{{buyerEmail}}</span></div>
  </div>

  <div class="signature-block">
    <div class="signature-line"><div class="line">Buyer Signature</div></div>
    <div class="signature-line"><div class="line">Date</div></div>
  </div>

  <div class="footer">
    <p>Ref: OL-{{referenceNumber}} | Generated: {{generatedAt}}</p>
    <p>Facilitated by White Caves Real Estate LLC — Dubai, UAE</p>
  </div>
</div></body></html>`;

// ─── Template Registry ──────────────────────────────────────────────────

export const DOCUMENT_TEMPLATES: Record<string, string> = {
  mou: MOU_TEMPLATE,
  form_f: FORM_F_TEMPLATE,
  noc: NOC_TEMPLATE,
  commission_invoice: COMMISSION_INVOICE_TEMPLATE,
  viewing_report: VIEWING_REPORT_TEMPLATE,
  offer_letter: OFFER_LETTER_TEMPLATE,
};

export const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  mou: 'Memorandum of Understanding',
  form_f: 'Form F — Tenancy Contract',
  noc: 'No Objection Certificate',
  commission_invoice: 'Commission Invoice',
  viewing_report: 'Property Viewing Report',
  offer_letter: 'Property Offer Letter',
};

