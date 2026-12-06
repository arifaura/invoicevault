export const ALLOWED_CATEGORIES = [
  'electronics',
  'clothing',
  'groceries',
  'utilities',
  'entertainment',
  'other',
];

export const ALLOWED_PAYMENT_MODES = [
  'cash',
  'credit_card',
  'debit_card',
  'google_pay',
  'phone_pe',
  'online',
  'bank_transfer',
];

const MONTHS = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const toIsoDate = (year, month, day) => {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return '';
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
  ) {
    return '';
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

const extractDateFromLine = (line) => {
  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = line.match(/\b(20\d{2}|19\d{2})[-/](0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01])\b/);
  if (isoMatch) {
    return toIsoDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  // DD Mon YYYY or DD Month YYYY (e.g., 15 Jan 2026)
  const dmyWordMatch = line.match(/\b(0?[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?[\s,/-]+([A-Za-z]{3,9})[\s,/-]+(20\d{2}|19\d{2})\b/i);
  if (dmyWordMatch) {
    const month = MONTHS[dmyWordMatch[2].toLowerCase()];
    if (month) {
      return toIsoDate(Number(dmyWordMatch[3]), month, Number(dmyWordMatch[1]));
    }
  }

  // Mon DD, YYYY (e.g., Jan 15, 2026)
  const mdyWordMatch = line.match(/\b([A-Za-z]{3,9})\s+(0?[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?,?\s+(20\d{2}|19\d{2})\b/i);
  if (mdyWordMatch) {
    const month = MONTHS[mdyWordMatch[1].toLowerCase()];
    if (month) {
      return toIsoDate(Number(mdyWordMatch[3]), month, Number(mdyWordMatch[2]));
    }
  }

  // DD/MM/YYYY or MM/DD/YYYY (defaults to DD/MM/YYYY unless middle value > 12)
  const numericMatch = line.match(/\b(0?[1-9]|[12]\d|3[01])[./-](0?[1-9]|[12]\d|3[01])[./-](20\d{2}|19\d{2}|\d{2})\b/);
  if (numericMatch) {
    const first = Number(numericMatch[1]);
    const second = Number(numericMatch[2]);
    const rawYear = Number(numericMatch[3]);
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    if (second > 12 && first <= 12) {
      return toIsoDate(year, first, second);
    }
    return toIsoDate(year, second, first);
  }

  return '';
};

const extractPurchaseDate = (lines) => {
  const dateLabelRegex = /\b(invoice\s*date|order\s*date|bill\s*date|purchase\s*date|dated|date)\b/i;
  const prioritized = [
    ...lines.filter((line) => dateLabelRegex.test(line)),
    ...lines,
  ];
  for (const line of prioritized) {
    const parsed = extractDateFromLine(line);
    if (parsed) return parsed;
  }
  return '';
};

const extractCurrency = (text) => {
  if (/(?:₹|\bINR\b|\bRs\.?\s*\d)/i.test(text)) return 'INR';
  if (/(?:\$\s*\d|\bUSD\b)/i.test(text)) return 'USD';
  if (/(?:€\s*\d|\bEUR\b)/i.test(text)) return 'EUR';
  if (/(?:£\s*\d|\bGBP\b)/i.test(text)) return 'GBP';
  return '';
};

const parseMonetaryNumbers = (line) => {
  const matches = line.match(/(?:[₹$€£]|INR|USD|EUR|GBP|Rs\.?)?\s*\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})/gi) || [];
  const results = [];
  for (const raw of matches) {
    const hasCurrency = /[₹$€£]|INR|USD|EUR|GBP|Rs/i.test(raw);
    const hasDecimal = /\.\d{1,2}$/.test(raw.trim());
    const cleaned = raw.replace(/[^0-9.]/g, '');
    const value = Number.parseFloat(cleaned);
    if (!Number.isFinite(value) || value <= 0 || value > 10000000) continue;
    // Skip bare 4-digit years like 2025/2026 unless prefixed with currency or decimals.
    if (!hasCurrency && !hasDecimal && value >= 1900 && value <= 2100) continue;
    results.push({ value, hasCurrency, hasDecimal });
  }
  return results;
};

const extractAmount = (lines) => {
  let best = null;

  for (const line of lines) {
    const lower = line.toLowerCase();
    const isExcluded = /\b(sub[\s-]?total|total\s*(?:qty|quantity|items|units|weight|tax|gst|cgst|sgst|igst|vat|discount|savings)|gstin|phone|tel|pin|zip)\b/i.test(lower);
    if (isExcluded) continue;

    let priority = 0;
    if (/\b(grand\s*total|total\s*payable|net\s*payable|amount\s*payable|amount\s*paid|invoice\s*total|net\s*total|balance\s*due|total\s*amount)\b/i.test(lower)) {
      priority = 4;
    } else if (/\b(total|amount\s*due|payable|net\s*amount|paid)\b/i.test(lower)) {
      priority = 3;
    }

    const candidates = parseMonetaryNumbers(line);
    if (!candidates.length) continue;

    const picked = candidates[candidates.length - 1];
    if (priority === 0 && !picked.hasCurrency) continue;

    const score = priority * 10 + (picked.hasCurrency ? 4 : 0) + (picked.hasDecimal ? 2 : 0);
    if (!best || score > best.score || (score === best.score && picked.value > best.value)) {
      best = { value: picked.value, score };
    }
  }

  return best ? String(best.value) : '';
};

const extractInvoiceNumber = (lines) => {
  const stopWords = new Set(['date', 'amount', 'total', 'details', 'summary', 'page', 'number', 'no', 'gstin', 'copy']);
  for (const line of lines) {
    const match = line.match(/\b(?:tax\s+)?(?:invoice|inv|bill|receipt|order)\s*(?:no\.?|number|num|#)\s*[:#-]?\s*([A-Z0-9][A-Z0-9/_-]{2,28})\b/i);
    if (match) {
      const candidate = match[1].trim();
      if (!stopWords.has(candidate.toLowerCase()) && /\d/.test(candidate)) {
        return candidate;
      }
    }
  }
  return '';
};

const extractPaymentMode = (text) => {
  const rules = [
    ['google_pay', /\b(google\s*pay|g[\s-]?pay)\b/i],
    ['phone_pe', /\b(phone\s*pe)\b/i],
    ['credit_card', /\b(credit\s*card|visa|mastercard|amex|american\s*express)\b/i],
    ['debit_card', /\b(debit\s*card|maestro|rupay\s*debit)\b/i],
    ['bank_transfer', /\b(bank\s*transfer|neft|rtgs|imps|wire\s*transfer)\b/i],
    ['online', /\b(upi|net\s*banking|online\s*payment|paytm|razorpay|stripe|paypal)\b/i],
    ['cash', /\b(paid\s+by\s+cash|cash\s+payment|cash\s+memo|payment\s*mode\s*[:-]?\s*cash)\b/i],
  ];
  for (const [mode, pattern] of rules) {
    if (pattern.test(text)) return mode;
  }
  return '';
};

const extractWarrantyPeriod = (text) => {
  const patterns = [
    /\b(\d+)\s*(years?|yrs?|months?|mos?|days?)\s*(?:manufacturer|brand|limited|standard)?\s*warranty\b/i,
    /\bwarranty(?:\s*period)?\s*[:-]?\s*(\d+)\s*(years?|yrs?|months?|mos?|days?)\b/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      const count = match[1];
      const rawUnit = match[2].toLowerCase();
      let unit = rawUnit;
      if (rawUnit.startsWith('yr') || rawUnit.startsWith('year')) {
        unit = Number(count) === 1 ? 'year' : 'years';
      } else if (rawUnit.startsWith('mo')) {
        unit = Number(count) === 1 ? 'month' : 'months';
      } else if (rawUnit.startsWith('day')) {
        unit = Number(count) === 1 ? 'day' : 'days';
      }
      return `${count} ${unit}`;
    }
  }
  return '';
};

const extractCategory = (text) => {
  const rules = [
    ['electronics', /\b(laptop|macbook|phone|iphone|smartphone|headphone|earbud|airpod|charger|monitor|keyboard|mouse|ssd|ram|television|tv|camera|printer|electronics|appliance|croma|reliance\s+digital|apple\s+store|samsung|lenovo|dell|hp)\b/i],
    ['utilities', /\b(electricity|electric\s+bill|power\s+bill|water\s+bill|gas\s+bill|broadband|internet|wi-?fi|fiber|postpaid|prepaid|recharge|utility|airtel|jio|bescom|tata\s+power)\b/i],
    ['groceries', /\b(grocery|groceries|supermarket|hypermarket|fresh\s+mart|milk|bread|vegetables|fruits|dmart|bigbasket|blinkit|zepto|instamart|whole\s+foods|trader\s+joe)\b/i],
    ['clothing', /\b(shirt|t-shirt|jeans|trouser|jacket|dress|shoes|sneakers|apparel|fashion|garment|clothing|myntra|ajio|zara|uniqlo|nike|adidas)\b/i],
    ['entertainment', /\b(movie|cinema|ticket|concert|spotify|netflix|prime\s+video|hotstar|gaming|steam|playstation|bookmyshow|pvr|inox)\b/i],
  ];
  for (const [category, pattern] of rules) {
    if (pattern.test(text)) return category;
  }
  return '';
};

const cleanVendorCandidate = (value) => value
  .replace(/\b(gstin|pan|tin|cin|phone|tel|mob|email)\b.*$/i, '')
  .replace(/^[:\-\s]+|[:\-\s,]+$/g, '')
  .trim();

const extractVendorName = (lines) => {
  for (const line of lines) {
    const labeled = line.match(/^(?:sold\s*by|billed\s*by|vendor|merchant|store|company|from)\s*[:-]\s*(.+)$/i);
    if (labeled) {
      const cleaned = cleanVendorCandidate(labeled[1]);
      if (cleaned.length >= 2 && cleaned.length <= 80) return cleaned;
    }
  }

  const genericLine = /^(?:tax\s*invoice|retail\s*invoice|invoice|receipt|cash\s*memo|bill\s*of\s*supply|original\s*for\s*recipient|customer\s*copy|page\s*\d+|thank\s*you)/i;
  for (const line of lines.slice(0, 8)) {
    if (genericLine.test(line)) continue;
    if (/@|https?:\/\/|www\./i.test(line)) continue;
    if (/^(?:gstin|pan|cin|tel|phone|mob|date|invoice|order|bill|to|ship\s*to|bill\s*to)\b/i.test(line)) continue;
    if (!/[a-zA-Z]{2,}/.test(line)) continue;
    if (/^[\d\s+().-]+$/.test(line)) continue;
    const cleaned = cleanVendorCandidate(line);
    if (cleaned.length >= 2 && cleaned.length <= 60) return cleaned;
  }
  return '';
};

const extractTitle = (lines, vendorName) => {
  for (const line of lines) {
    const labeled = line.match(/^(?:item|product|service|description|particulars)\s*[:-]\s*(.+)$/i);
    if (labeled) {
      const candidate = labeled[1]
        .replace(/\s+\d+\s+[₹$€£]?[\d,.]+.*$/, '')
        .trim();
      if (
        candidate.length >= 3
        && candidate.length <= 80
        && !/^(?:qty|rate|amount|price|total|hsn|sac)\b/i.test(candidate)
      ) {
        return candidate;
      }
    }
  }

  const tableHeaderIdx = lines.findIndex((line) => /\b(description|item|particulars)\b/i.test(line) && /\b(qty|rate|price|amount|total)\b/i.test(line));
  if (tableHeaderIdx !== -1) {
    for (let i = tableHeaderIdx + 1; i < Math.min(tableHeaderIdx + 5, lines.length); i += 1) {
      const candidate = lines[i]
        .replace(/^\d+[.)]\s*/, '')
        .replace(/\s+\d+(?:\.\d+)?\s+[₹$€£]?[\d,.]+.*$/, '')
        .trim();
      if (
        candidate.length >= 3
        && candidate.length <= 80
        && /[a-zA-Z]{2,}/.test(candidate)
        && !/^(?:sub[\s-]?total|total|tax|gst|cgst|sgst|discount)\b/i.test(candidate)
      ) {
        return candidate;
      }
    }
  }

  if (vendorName) {
    return `${vendorName} Invoice`;
  }
  return '';
};

/**
 * Extracts structured invoice form fields from raw OCR or PDF text.
 */
export function parseInvoiceText(rawText) {
  const normalized = String(rawText || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ');
  const lines = normalized
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  if (!lines.length) {
    return {};
  }

  const vendor_name = extractVendorName(lines);
  const category = extractCategory(normalized);
  const payment_mode = extractPaymentMode(normalized);

  return {
    title: extractTitle(lines, vendor_name),
    invoice_number: extractInvoiceNumber(lines),
    vendor_name,
    amount: extractAmount(lines),
    currency: extractCurrency(normalized),
    purchase_date: extractPurchaseDate(lines),
    payment_mode: ALLOWED_PAYMENT_MODES.includes(payment_mode) ? payment_mode : '',
    category: ALLOWED_CATEGORIES.includes(category) ? category : '',
    warranty_period: extractWarrantyPeriod(normalized),
  };
}
