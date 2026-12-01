// @ts-nocheck
import { CONTRACT_HTML_STYLES } from './contractHtmlStyles.js';
export function generateContractHTML(contract) {
    const {
      propertyDetails,
      landlordDetails,
      tenantDetails,
      agentDetails,
      leaseTerms,
    } = contract;

    const startDate = new Date(leaseTerms.startDate).toLocaleDateString();
    const endDate = new Date(leaseTerms.endDate).toLocaleDateString();

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Tenancy Contract</title>
    ${CONTRACT_HTML_STYLES}
</head>
<body>
    <div class="header">
        <h1>TENANCY AGREEMENT</h1>
        <p style="margin: 10px 0 0 0; color: #999;">EJARI Compliant</p>
    </div>

    <!-- Property Details Section -->
    <div class="section">
        <div class="section-title">PROPERTY DETAILS</div>
        <div class="section-content">
            <div class="field-row">
                <div class="field">
                    <div class="field-label">Property Name</div>
                    <div class="field-value">${propertyDetails.name || 'N/A'}</div>
                </div>
                <div class="field">
                    <div class="field-label">Property Type</div>
                    <div class="field-value">${propertyDetails.type || 'N/A'}</div>
                </div>
            </div>
            <div class="field-row">
                <div class="field">
                    <div class="field-label">Location</div>
                    <div class="field-value">${propertyDetails.location || 'N/A'}</div>
                </div>
                <div class="field">
                    <div class="field-label">Size (sqft)</div>
                    <div class="field-value">${propertyDetails.size || 'N/A'}</div>
                </div>
            </div>
            <div class="field-row">
                <div class="field">
                    <div class="field-label">Bedrooms</div>
                    <div class="field-value">${propertyDetails.bedrooms || 'N/A'}</div>
                </div>
                <div class="field">
                    <div class="field-label">Bathrooms</div>
                    <div class="field-value">${propertyDetails.bathrooms || 'N/A'}</div>
                </div>
            </div>
        </div>
    </div>

    <!-- Landlord Section -->
    <div class="section">
        <div class="section-title">LANDLORD INFORMATION</div>
        <div class="section-content">
            <div class="field-row">
                <div class="field">
                    <div class="field-label">Full Name</div>
                    <div class="field-value">${landlordDetails.name}</div>
                </div>
                <div class="field">
                    <div class="field-label">Nationality</div>
                    <div class="field-value">${landlordDetails.nationality}</div>
                </div>
            </div>
            <div class="field-row">
                <div class="field">
                    <div class="field-label">Emirates ID</div>
                    <div class="field-value">${landlordDetails.emiratesId}</div>
                </div>
                <div class="field">
                    <div class="field-label">Passport No.</div>
                    <div class="field-value">${landlordDetails.passportNo}</div>
                </div>
            </div>
            <div class="field-row">
                <div class="field">
                    <div class="field-label">Email</div>
                    <div class="field-value">${landlordDetails.email}</div>
                </div>
                <div class="field">
                    <div class="field-label">Phone</div>
                    <div class="field-value">${landlordDetails.phone}</div>
                </div>
            </div>
        </div>
    </div>

    <!-- Tenant Section -->
    <div class="section">
        <div class="section-title">TENANT INFORMATION</div>
        <div class="section-content">
            <div class="field-row">
                <div class="field">
                    <div class="field-label">Full Name</div>
                    <div class="field-value">${tenantDetails.name}</div>
                </div>
                <div class="field">
                    <div class="field-label">Nationality</div>
                    <div class="field-value">${tenantDetails.nationality}</div>
                </div>
            </div>
            <div class="field-row">
                <div class="field">
                    <div class="field-label">Emirates ID</div>
                    <div class="field-value">${tenantDetails.emiratesId}</div>
                </div>
                <div class="field">
                    <div class="field-label">Passport No.</div>
                    <div class="field-value">${tenantDetails.passportNo}</div>
                </div>
            </div>
            <div class="field-row">
                <div class="field">
                    <div class="field-label">Email</div>
                    <div class="field-value">${tenantDetails.email}</div>
                </div>
                <div class="field">
                    <div class="field-label">Phone</div>
                    <div class="field-value">${tenantDetails.phone}</div>
                </div>
            </div>
            <div class="field-row">
                <div class="field">
                    <div class="field-label">Occupation</div>
                    <div class="field-value">${tenantDetails.occupation || 'N/A'}</div>
                </div>
                <div class="field">
                    <div class="field-label">Employer</div>
                    <div class="field-value">${tenantDetails.employer || 'N/A'}</div>
                </div>
            </div>
        </div>
    </div>

    <!-- Lease Terms Section -->
    <div class="section">
        <div class="section-title">LEASE TERMS</div>
        <div class="section-content">
            <div class="field-row">
                <div class="field">
                    <div class="field-label">Lease Start Date</div>
                    <div class="field-value">${startDate}</div>
                </div>
                <div class="field">
                    <div class="field-label">Lease End Date</div>
                    <div class="field-value">${endDate}</div>
                </div>
            </div>
            <div class="field-row">
                <div class="field">
                    <div class="field-label">Lease Duration</div>
                    <div class="field-value">${leaseTerms.duration} months</div>
                </div>
                <div class="field">
                    <div class="field-label">Monthly Rent (AED)</div>
                    <div class="field-value">${leaseTerms.monthlyRent.toLocaleString()}</div>
                </div>
            </div>
            <div class="field-row">
                <div class="field">
                    <div class="field-label">Security Deposit (AED)</div>
                    <div class="field-value">${leaseTerms.securityDeposit.toLocaleString()}</div>
                </div>
                <div class="field">
                    <div class="field-label">Cheque Frequency</div>
                    <div class="field-value">${leaseTerms.chequeFrequency}</div>
                </div>
            </div>
            <div class="field-row">
                <div class="field">
                    <div class="field-label">Number of Cheques</div>
                    <div class="field-value">${leaseTerms.noOfCheques}</div>
                </div>
                <div class="field">
                    <div class="field-label">Annual Rent Increase</div>
                    <div class="field-value">${leaseTerms.rentIncreasePercentage}%</div>
                </div>
            </div>
            <div class="field-row">
                <div class="field">
                    <div class="field-label">Maintenance Responsibility</div>
                    <div class="field-value">${leaseTerms.maintenanceResponsibility}</div>
                </div>
                <div class="field">
                    <div class="field-label">Utilities Included</div>
                    <div class="field-value">${leaseTerms.utilities || 'As per agreement'}</div>
                </div>
            </div>
            ${
              leaseTerms.specialTerms
                ? `<div class="field full-width">
                    <div class="field-label">Special Terms & Conditions</div>
                    <div class="field-value">${leaseTerms.specialTerms}</div>
                </div>`
                : ''
            }
        </div>
    </div>

    <!-- Key Obligations -->
    <div class="section">
        <div class="section-title">KEY OBLIGATIONS</div>
        <div class="section-content">
            <ul class="terms-list">
                <li><strong>Tenant Obligations:</strong> Pay rent on time, maintain the property, follow building rules, obtain landlord approval for alterations</li>
                <li><strong>Landlord Obligations:</strong> Maintain the property structure, ensure utilities are available, respect tenant's privacy, complete agreed maintenance</li>
                <li><strong>Security Deposit:</strong> Refundable upon lease termination, less any damages or unpaid rent</li>
                <li><strong>Lease Renewal:</strong> Either party may terminate with proper notice as per UAE law</li>
            </ul>
        </div>
    </div>

    <!-- Signature Section -->
    <div class="signatures">
        <div class="signature-block">
            <div class="signature-name">${landlordDetails.name}</div>
            <div class="signature-title">Landlord</div>
        </div>
        <div class="signature-block">
            <div class="signature-name">${tenantDetails.name}</div>
            <div class="signature-title">Tenant</div>
        </div>
        <div class="signature-block">
            <div class="signature-name">${agentDetails.name}</div>
            <div class="signature-title">Agent/Mediator</div>
        </div>
    </div>

    <div style="margin-top: 40px; text-align: center; color: #999; font-size: 11px;">
        <p>This is a digitally generated tenancy agreement. Signatures collected digitally are legally binding under UAE law.</p>
        <p>Generated on: ${new Date().toLocaleString()}</p>
    </div>
</body>
</html>
    `;
  }
