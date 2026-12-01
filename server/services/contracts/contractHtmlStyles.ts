export const CONTRACT_HTML_STYLES = `
    <style>
        body {
            font-family: Arial, sans-serif;
            max-width: 900px;
            margin: 0 auto;
            padding: 20px;
            color: #333;
        }
        .header {
            text-align: center;
            border-bottom: 3px solid #4caf50;
            padding-bottom: 20px;
            margin-bottom: 30px;
        }
        .header h1 {
            margin: 0;
            color: #4caf50;
            font-size: 28px;
        }
        .section {
            margin-bottom: 30px;
            page-break-inside: avoid;
        }
        .section-title {
            background-color: #f0f0f0;
            padding: 12px 15px;
            font-weight: bold;
            font-size: 14px;
            border-left: 4px solid #4caf50;
            margin-bottom: 15px;
        }
        .section-content {
            padding: 0 15px;
        }
        .field-row {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 30px;
            margin-bottom: 12px;
        }
        .field {
            margin-bottom: 12px;
        }
        .field-label {
            font-weight: bold;
            color: #555;
            font-size: 12px;
            text-transform: uppercase;
            margin-bottom: 5px;
        }
        .field-value {
            color: #000;
            padding: 8px;
            background-color: #f9f9f9;
            border-left: 2px solid #ddd;
            font-size: 14px;
        }
        .full-width {
            grid-column: 1 / -1;
        }
        .terms-list {
            list-style-type: none;
            padding-left: 0;
        }
        .terms-list li {
            padding: 8px 0;
            border-bottom: 1px solid #eee;
            line-height: 1.6;
        }
        .terms-list strong {
            color: #4caf50;
        }
        .signatures {
            margin-top: 40px;
            display: grid;
            grid-template-columns: 1fr 1fr 1fr;
            gap: 30px;
        }
        .signature-block {
            text-align: center;
            border-top: 1px solid #000;
            padding-top: 60px;
        }
        .signature-name {
            font-weight: bold;
            margin-top: 10px;
            font-size: 12px;
        }
        .signature-title {
            color: #666;
            font-size: 11px;
            margin-top: 3px;
        }
        @media print {
            body { padding: 0; }
            .page-break { page-break-after: always; }
        }
    </style>
`;
