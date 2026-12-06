import { parseInvoiceText } from './invoiceParser';

test('extracts INR tax invoice fields including warranty and UPI payment mode', () => {
  const sample = `
    TAX INVOICE
    Sold By: Croma Retail Ltd
    Invoice No: INV-2026-0482
    Invoice Date: 15 Jan 2026
    Description Qty Rate Amount
    Sony WH-1000XM5 Wireless Headphones 1 24990.00 24,990.00
    Sub Total 21,177.97
    GST 3,812.03
    Grand Total: ₹24,990.00
    Paid via Google Pay
    2 Years Manufacturer Warranty included
  `;

  const parsed = parseInvoiceText(sample);
  expect(parsed.vendor_name).toBe('Croma Retail Ltd');
  expect(parsed.invoice_number).toBe('INV-2026-0482');
  expect(parsed.purchase_date).toBe('2026-01-15');
  expect(parsed.amount).toBe('24990');
  expect(parsed.currency).toBe('INR');
  expect(parsed.payment_mode).toBe('google_pay');
  expect(parsed.category).toBe('electronics');
  expect(parsed.warranty_period).toBe('2 years');
  expect(parsed.title).toBe('Sony WH-1000XM5 Wireless Headphones');
});

test('extracts USD credit card receipt fields and avoids subtotal or years', () => {
  const sample = `
    Whole Foods Market
    Receipt # 991204
    Date: 03/22/2026
    Organic Groceries $64.25
    Subtotal $60.00
    Total Amount $64.25
    Payment: Visa Credit Card
  `;

  const parsed = parseInvoiceText(sample);
  expect(parsed.vendor_name).toBe('Whole Foods Market');
  expect(parsed.invoice_number).toBe('991204');
  expect(parsed.purchase_date).toBe('2026-03-22');
  expect(parsed.amount).toBe('64.25');
  expect(parsed.currency).toBe('USD');
  expect(parsed.payment_mode).toBe('credit_card');
  expect(parsed.category).toBe('groceries');
});

test('returns empty object for blank text', () => {
  expect(parseInvoiceText('   \n  ')).toEqual({});
});
