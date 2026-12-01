const PDFDocument = require('pdfkit');

function generateInvoicePdfBuffer({ invoice, customer, vehicle, settings }) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ margin: 45, size: 'A4' });
      const chunks = [];

      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const garageName = settings?.garageName || 'ApexAuto Service Centre';
      const garageAddress = settings?.address || '';
      const garagePhone = settings?.phone || '';
      const gstin = settings?.gstin || '';

      doc.fontSize(20).fillColor('#0f172a').text(garageName);
      doc.fontSize(9).fillColor('#475569').text(garageAddress);
      doc.text(`Phone: ${garagePhone}  |  GSTIN: ${gstin}`);
      doc.moveDown(1);

      doc.fontSize(15).fillColor('#0f172a').text(`TAX INVOICE: ${invoice.invoiceNumber}`);
      doc
        .fontSize(10)
        .fillColor('#334155')
        .text(`Issue Date: ${new Date(invoice.issueDate).toLocaleDateString('en-IN')}`)
        .text(`Payment Status: ${invoice.paymentStatus}`);
      doc.moveDown(0.8);

      doc.fontSize(11).fillColor('#0f172a').text('Customer & Vehicle Details');
      doc
        .fontSize(10)
        .fillColor('#334155')
        .text(`Customer: ${customer?.name || 'Customer'} (${customer?.email || ''})`)
        .text(`Phone: ${customer?.phone || 'N/A'}`)
        .text(
          `Vehicle: ${vehicle?.make || ''} ${vehicle?.model || ''} (${vehicle?.registrationNumber || ''})`
        );
      doc.moveDown(1);

      doc.fontSize(10).fillColor('#0f172a');
      const startY = doc.y;
      doc.text('Description', 45, startY, { width: 250 });
      doc.text('Type', 300, startY, { width: 65 });
      doc.text('Qty', 370, startY, { width: 40, align: 'right' });
      doc.text('Total (INR)', 420, startY, { width: 120, align: 'right' });
      doc.moveTo(45, startY + 15).lineTo(545, startY + 15).stroke('#cbd5e1');

      let y = startY + 24;
      invoice.items.forEach((item) => {
        if (y > 720) {
          doc.addPage();
          y = 50;
        }
        doc.fontSize(9.5).fillColor('#1e293b');
        doc.text(item.title, 45, y, { width: 250 });
        doc.text(item.itemType.toUpperCase(), 300, y, { width: 65 });
        doc.text(String(item.quantity), 370, y, { width: 40, align: 'right' });
        doc.text(item.lineTotal.toFixed(2), 420, y, { width: 120, align: 'right' });
        y += 20;
      });

      doc.moveTo(45, y + 4).lineTo(545, y + 4).stroke('#cbd5e1');
      y += 14;

      const summaryLines = [
        ['Subtotal', `INR ${invoice.subtotal.toFixed(2)}`],
        ['Discount', `-INR ${invoice.discountTotal.toFixed(2)}`],
        [`GST (${invoice.taxRate}%)`, `INR ${invoice.taxAmount.toFixed(2)}`],
        ['Grand Total', `INR ${invoice.grandTotal.toFixed(2)}`],
        ['Amount Paid', `INR ${invoice.amountPaid.toFixed(2)}`],
        ['Balance Due', `INR ${invoice.balanceDue.toFixed(2)}`],
      ];

      summaryLines.forEach(([label, value], index) => {
        const isBold = index === 3 || index === 5;
        doc.font(isBold ? 'Helvetica-Bold' : 'Helvetica').fontSize(isBold ? 11 : 10);
        doc.text(label, 330, y, { width: 110, align: 'left' });
        doc.text(value, 440, y, { width: 105, align: 'right' });
        y += 18;
      });

      doc.moveDown(2);
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#64748b')
        .text('Thank you for choosing ApexAuto Service Centre.', 45, y + 16);

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

module.exports = { generateInvoicePdfBuffer };
